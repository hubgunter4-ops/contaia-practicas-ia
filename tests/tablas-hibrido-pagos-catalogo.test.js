// Fase 5, Paso 1 — La matriz de 15 escenarios como dato versionado.
//
// Este test fija core/catalogo.js: exactamente 15 casos, ids únicos
// y estables, cada uno con id, nombre, descripción, qué debería
// pasar y resultado esperado para cada validación V1–V8, sin huecos.
// También fija la coherencia de los veredictos con lo que
// core/validations.js dice hoy, sin ejecutar el motor completo:
// las reglas que no producen avisos (V1, V2, V5, V6, V7) nunca se
// declaran con aviso, la V8 nunca se declara con error (su
// conError es siempre 0 y sus fallos siempre están vacíos), y el
// veredicto "no-aplica" es un resultado real de las ocho reglas
// (el modelo vacío no aplica en ninguna). Los 15 tests del motor
// que construyen el modelo mínimo de cada escenario y comprueban
// sus validaciones exactas son el Paso 2, no este.

import test from "node:test";
import assert from "node:assert/strict";
import {
  CATALOGO_VERSION,
  REGLAS_CATALOGO,
  VEREDICTOS_CATALOGO,
  ESCENARIOS_PAGOS,
  escenarioPorId,
} from "../src/tablas-hibrido/pagos/core/catalogo.js";
import {
  validarV1,
  validarV2,
  validarV3,
  validarV4,
  validarV5,
  validarV6,
  validarV7,
  validarV8,
} from "../src/tablas-hibrido/pagos/core/validations.js";

test("catalogo.js: la matriz tiene exactamente 15 escenarios", () => {
  assert.equal(ESCENARIOS_PAGOS.length, 15);
});

test("catalogo.js: el dato lleva su versión", () => {
  // Entero positivo: sube cuando cambia la matriz (ver la cabecera
  // de catalogo.js). No es la versión del motor ni de ASSET_VERSION.
  assert.equal(Number.isInteger(CATALOGO_VERSION), true);
  assert.ok(CATALOGO_VERSION >= 1);
});

test("catalogo.js: ids únicos, estables y en orden", () => {
  const ids = ESCENARIOS_PAGOS.map((escenario) => escenario.id);
  assert.deepEqual(ids, [
    "ESC-01",
    "ESC-02",
    "ESC-03",
    "ESC-04",
    "ESC-05",
    "ESC-06",
    "ESC-07",
    "ESC-08",
    "ESC-09",
    "ESC-10",
    "ESC-11",
    "ESC-12",
    "ESC-13",
    "ESC-14",
    "ESC-15",
  ]);
  assert.equal(new Set(ids).size, ids.length, "ids únicos");
});

test("catalogo.js: cada escenario tiene sus cinco campos, con texto", () => {
  for (const escenario of ESCENARIOS_PAGOS) {
    assert.deepEqual(Object.keys(escenario).sort(), [
      "deberiaPasar",
      "descripcion",
      "id",
      "nombre",
      "validaciones",
    ]);
    for (const campo of ["nombre", "descripcion", "deberiaPasar"]) {
      assert.equal(typeof escenario[campo], "string", `${escenario.id}.${campo}`);
      assert.ok(escenario[campo].trim().length > 0, `${escenario.id}.${campo} no vacío`);
    }
  }
});

test("catalogo.js: cada escenario cubre las ocho reglas, sin huecos", () => {
  assert.deepEqual(REGLAS_CATALOGO, ["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8"]);
  for (const escenario of ESCENARIOS_PAGOS) {
    assert.deepEqual(
      Object.keys(escenario.validaciones).sort(),
      ["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8"],
      `${escenario.id} cubre V1–V8`,
    );
    for (const regla of REGLAS_CATALOGO) {
      assert.ok(
        VEREDICTOS_CATALOGO.includes(escenario.validaciones[regla]),
        `${escenario.id}.${regla} usa el vocabulario`,
      );
    }
  }
});

test("catalogo.js: la matriz es dato congelado", () => {
  assert.ok(Object.isFrozen(ESCENARIOS_PAGOS));
  assert.ok(Object.isFrozen(REGLAS_CATALOGO));
  assert.ok(Object.isFrozen(VEREDICTOS_CATALOGO));
  for (const escenario of ESCENARIOS_PAGOS) {
    assert.ok(Object.isFrozen(escenario), `${escenario.id} congelado`);
    assert.ok(Object.isFrozen(escenario.validaciones), `${escenario.id}.validaciones congelado`);
  }
});

test("catalogo.js: escenarioPorId busca por id estable", () => {
  assert.equal(escenarioPorId("ESC-01").nombre, "Pago a una factura");
  assert.equal(escenarioPorId("ESC-12").nombre, "Duplicado en sesión");
  assert.equal(escenarioPorId("ESC-15").nombre, "Total del complemento descuadrado");
  assert.equal(escenarioPorId("ESC-16"), null);
  assert.equal(escenarioPorId(""), null);
  assert.equal(escenarioPorId(null), null);
});

// Los veredictos que no son "correcta": el resto de cada escenario
// es "correcta" y el test lo comprueba regla por regla. Es el
// oráculo compacto de la matriz: si alguien cambia un veredicto,
// este test lo caza sin duplicar la tabla entera.
const VEREDICTOS_NO_CORRECTA = {
  "ESC-09": { V1: "error" },
  "ESC-11": { V8: "aviso" },
  "ESC-12": { V3: "error", V7: "error" },
  "ESC-13": { V2: "error" },
  "ESC-14": { V4: "aviso" },
  "ESC-15": { V5: "error" },
};

test("catalogo.js: los veredictos declarados son los de la matriz", () => {
  for (const escenario of ESCENARIOS_PAGOS) {
    const esperados = VEREDICTOS_NO_CORRECTA[escenario.id] || {};
    for (const regla of REGLAS_CATALOGO) {
      assert.equal(
        escenario.validaciones[regla],
        esperados[regla] || "correcta",
        `${escenario.id}.${regla}`,
      );
    }
  }
});

test("catalogo.js: ningún escenario usa hoy el veredicto no-aplica", () => {
  // El vocabulario lo incluye (ver el test del modelo vacío abajo),
  // pero los 15 modelos mínimos traen los datos completos, así que
  // las ocho reglas aplican en los 15. Si un escenario futuro lo
  // necesita, este test se actualiza a propósito.
  for (const escenario of ESCENARIOS_PAGOS) {
    for (const regla of REGLAS_CATALOGO) {
      assert.notEqual(
        escenario.validaciones[regla],
        "no-aplica",
        `${escenario.id}.${regla}`,
      );
    }
  }
});

test("catalogo.js: coherencia con validations.js, sin ejecutar el motor", () => {
  // Lo que cada regla puede producir, según su resultado en
  // core/validations.js: V1, V2, V5, V6 y V7 no traen avisos
  // (su resultado no tiene conAviso); V8 nunca tiene errores
  // (su conError es siempre 0 y sus fallos siempre están vacíos).
  // La matriz no puede declarar un veredicto que el motor no
  // puede producir.
  const SIN_AVISO = ["V1", "V2", "V5", "V6", "V7"];
  for (const escenario of ESCENARIOS_PAGOS) {
    for (const regla of SIN_AVISO) {
      assert.notEqual(
        escenario.validaciones[regla],
        "aviso",
        `${escenario.id}.${regla} no puede ser aviso`,
      );
    }
    assert.notEqual(
      escenario.validaciones.V8,
      "error",
      `${escenario.id}.V8 no puede ser error`,
    );
  }
});

test("catalogo.js: no-aplica es un resultado real de las ocho reglas", () => {
  // Sonda mínima, no el motor completo: el modelo vacío no aplica
  // en ninguna regla, así que el veredicto "no-aplica" del
  // vocabulario existe en validations.js y no es solo una palabra.
  const vacio = { complementos: [], operaciones: [], documentos: [] };
  for (const validar of [
    validarV1,
    validarV2,
    validarV3,
    validarV4,
    validarV5,
    validarV6,
    validarV7,
    validarV8,
  ]) {
    assert.equal(validar(vacio).aplica, false, validar.name);
  }
});
