// Sección 0, Paso 5 — Resolución de configuración por jerarquía.
//
// Recibe tres capas (sistema, RFC, sesión) y devuelve la configuración
// efectiva del motor, donde la sesión manda sobre el RFC y el RFC sobre
// el sistema. Es la pieza que impide que la configuración de un RFC se
// filtre a otro: sin resolución explícita por capas, sería fácil acabar
// aplicando el umbral de una empresa a los datos de otra.
//
// La fusión es clave por clave, no por objeto entero: una capa que toca
// `validacionesActivas.V3` no borra las demás reglas, y una que toca
// `umbralesAnomalia.montoMaximoPago` no borra `saldoInsolutoNegativo`.
// Las listas (`entradasAdmitidas`) sí se reemplazan enteras: una sesión
// que admite otra fuente sustituye la lista, no la concatena.
//
// Las claves conocidas son exactamente las de `PAGOS_DEFAULTS`
// (Sección 0, Paso 4), leídas de ahí y no duplicadas aquí, para que el
// esquema no pueda divergir de la única fuente de verdad. Una clave
// desconocida en cualquier capa — en el nivel que sea — produce un
// error explícito, nunca se ignora en silencio. Una capa ausente
// (`null` o `undefined`) se ignora. El resultado es una copia nueva:
// mutarlo no toca ninguna capa ni `PAGOS_DEFAULTS`.
//
// No se persiste configuración en este paso (la persistencia por
// sesión llega en la Fase 3) ni se crea interfaz para editarla: esta
// función es pura y solo resuelve lo que le pasan. Quien la llama
// (Fase 3) pasa como capa `sistema` el `PAGOS_DEFAULTS` vigente.

import { PAGOS_DEFAULTS } from "./defaults.js";

export class PagosConfigError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "PagosConfigError";
    this.code = code;
  }
}

function esObjetoPlano(valor) {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

// Fusiona una capa dentro de la configuración efectiva, clave por
// clave, contra el esquema (el subárbol de PAGOS_DEFAULTS que
// corresponde a este nivel). `ruta` es el camino punteado hasta aquí,
// solo para que el error nombre la clave exacta.
function fusionarCapa(efectiva, capa, esquema, ruta, nombreCapa) {
  for (const [clave, valor] of Object.entries(capa)) {
    if (!Object.prototype.hasOwnProperty.call(esquema, clave)) {
      const rutaClave = ruta ? `${ruta}.${clave}` : clave;
      throw new PagosConfigError(
        "CLAVE_DESCONOCIDA",
        `Clave de configuración desconocida "${rutaClave}" en la capa "${nombreCapa}": ` +
          `no está en PAGOS_DEFAULTS. Una clave desconocida nunca se ignora en silencio.`,
      );
    }
    const rutaClave = ruta ? `${ruta}.${clave}` : clave;
    const valorEsquema = esquema[clave];
    if (esObjetoPlano(valorEsquema)) {
      // La clave es un objeto en el esquema: la capa debe traer un
      // objeto para fusionar clave por clave, no un valor simple.
      if (!esObjetoPlano(valor)) {
        throw new PagosConfigError(
          "FORMA_INCOMPATIBLE",
          `La clave "${rutaClave}" en la capa "${nombreCapa}" debe ser un objeto ` +
            `con las claves de PAGOS_DEFAULTS, no un valor simple: la fusión es ` +
            `clave por clave y un valor simple no puede fusionarse con el objeto.`,
        );
      }
      if (!esObjetoPlano(efectiva[clave])) efectiva[clave] = {};
      fusionarCapa(efectiva[clave], valor, valorEsquema, rutaClave, nombreCapa);
    } else {
      // Hoja (número, texto, booleano, null o lista): la capa más
      // específica la reemplaza entera. Un objeto aquí no puede
      // fusionarse con la hoja del esquema: también es error explícito.
      if (esObjetoPlano(valor)) {
        throw new PagosConfigError(
          "FORMA_INCOMPATIBLE",
          `La clave "${rutaClave}" en la capa "${nombreCapa}" debe ser un valor simple ` +
            `o una lista, como en PAGOS_DEFAULTS, no un objeto con claves.`,
        );
      }
      // Las listas se copian para que el resultado no comparta
      // referencia con la capa.
      efectiva[clave] = Array.isArray(valor) ? [...valor] : valor;
    }
  }
}

// Resuelve la configuración efectiva del motor.
//
// Entrada: `{ sistema, rfc, sesion }`, tres capas opcionales. Cada capa
// es un objeto con claves de PAGOS_DEFAULTS (o `null`/`undefined` si
// está ausente). La precedencia es sesión > RFC > sistema, clave por
// clave.
// Salida: un objeto nuevo con la configuración efectiva (solo las
// claves que alguna capa aportó; sin capas, `{}`).
// Lanza `PagosConfigError` con código `CLAVE_DESCONOCIDA` ante una
// clave que no está en PAGOS_DEFAULTS, `FORMA_INCOMPATIBLE` cuando una
// capa trae un valor simple donde el esquema trae un objeto, y
// `CAPA_INVALIDA` cuando una capa no es un objeto ni está ausente.
export function resolvePagosConfig({ sistema, rfc, sesion } = {}) {
  const efectiva = {};
  for (const [nombreCapa, capa] of [
    ["sistema", sistema],
    ["rfc", rfc],
    ["sesion", sesion],
  ]) {
    if (capa === null || capa === undefined) continue;
    if (!esObjetoPlano(capa)) {
      throw new PagosConfigError(
        "CAPA_INVALIDA",
        `La capa "${nombreCapa}" debe ser un objeto con claves de configuración ` +
          `(o estar ausente), no un valor de tipo ${typeof capa}.`,
      );
    }
    fusionarCapa(efectiva, capa, PAGOS_DEFAULTS, "", nombreCapa);
  }
  return efectiva;
}
