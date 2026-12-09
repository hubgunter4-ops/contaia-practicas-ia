// ContaIA · Cola de cambios local del .exe (Fase 4, paso 4.1).
//
// Lo local es la fuente de verdad; Supabase es solo respaldo y
// multi-equipo. Cada cambio local deja un registro en `sync_cola`
// (migración v2 de la base por RFC, en local-db.js) con su
// `updated_at`. La cola es lo único que lee el cliente de sync
// (sync-client.js): las tablas locales nunca se suben enteras.
//
// Límites honestos de esta fase, verificados contra las rutas reales
// de src/pagos/server.js (el despachador de /api/pagos/*):
//   - Rutas de escritura por fila que existen: empresas, sesiones y
//     borrador. Solo esas tres tablas se suben fila a fila.
//   - Las filas fiscales (cfdis, complementos, operaciones,
//     documentos, libro_diario) NO tienen ruta de escritura por
//     fila: entran al servidor por la ingesta ZIP de
//     POST /api/pagos/uploads, que es idempotente por UUID. La cola
//     sí las registra (con updated_at y deduplicado por UUID), pero
//     el cliente no inventa una ruta para subirlas: quedan como
//     pendientes sin ruta hasta que su XML se reingeste. Nunca se
//     habla directo a la base en la nube desde el .exe.
//   - El servidor solo acepta un token de autenticación de usuario
//     (resuelve el usuario desde el token). No existe un endpoint
//     que emita un token por contador ni un endpoint de sync: la
//     vinculación del contador (obtener ese token) es trabajo del
//     servidor y queda pendiente. El cliente recibe el token por
//     inyección (getToken) y, sin token, no hace ninguna petición:
//     la cola espera.
//
// Conflictos (paso 4.3): por fila gana el `updated_at` mayor; en
// empate gana lo local. Es la misma regla que usa el servidor en
// el upsert del borrador y que aplica la cola al compactar: si una
// fila cambió dos veces en local, solo viaja la versión más nueva.
// Un complemento con el mismo UUID en el mismo RFC y sesión es un
// duplicado, no dos filas: el UNIQUE local ya lo impide y el
// cliente lo deduplica antes de subir.

const SYNC_API_BASE_DEFAULT = 'https://contaia.site';

// Orden de subida: el servidor valida la jerarquía antes de
// escribir, así que la empresa va antes que la sesión y el borrador
// va el último (la sesión tiene que existir en el servidor).
const ORDEN_SUBIDA = ['empresas', 'sesiones', 'pagos_borradores'];

// Tabla local -> ruta de escritura que ya existe en /api/pagos/*.
// El cuerpo que se envía lleva solo los campos que lee esa ruta:
// el usuario dueño lo fija el servidor desde el token, nunca se
// declara un usuario en el cuerpo.
const RUTAS_SYNC = {
  empresas: { metodo: 'POST', ruta: '/api/pagos/empresas' },
  sesiones: { metodo: 'POST', ruta: '/api/pagos/sesiones' },
  pagos_borradores: { metodo: 'PUT', ruta: '/api/pagos/borrador' },
};

// Tablas fiscales sin ruta de escritura por fila (entran por la
// ingesta ZIP de /api/pagos/uploads). Se encolan igual, pero el
// cliente las deja pendientes y las cuenta como sin ruta.
const TABLAS_SIN_RUTA = new Set([
  'cfdis',
  'pagos_complementos',
  'pagos_operaciones',
  'pagos_documentos',
  'libro_diario',
  'pagos_uploads',
]);

function parseUpdatedAt(value) {
  const ms = Date.parse(typeof value === 'string' ? value : '');
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

/**
 * Valida la base de la API interna. Tiene que ser https, sin
 * credenciales en la URL y sin apuntar a la base en la nube: el
 * .exe solo habla con la API interna, nunca directo con la nube.
 * Devuelve la base normalizada (sin barra final). Lanza si no vale.
 */
function validarApiBase(apiBase) {
  if (typeof apiBase !== 'string' || apiBase.trim() === '') {
    throw new Error('La base de la API interna no puede estar vacía.');
  }
  let url;
  try {
    url = new URL(apiBase.trim());
  } catch {
    throw new Error('La base de la API interna no es una URL válida.');
  }
  if (url.protocol !== 'https:') {
    throw new Error('La API interna solo se usa por https.');
  }
  if (url.username !== '' || url.password !== '') {
    throw new Error('La base de la API interna no lleva credenciales en la URL.');
  }
  if (/\.supabase\.co$/i.test(url.hostname)) {
    throw new Error('El .exe nunca habla directo con la base en la nube: usa la API interna.');
  }
  return url.toString().replace(/\/+$/, '');
}

/** Ruta de subida de una tabla local, o null si no tiene ruta por fila. */
function rutaParaTabla(tabla) {
  return RUTAS_SYNC[tabla] || null;
}

/**
 * Construye el cuerpo que espera la ruta de una entrada de la cola.
 * Solo los campos que lee el servidor; el usuario dueño lo fija el
 * servidor desde el token. Lanza si el payload no trae lo necesario.
 */
function construirCuerpo(entrada) {
  let payload;
  try {
    payload = JSON.parse(entrada.payload_json);
  } catch {
    throw new Error(`La entrada ${entrada.id} de la cola no tiene un payload válido.`);
  }
  if (entrada.tabla === 'empresas') {
    if (!payload.rfc || !payload.razon_social) {
      throw new Error('La empresa en la cola no trae RFC y razón social.');
    }
    return { rfc: payload.rfc, razon_social: payload.razon_social };
  }
  if (entrada.tabla === 'sesiones') {
    if (!payload.rfc || !payload.nombre) {
      throw new Error('La sesión en la cola no trae RFC y nombre.');
    }
    return {
      rfc: payload.rfc,
      tipo: payload.tipo || 'sesion',
      nombre: payload.nombre,
      descripcion: payload.descripcion ?? null,
    };
  }
  if (entrada.tabla === 'pagos_borradores') {
    if (!payload.rfc || !payload.sesion_id || payload.estado === undefined) {
      throw new Error('El borrador en la cola no trae RFC, sesión y estado.');
    }
    return { rfc: payload.rfc, sesion_id: payload.sesion_id, estado: payload.estado };
  }
  throw new Error(`La tabla ${entrada.tabla} no tiene ruta de subida por fila.`);
}

/**
 * Resuelve un conflicto entre dos versiones de la misma fila por su
 * `updated_at`: gana la más nueva; en empate gana lo local. Si una
 * versión no trae fecha válida, pierde. Es la regla del plan (4.3)
 * y la que usa el servidor en el upsert del borrador.
 */
function resolverConflicto(local, remoto) {
  const localMs = parseUpdatedAt(local?.updated_at);
  const remotoMs = parseUpdatedAt(remoto?.updated_at);
  if (remotoMs > localMs) return { ganador: 'remoto', motivo: 'updated_at-mayor' };
  if (localMs > remotoMs) return { ganador: 'local', motivo: 'updated_at-mayor' };
  return { ganador: 'local', motivo: 'empate-gana-local' };
}

/**
 * Compacta la cola: por cada (tabla, fila_id) queda solo la entrada
 * más nueva (gana el updated_at mayor, con la regla de
 * resolverConflicto). Devuelve las entradas en orden de subida
 * (empresa, sesión, borrador) y, dentro de cada tabla, por fecha.
 */
function compactarCola(entradas) {
  const porFila = new Map();
  for (const entrada of entradas || []) {
    const clave = `${entrada.tabla}::${entrada.fila_id}`;
    const actual = porFila.get(clave);
    if (!actual) {
      porFila.set(clave, entrada);
      continue;
    }
    const decision = resolverConflicto(actual, entrada);
    if (decision.ganador === 'remoto') porFila.set(clave, entrada);
  }
  const ordenTabla = (tabla) => {
    const indice = ORDEN_SUBIDA.indexOf(tabla);
    return indice === -1 ? ORDEN_SUBIDA.length : indice;
  };
  return [...porFila.values()].sort((a, b) => {
    const porTabla = ordenTabla(a.tabla) - ordenTabla(b.tabla);
    if (porTabla !== 0) return porTabla;
    return parseUpdatedAt(a.updated_at) - parseUpdatedAt(b.updated_at);
  });
}

/**
 * Deduplica complementos por UUID: mismo RFC, misma sesión y mismo
 * uuid_cfdi es un duplicado, no dos filas. Queda la entrada más
 * nueva. Las demás tablas pasan tal cual.
 */
function dedupPorUuidCfdi(entradas) {
  const vistos = new Map();
  const salida = [];
  for (const entrada of entradas || []) {
    if (entrada.tabla !== 'pagos_complementos') {
      salida.push(entrada);
      continue;
    }
    let uuid = null;
    try {
      uuid = JSON.parse(entrada.payload_json)?.uuid_cfdi || null;
    } catch {
      uuid = null;
    }
    const clave = `${entrada.rfc}|${entrada.sesion_id}|${uuid || entrada.fila_id}`;
    const actual = vistos.get(clave);
    if (!actual) {
      vistos.set(clave, entrada);
      salida.push(entrada);
      continue;
    }
    const decision = resolverConflicto(actual, entrada);
    if (decision.ganador === 'remoto') {
      const indice = salida.indexOf(actual);
      if (indice !== -1) salida[indice] = entrada;
      vistos.set(clave, entrada);
    }
  }
  return salida;
}

/** ¿Pertenece esta entrada de la cola a la sesión activa? (puerta). */
function esDeSesion(entrada, sesion) {
  if (!entrada || !sesion) return false;
  return (
    entrada.usuario_ref === sesion.contadorId &&
    entrada.rfc === sesion.rfc &&
    entrada.sesion_id === sesion.sesionId
  );
}

export {
  SYNC_API_BASE_DEFAULT,
  RUTAS_SYNC,
  TABLAS_SIN_RUTA,
  validarApiBase,
  rutaParaTabla,
  construirCuerpo,
  resolverConflicto,
  compactarCola,
  dedupPorUuidCfdi,
  esDeSesion,
};
