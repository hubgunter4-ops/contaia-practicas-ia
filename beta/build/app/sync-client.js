// ContaIA · Cliente de sincronización del .exe (Fase 4, pasos 4.2–4.3).
//
// Sube la cola de cambios (sync-cola.js) a la API interna
// (/api/pagos/*) en segundo plano. Lo local sigue siendo la fuente
// de verdad: si no hay internet, si no hay token o si el servidor
// rechaza, la cola espera intacta y el .exe sigue trabajando igual.
//
// Reglas que este módulo no rompe nunca:
//   - Solo habla con la API interna (validarApiBase rechaza http y
//     cualquier host directo a la base en la nube). Nunca lleva la
//     clave maestra del servidor ni la usa para autenticarse: el
//     token es el del contador, que llega por inyección (getToken)
//     y viaja solo como cabecera Authorization: Bearer.
//   - Solo lee la cola de la sesión activa (contador + RFC +
//     sesión). Sin sesión activa no lee nada: la puerta de la fase.
//   - Nunca sube una fila fiscal por su cuenta: las tablas sin ruta
//     por fila quedan pendientes y se cuentan como sin ruta.
//   - Un 409 (ya existe en el servidor) se marca enviado: la subida
//     es idempotente y un reintento no duplica nada.
//   - Un 401/403 detiene la subida (el token no vale); un 429 o un
//     5xx deja la fila pendiente con un intento más y la cola espera;
//     un 400 marca la fila como error y se sigue con la siguiente,
//     para que una fila que nunca va a pasar no bloquee la cola.
//
// El cliente no descarga del servidor en esta fase: la resolución
// de conflictos entre dos equipos usa la misma regla por updated_at
// al compactar la cola local y en el upsert del servidor. Descargar
// y fusionar el estado del servidor queda para la vinculación del
// contador (ver sync-cola.js).

import {
  SYNC_API_BASE_DEFAULT,
  validarApiBase,
  rutaParaTabla,
  construirCuerpo,
  compactarCola,
  dedupPorUuidCfdi,
  esDeSesion,
} from './sync-cola.js';

// Cada cuánto reintenta la subida en segundo plano (Fase 4, 4.2).
const INTERVALO_SYNC_MS = 5 * 60 * 1000;

/**
 * Una pasada de subida de la cola de la sesión activa.
 *
 * store: el store de la base por RFC (local-db.js) con
 *   listSyncPendientes, contarSyncPendientes, marcarSyncEnviados,
 *   marcarSyncIntento y marcarSyncError.
 * sesion: { contadorId, rfc, sesionId } de la sesión activa. Sin
 *   ella no se lee la cola y no se hace ninguna petición.
 * apiBase: origen de la API interna (por defecto contaia.site).
 * getToken: () => token del contador o null. Sin token no se hace
 *   ninguna petición: la cola espera a la vinculación.
 * fetchImpl: fetch a usar (inyectado en tests; en el .exe es el
 *   fetch global). Devuelve un resumen, nunca lanza por un fallo
 *   de red: sin internet la cola espera intacta.
 */
async function syncOnce({
  store,
  sesion,
  apiBase = SYNC_API_BASE_DEFAULT,
  getToken = null,
  fetchImpl = globalThis.fetch,
} = {}) {
  const vacio = { estado: 'sin-sesion', subidos: 0, duplicados: 0, pendientes: 0, sinRuta: 0, errores: [] };
  if (!sesion || !sesion.contadorId || !sesion.rfc || !sesion.sesionId) {
    return vacio;
  }
  // La base se valida antes de tocar la cola o la red.
  const base = validarApiBase(apiBase);
  const token = typeof getToken === 'function' ? await getToken() : null;
  if (!token) {
    const pendientes = store.contarSyncPendientes({
      usuarioRef: sesion.contadorId,
      rfc: sesion.rfc,
      sesionId: sesion.sesionId,
    });
    return { estado: 'sin-token', subidos: 0, duplicados: 0, pendientes, sinRuta: 0, errores: [] };
  }

  const crudas = store.listSyncPendientes({
    usuarioRef: sesion.contadorId,
    rfc: sesion.rfc,
    sesionId: sesion.sesionId,
  });
  // Defensa en profundidad: aunque el store ya filtra por sesión,
  // el cliente solo sube entradas de la sesión activa.
  const propias = (crudas || []).filter((entrada) => esDeSesion(entrada, sesion));
  const compactadas = dedupPorUuidCfdi(compactarCola(propias));

  const conRuta = [];
  let sinRuta = 0;
  for (const entrada of compactadas) {
    if (rutaParaTabla(entrada.tabla)) conRuta.push(entrada);
    else sinRuta += 1;
  }

  let subidos = 0;
  let duplicados = 0;
  const errores = [];
  for (const entrada of conRuta) {
    const ruta = rutaParaTabla(entrada.tabla);
    let cuerpo;
    try {
      cuerpo = construirCuerpo(entrada);
    } catch (error) {
      store.marcarSyncError(entrada.id, error.message);
      errores.push({ id: entrada.id, tabla: entrada.tabla, error: error.message });
      continue;
    }
    let respuesta;
    try {
      respuesta = await fetchImpl(`${base}${ruta.ruta}`, {
        method: ruta.metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(cuerpo),
      });
    } catch {
      // Sin internet (o la API caída): la cola espera intacta, sin
      // marcar nada. El .exe sigue trabajando igual.
      return {
        estado: 'sin-conexion',
        subidos,
        duplicados,
        pendientes: store.contarSyncPendientes({
          usuarioRef: sesion.contadorId,
          rfc: sesion.rfc,
          sesionId: sesion.sesionId,
        }),
        sinRuta,
        errores,
      };
    }
    if (respuesta.ok) {
      store.marcarSyncEnviados([entrada.id]);
      subidos += 1;
      continue;
    }
    if (respuesta.status === 409) {
      // Ya existe en el servidor: idempotente, no es un duplicado.
      store.marcarSyncEnviados([entrada.id]);
      duplicados += 1;
      continue;
    }
    if (respuesta.status === 401 || respuesta.status === 403) {
      // El token no vale: se detiene la subida, la cola espera.
      return {
        estado: 'no-autorizado',
        subidos,
        duplicados,
        pendientes: store.contarSyncPendientes({
          usuarioRef: sesion.contadorId,
          rfc: sesion.rfc,
          sesionId: sesion.sesionId,
        }),
        sinRuta,
        errores,
      };
    }
    if (respuesta.status === 429 || respuesta.status >= 500) {
      store.marcarSyncIntento(entrada.id);
      return {
        estado: 'reintentable',
        subidos,
        duplicados,
        pendientes: store.contarSyncPendientes({
          usuarioRef: sesion.contadorId,
          rfc: sesion.rfc,
          sesionId: sesion.sesionId,
        }),
        sinRuta,
        errores,
      };
    }
    // Un 400 no se va a arreglar reintentando: se marca error y se
    // sigue con la siguiente, para que no bloquee la cola.
    let mensaje = `La API rechazó la fila (${respuesta.status}).`;
    try {
      const datos = await respuesta.json();
      if (datos && typeof datos.error === 'string' && datos.error) mensaje = datos.error;
    } catch {
      // El cuerpo de error no era JSON: se queda el mensaje genérico.
    }
    store.marcarSyncError(entrada.id, mensaje);
    errores.push({ id: entrada.id, tabla: entrada.tabla, error: mensaje });
  }

  const pendientes = store.contarSyncPendientes({
    usuarioRef: sesion.contadorId,
    rfc: sesion.rfc,
    sesionId: sesion.sesionId,
  });
  return {
    estado: errores.length > 0 ? 'parcial' : 'ok',
    subidos,
    duplicados,
    pendientes,
    sinRuta,
    errores,
  };
}

/** Resumen de la cola de la sesión activa (para la interfaz). */
function syncEstado(store, sesion) {
  if (!sesion || !sesion.contadorId || !sesion.rfc || !sesion.sesionId) {
    return { pendientes: 0 };
  }
  return {
    pendientes: store.contarSyncPendientes({
      usuarioRef: sesion.contadorId,
      rfc: sesion.rfc,
      sesionId: sesion.sesionId,
    }),
  };
}

export { INTERVALO_SYNC_MS, SYNC_API_BASE_DEFAULT, syncOnce, syncEstado };
