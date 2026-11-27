// Sección 0, Función 3, Paso 4 — Catálogo cerrado de fórmulas permitidas.
//
// El motor solo puede generar estas nueve fórmulas, cada una como función
// que recibe celdas y devuelve la cadena de fórmula: SUMA, COUNTIF,
// COUNTIFS, SUMIF, SUMIFS, SI, porcentaje, promedio y resta. Toda fórmula generada es visible y
// editable en la celda: la cadena siempre empieza por "=" y nunca se
// genera un valor pegado disfrazado de fórmula.
//
// Las cadenas usan la forma almacenada del archivo XLSX: nombres de
// función en inglés y comas como separadores — la misma que ya emite
// `excel.js` (`{ f: "SUM(...)" }`) y la que usa la especificación para
// COUNTIF y SUMIF. Excel las muestra localizadas al abrir el archivo
// (SUMA, SI, PROMEDIO). Los nombres de las funciones de este módulo
// son los del plan (suma, contarSi, sumarSi, si, porcentaje, promedio),
// así que el catálogo se lee en español y el archivo se escribe en la
// forma que Excel entiende.
//
// El catálogo es cerrado: estas nueve exportaciones son todas las
// fórmulas que el motor puede generar. La Fase 4 lo conecta con la
// exportación (`excel.js`): ninguna fórmula puede aparecer en el libro
// si no sale de aquí. Este paso no toca `excel.js` ni construye ningún
// libro: solo el catálogo y sus tests.

// Un rango de celdas: una celda ("A2") o un rango ("A2:A12"), con un
// prefijo de hoja opcional ("Registro!B2:B12"). Las letras de columna
// van en mayúsculas y el nombre de hoja no lleva espacios: las hojas
// de la Fase 4 (Resumen_Ejecutivo, Detalle_DoctosRelacionados,
// Registro_Pagos_CFD, Catalogo_Escenarios) no los tienen.
const RANGO = /^(?:[^!\s]+!)?[A-Z]{1,3}[0-9]+(?::[A-Z]{1,3}[0-9]+)?$/;

// Una sola celda ("B2", "Resumen!B7"): lo que reciben `porcentaje`
// como parte y como total.
const CELDA = /^(?:[^!\s]+!)?[A-Z]{1,3}[0-9]+$/;

function exigirRango(rango, funcion) {
  if (typeof rango !== "string" || !RANGO.test(rango)) {
    throw new TypeError(
      `${funcion} espera un rango de celdas como "A2:A12" o "Registro!B2:B12" (una celda o un rango, con prefijo de hoja opcional, sin espacios).`,
    );
  }
  return rango;
}

function exigirCelda(celda, funcion) {
  if (typeof celda !== "string" || !CELDA.test(celda)) {
    throw new TypeError(
      `${funcion} espera una celda como "B2" o "Resumen!B7" (una sola celda, con prefijo de hoja opcional, sin espacios).`,
    );
  }
  return celda;
}

// Un valor dentro de una fórmula: un número va tal cual; un texto va
// entre comillas, con las comillas internas duplicadas como las escapa
// Excel (`""`). Así el criterio "03" sigue siendo texto y Excel no lo
// convierte en 3.
function valorFormula(valor, descripcion) {
  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) {
      throw new TypeError(`${descripcion} espera un número finito o un texto.`);
    }
    return String(valor);
  }
  if (typeof valor === "string") {
    return `"${valor.replaceAll('"', '""')}"`;
  }
  throw new TypeError(`${descripcion} espera un número o un texto.`);
}

// SUMA sobre un rango: `suma("A2:A12")` → `=SUM(A2:A12)`.
export function suma(rango) {
  return `=SUM(${exigirRango(rango, "suma")})`;
}

// COUNTIF sobre un rango con un criterio: `contarSi("Registro!C2:C12",
// "03")` → `=COUNTIF(Registro!C2:C12,"03")`. El criterio de texto va
// entre comillas y el numérico va sin comillas.
export function contarSi(rango, criterio) {
  return `=COUNTIF(${exigirRango(rango, "contarSi")},${valorFormula(criterio, "El criterio de contarSi")})`;
}

// COUNTIFS sobre dos rangos con un criterio cada uno:
// `contarSiConjunto("Registro!B2:B12", "03", "Registro!C2:C12", "MXN")` →
// `=COUNTIFS(Registro!B2:B12,"03",Registro!C2:C12,"MXN")`. La añadió la
// Fase 4, Paso 9: la distribución del Resumen agrupa por (moneda,
// clave) y un solo COUNTIF no puede filtrar por las dos a la vez —
// con dos monedas, COUNTIF por clave contaría las operaciones de la
// otra moneda. Dos pares es lo que el Paso 9 necesita; un tercer
// criterio no existe en el libro y no se añade por si acaso.
export function contarSiConjunto(rangoCriterio1, criterio1, rangoCriterio2, criterio2) {
  return `=COUNTIFS(${exigirRango(rangoCriterio1, "contarSiConjunto")},${valorFormula(criterio1, "El primer criterio de contarSiConjunto")},${exigirRango(rangoCriterio2, "contarSiConjunto")},${valorFormula(criterio2, "El segundo criterio de contarSiConjunto")})`;
}

// SUMIF sobre un rango de criterio y un rango de suma:
// `sumarSi("Registro!C2:C12", "03", "Registro!B2:B12")` →
// `=SUMIF(Registro!C2:C12,"03",Registro!B2:B12)`.
export function sumarSi(rangoCriterio, criterio, rangoSuma) {
  return `=SUMIF(${exigirRango(rangoCriterio, "sumarSi")},${valorFormula(criterio, "El criterio de sumarSi")},${exigirRango(rangoSuma, "sumarSi")})`;
}

// SUMIFS: el rango de suma va primero, como en Excel, y luego los
// dos pares rango-criterio:
// `sumarSiConjunto("Registro!D2:D12", "Registro!B2:B12", "03", "Registro!C2:C12", "MXN")` →
// `=SUMIFS(Registro!D2:D12,Registro!B2:B12,"03",Registro!C2:C12,"MXN")`.
// La añadió la Fase 4, Paso 9, por la misma razón que
// `contarSiConjunto`: el importe de una fila de la distribución es
// la suma de su (moneda, clave), no de su clave en todas las monedas.
export function sumarSiConjunto(rangoSuma, rangoCriterio1, criterio1, rangoCriterio2, criterio2) {
  return `=SUMIFS(${exigirRango(rangoSuma, "sumarSiConjunto")},${exigirRango(rangoCriterio1, "sumarSiConjunto")},${valorFormula(criterio1, "El primer criterio de sumarSiConjunto")},${exigirRango(rangoCriterio2, "sumarSiConjunto")},${valorFormula(criterio2, "El segundo criterio de sumarSiConjunto")})`;
}

// SI con la condición como fragmento de fórmula (`"A2>0"`): los valores
// van entre comillas si son texto, tal cual si son números.
// `si("A2>0", "Sí", "No")` → `=IF(A2>0,"Sí","No")`.
export function si(condicion, valorVerdadero, valorFalso) {
  if (typeof condicion !== "string" || condicion === "") {
    throw new TypeError(
      "si espera la condición como un fragmento de fórmula no vacío (por ejemplo \"A2>0\").",
    );
  }
  return `=IF(${condicion},${valorFormula(valorVerdadero, "El valor verdadero de si")},${valorFormula(valorFalso, "El valor falso de si")})`;
}

// Porcentaje como división por cien sobre el total:
// `porcentaje("B2", "B7")` → `=B2/B7*100`. La celda contiene el
// porcentaje como número (de 0 a 100), sin depender del formato de la
// celda: la Fase 4 no necesita aplicar formato % para que el número
// sea el porcentaje.
export function porcentaje(parte, total) {
  return `=${exigirCelda(parte, "porcentaje")}/${exigirCelda(total, "porcentaje")}*100`;
}

// PROMEDIO sobre un rango: `promedio("A2:A12")` → `=AVERAGE(A2:A12)`.
export function promedio(rango) {
  return `=AVERAGE(${exigirRango(rango, "promedio")})`;
}

// Resta entre dos celdas: `resta("D3", "E3")` → `=D3-E3`. La resta es
// un operador, no una función con nombre: la forma almacenada es la
// expresión con el guion, sin nombre de función. La añadió la Fase 4,
// Paso 7: el plan ordena el insoluto de Detalle "como fórmula de
// resta, tomada del catálogo de fórmulas de la Sección 0", pero el
// catálogo de la Sección 0 listaba solo seis funciones y ninguna
// podía emitir una resta — sin `resta`, el paso solo podía escribir
// la fórmula a mano, que es justo lo que el catálogo existe para
// evitar. La resta vive aquí, con la misma validación de celdas que
// el resto del catálogo, y el contrato de exportación la incluye.
export function resta(celdaA, celdaB) {
  return `=${exigirCelda(celdaA, "resta")}-${exigirCelda(celdaB, "resta")}`;
}
