// Sección 0, Función 3, Paso 4 — Catálogo cerrado de fórmulas permitidas.
//
// Test por fórmula: cada función del catálogo produce la cadena esperada
// para un rango de ejemplo, incluidas las comas y los criterios entre
// comillas. Los rangos y criterios son de ejemplo ("03" es una clave SAT
// de forma de pago, no una cifra del fixture): ninguna cifra de la
// fixture del video aparece aquí ni en el código de producción.

import test from "node:test";
import assert from "node:assert/strict";
import {
  contarSi,
  contarSiConjunto,
  porcentaje,
  promedio,
  resta,
  si,
  suma,
  sumarSi,
  sumarSiConjunto,
} from "../src/tablas-hibrido/pagos/core/formulas.js";

test("suma: un rango produce la cadena SUMA con comas", () => {
  assert.equal(suma("A2:A12"), "=SUM(A2:A12)");
});

test("suma: admite el prefijo de hoja", () => {
  assert.equal(suma("Registro!B2:B12"), "=SUM(Registro!B2:B12)");
});

test("contarSi: el criterio de texto va entre comillas", () => {
  assert.equal(contarSi("Registro!C2:C12", "03"), '=COUNTIF(Registro!C2:C12,"03")');
});

test("contarSi: el criterio numérico va sin comillas", () => {
  assert.equal(contarSi("A2:A12", 2), "=COUNTIF(A2:A12,2)");
});

test("contarSi: una comilla dentro del criterio se duplica como en Excel", () => {
  assert.equal(contarSi("A2:A12", 'a"b'), '=COUNTIF(A2:A12,"a""b")');
});

test("sumarSi: criterio entre comillas y rangos con hoja, separados por comas", () => {
  assert.equal(
    sumarSi("Registro!C2:C12", "03", "Registro!B2:B12"),
    '=SUMIF(Registro!C2:C12,"03",Registro!B2:B12)',
  );
});

test("sumarSi: el criterio numérico va sin comillas", () => {
  assert.equal(sumarSi("A2:A12", 1, "B2:B12"), "=SUMIF(A2:A12,1,B2:B12)");
});

// Fase 4, Paso 9 — COUNTIFS y SUMIFS para la distribución por
// (moneda, clave): dos pares rango-criterio, con el rango de suma
// primero en SUMIFS, como en Excel.
test("contarSiConjunto: dos pares rango-criterio producen la cadena COUNTIFS", () => {
  assert.equal(
    contarSiConjunto("Registro!B2:B12", "03", "Registro!C2:C12", "MXN"),
    '=COUNTIFS(Registro!B2:B12,"03",Registro!C2:C12,"MXN")',
  );
});

test("contarSiConjunto: el criterio numérico va sin comillas", () => {
  assert.equal(
    contarSiConjunto("A2:A12", 2, "B2:B12", "MXN"),
    '=COUNTIFS(A2:A12,2,B2:B12,"MXN")',
  );
});

test("sumarSiConjunto: el rango de suma va primero y luego los dos pares", () => {
  assert.equal(
    sumarSiConjunto("Registro!D2:D12", "Registro!B2:B12", "03", "Registro!C2:C12", "MXN"),
    '=SUMIFS(Registro!D2:D12,Registro!B2:B12,"03",Registro!C2:C12,"MXN")',
  );
});

test("si: la condición es un fragmento y los valores de texto van entre comillas", () => {
  assert.equal(si("A2>0", "Sí", "No"), '=IF(A2>0,"Sí","No")');
});

test("si: los valores numéricos van sin comillas", () => {
  assert.equal(si("A2>0", 1, 0), "=IF(A2>0,1,0)");
});

test("porcentaje: división por cien sobre el total", () => {
  assert.equal(porcentaje("B2", "B7"), "=B2/B7*100");
});

test("porcentaje: admite celdas con prefijo de hoja", () => {
  assert.equal(porcentaje("Resumen!B2", "Resumen!B7"), "=Resumen!B2/Resumen!B7*100");
});

test("promedio: un rango produce la cadena PROMEDIO", () => {
  assert.equal(promedio("A2:A12"), "=AVERAGE(A2:A12)");
});

test("resta: dos celdas producen la expresión con el guion", () => {
  assert.equal(resta("D3", "E3"), "=D3-E3");
});

test("resta: admite celdas con prefijo de hoja", () => {
  assert.equal(resta("Detalle!D3", "Detalle!E3"), "=Detalle!D3-Detalle!E3");
});

test("resta: es un operador entre celdas, no una función con nombre", () => {
  const cadena = resta("D3", "E3");
  assert.ok(!cadena.includes("("), "la resta no lleva paréntesis ni nombre de función");
  assert.ok(cadena.startsWith("="));
});

test("toda fórmula del catálogo empieza por '=': nunca es un valor pegado", () => {
  const formulas = [
    suma("A2:A12"),
    contarSi("A2:A12", "03"),
    contarSiConjunto("A2:A12", "03", "B2:B12", "MXN"),
    sumarSi("A2:A12", "03", "B2:B12"),
    sumarSiConjunto("C2:C12", "A2:A12", "03", "B2:B12", "MXN"),
    si("A2>0", "Sí", "No"),
    porcentaje("B2", "B7"),
    promedio("A2:A12"),
    resta("D3", "E3"),
  ];
  assert.equal(formulas.length, 9);
  for (const formula of formulas) {
    assert.ok(formula.startsWith("="), `la fórmula debe empezar por "=": ${formula}`);
  }
});

test("suma y promedio rechazan lo que no es un rango", () => {
  assert.throws(() => suma(""), TypeError);
  assert.throws(() => suma(12), TypeError);
  assert.throws(() => suma("A2:"), TypeError);
  assert.throws(() => suma("2A"), TypeError);
  assert.throws(() => suma("a2:a12"), TypeError);
  assert.throws(() => promedio(null), TypeError);
  assert.throws(() => promedio("Hoja con espacios!A2:A12"), TypeError);
});

test("contarSi y sumarSi rechazan un criterio que no es texto ni número", () => {
  assert.throws(() => contarSi("A2:A12", true), TypeError);
  assert.throws(() => contarSi("A2:A12", { clave: "03" }), TypeError);
  assert.throws(() => contarSi("A2:A12", Number.NaN), TypeError);
  assert.throws(() => sumarSi("A2:A12", undefined, "B2:B12"), TypeError);
  assert.throws(() => sumarSi("A2:A12", "03", "B2:"), TypeError);
});

test("si rechaza condición vacía y valores que no son texto ni número", () => {
  assert.throws(() => si("", "Sí", "No"), TypeError);
  assert.throws(() => si(1, "Sí", "No"), TypeError);
  assert.throws(() => si("A2>0", true, "No"), TypeError);
  assert.throws(() => si("A2>0", "Sí", null), TypeError);
});

test("porcentaje rechaza lo que no es una celda", () => {
  assert.throws(() => porcentaje("B2:B7", "B7"), TypeError);
  assert.throws(() => porcentaje("", "B7"), TypeError);
  assert.throws(() => porcentaje("B2", 7), TypeError);
});

test("resta rechaza lo que no es una celda", () => {
  assert.throws(() => resta("D3:E3", "E3"), TypeError);
  assert.throws(() => resta("", "E3"), TypeError);
  assert.throws(() => resta("D3", 3), TypeError);
  assert.throws(() => resta("d3", "e3"), TypeError);
  assert.throws(() => resta("Hoja con espacios!D3", "E3"), TypeError);
});

test("contarSiConjunto y sumarSiConjunto rechazan rangos y criterios no válidos", () => {
  assert.throws(() => contarSiConjunto("A2:", "03", "B2:B12", "MXN"), TypeError);
  assert.throws(() => contarSiConjunto("A2:A12", "03", "B2:", "MXN"), TypeError);
  assert.throws(() => contarSiConjunto("A2:A12", true, "B2:B12", "MXN"), TypeError);
  assert.throws(() => contarSiConjunto("A2:A12", "03", "B2:B12", null), TypeError);
  assert.throws(
    () => sumarSiConjunto("C2:", "A2:A12", "03", "B2:B12", "MXN"),
    TypeError,
  );
  assert.throws(
    () => sumarSiConjunto("C2:C12", "A2:A12", "03", "B2:B12", {}),
    TypeError,
  );
});
