// Catálogo SAT c_FormaPago, versionado en el módulo Pagos.
//
// Fase 2, Paso 9 lo creó en workspace.js (NOMBRES_FORMA_PAGO y
// nombreFormaPago) solo para la vista de Registro. Fase 2, Paso 15
// (V4) lo promueve aquí, a core/formas-pago.js, porque la
// validación vive en core/validations.js y no puede importarlo
// desde workspace.js sin crear un ciclo (workspace.js ya importa
// las validaciones desde ahí). Este archivo es la única fuente de
// verdad del catálogo: workspace.js lo reexporta para la vista y
// sus tests, y validarV4 lo usa para juzgar. No hay una segunda
// copia del catálogo en ningún otro archivo.
//
// "Versionado en el módulo" (plan, Paso 15) significa que esta es
// la copia fijada del catálogo que el motor usa: si el SAT publica
// una clave nueva o cambia un nombre, se edita solo este archivo
// (clave y nombre, nunca en otro sitio) y los tests de V4 y de
// Registro lo cubren. No se inventa aquí ninguna versión ni fecha
// del catálogo oficial: la lista es la vigente que el Paso 9
// recogió del catálogo SAT.
//
// La clave "99" ("Por definir") existe en el catálogo y es válida,
// pero la V4 la marca como aviso: un pago "por definir" no es un
// error, pero debe revisarse antes de que el Resumen (Fase 4) lo
// agrupe como una forma de pago más.

// Nombres del catálogo SAT c_FormaPago (vigente). Congelado: la
// única manera de cambiar el catálogo es editar este archivo.
export const NOMBRES_FORMA_PAGO = Object.freeze({
  "01": "Efectivo",
  "02": "Cheque nominativo",
  "03": "Transferencia electrónica de fondos",
  "04": "Tarjeta de crédito",
  "05": "Monedero electrónico",
  "06": "Dinero electrónico",
  "08": "Vales de despensa",
  "12": "Dación en pago",
  "13": "Pago por subrogación",
  "14": "Pago por consignación",
  "15": "Condonación",
  "17": "Compensación",
  "23": "Novación",
  "24": "Confusión",
  "25": "Remisión de deuda",
  "26": "Prescripción o caducidad",
  "27": "A satisfacción del acreedor",
  "28": "Tarjeta de débito",
  "29": "Tarjeta de servicios",
  "30": "Aplicación de anticipos",
  "31": "Intermediario de pagos",
  "99": "Por definir",
});

// Nombre de la forma de pago según el catálogo SAT c_FormaPago.
// Una clave desconocida devuelve null (la vista muestra solo la
// clave, sin inventar un nombre). Función pura: sin estado.
export function nombreFormaPago(clave) {
  if (clave == null || clave === "") return null;
  return NOMBRES_FORMA_PAGO[String(clave)] ?? null;
}
