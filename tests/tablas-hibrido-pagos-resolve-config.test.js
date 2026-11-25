// Sección 0, Paso 5 — Resolución de configuración por jerarquía.
//
// Este test fija core/resolve-config.js: tres capas (sistema, RFC,
// sesión) que se fusionan clave por clave, con la sesión mandando
// sobre el RFC y el RFC sobre el sistema. Una capa ausente se ignora
// y una clave desconocida en cualquier capa produce un error
// explícito, nunca se ignora en silencio.
//
// La tolerancia no se escribe como literal en este archivo: se deriva
// de PAGOS_DEFAULTS con multiplicaciones. Los datos de prueba se
// construyen en el propio test, sin fixtures externos.

import test from "node:test";
import assert from "node:assert/strict";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";
import {
  resolvePagosConfig,
  PagosConfigError,
} from "../src/tablas-hibrido/pagos/core/resolve-config.js";

// Tolerancias distintas de la del sistema, sin escribir literales.
const TOLERANCIA_RFC = PAGOS_DEFAULTS.tolerancia * 2;
const TOLERANCIA_SESION = PAGOS_DEFAULTS.tolerancia * 5;

function congelarProfundo(valor) {
  if (valor !== null && typeof valor === "object") {
    for (const hijo of Object.values(valor)) congelarProfundo(hijo);
    Object.freeze(valor);
  }
  return valor;
}

test("resolve-config: solo sistema devuelve la configuración del sistema", () => {
  assert.deepEqual(resolvePagosConfig({ sistema: PAGOS_DEFAULTS }), PAGOS_DEFAULTS);
});

test("resolve-config: el resultado es una copia nueva, no toca el sistema", () => {
  const toleranciaOriginal = PAGOS_DEFAULTS.tolerancia;
  const efectiva = resolvePagosConfig({ sistema: PAGOS_DEFAULTS });
  efectiva.tolerancia = TOLERANCIA_RFC;
  efectiva.validacionesActivas.V1 = false;
  assert.equal(PAGOS_DEFAULTS.tolerancia, toleranciaOriginal);
  assert.equal(PAGOS_DEFAULTS.validacionesActivas.V1, true);
});

test("resolve-config: el RFC gana sobre el sistema en la clave que toca", () => {
  const efectiva = resolvePagosConfig({
    sistema: PAGOS_DEFAULTS,
    rfc: { tolerancia: TOLERANCIA_RFC },
  });
  assert.equal(efectiva.tolerancia, TOLERANCIA_RFC);
  // El resto queda del sistema, sin tocar.
  assert.equal(efectiva.resumenGraficoMedida, PAGOS_DEFAULTS.resumenGraficoMedida);
  assert.deepEqual(efectiva.validacionesActivas, PAGOS_DEFAULTS.validacionesActivas);
  assert.deepEqual(efectiva.limites, PAGOS_DEFAULTS.limites);
});

test("resolve-config: la sesión gana sobre el RFC y el RFC sobre el sistema", () => {
  const efectiva = resolvePagosConfig({
    sistema: PAGOS_DEFAULTS,
    rfc: {
      tolerancia: TOLERANCIA_RFC,
      limites: { zipMaxBytes: 10 * 1024 * 1024 },
    },
    sesion: { tolerancia: TOLERANCIA_SESION },
  });
  // La sesión gana en la clave que los tres tocan.
  assert.equal(efectiva.tolerancia, TOLERANCIA_SESION);
  // El RFC gana en la clave que la sesión no toca.
  assert.equal(efectiva.limites.zipMaxBytes, 10 * 1024 * 1024);
  // El sistema queda en lo que nadie tocó.
  assert.equal(efectiva.limites.xmlMaxBytes, PAGOS_DEFAULTS.limites.xmlMaxBytes);
});

test("resolve-config: la precedencia es clave por clave en validacionesActivas", () => {
  const efectiva = resolvePagosConfig({
    sistema: PAGOS_DEFAULTS,
    rfc: { validacionesActivas: { V3: false } },
    sesion: { validacionesActivas: { V5: false } },
  });
  // Cada capa apaga su regla sin borrar las demás: la fusión no es
  // por objeto entero. Si lo fuera, V3 o V5 volverían a true.
  assert.equal(efectiva.validacionesActivas.V3, false);
  assert.equal(efectiva.validacionesActivas.V5, false);
  for (const clave of ["V1", "V2", "V4", "V6", "V7", "V8"]) {
    assert.equal(efectiva.validacionesActivas[clave], true);
  }
});

test("resolve-config: la precedencia es clave por clave en umbralesAnomalia", () => {
  const efectiva = resolvePagosConfig({
    sistema: PAGOS_DEFAULTS,
    rfc: { umbralesAnomalia: { montoMaximoPago: 100000 } },
    sesion: { umbralesAnomalia: { saldoInsolutoNegativo: false } },
  });
  assert.equal(efectiva.umbralesAnomalia.montoMaximoPago, 100000);
  assert.equal(efectiva.umbralesAnomalia.saldoInsolutoNegativo, false);
});

test("resolve-config: las listas se reemplazan enteras, no se concatenan", () => {
  const efectiva = resolvePagosConfig({
    sistema: PAGOS_DEFAULTS,
    sesion: { entradasAdmitidas: ["zip", "csv"] },
  });
  assert.deepEqual(efectiva.entradasAdmitidas, ["zip", "csv"]);
});

test("resolve-config: el resultado no comparte referencias con las capas", () => {
  const rfc = { validacionesActivas: { V3: false }, entradasAdmitidas: ["zip"] };
  const efectiva = resolvePagosConfig({ sistema: PAGOS_DEFAULTS, rfc });
  efectiva.validacionesActivas.V3 = true;
  efectiva.entradasAdmitidas.push("csv");
  assert.equal(rfc.validacionesActivas.V3, false);
  assert.deepEqual(rfc.entradasAdmitidas, ["zip"]);
});

test("resolve-config: una capa ausente se ignora", () => {
  const soloSistema = resolvePagosConfig({ sistema: PAGOS_DEFAULTS });
  assert.deepEqual(
    resolvePagosConfig({ sistema: PAGOS_DEFAULTS, rfc: undefined, sesion: null }),
    soloSistema,
  );
});

test("resolve-config: sin capas devuelve la configuración vacía", () => {
  assert.deepEqual(resolvePagosConfig({}), {});
  assert.deepEqual(resolvePagosConfig(), {});
});

test("resolve-config: una clave desconocida en el sistema produce error explícito", () => {
  assert.throws(
    () => resolvePagosConfig({ sistema: { ...PAGOS_DEFAULTS, claveInventada: 1 } }),
    (error) => {
      assert.ok(error instanceof PagosConfigError);
      assert.equal(error.code, "CLAVE_DESCONOCIDA");
      assert.match(error.message, /claveInventada/);
      return true;
    },
  );
});

test("resolve-config: una clave desconocida en el RFC produce error y nombra la capa", () => {
  assert.throws(
    () => resolvePagosConfig({ sistema: PAGOS_DEFAULTS, rfc: { otraClave: true } }),
    (error) => {
      assert.ok(error instanceof PagosConfigError);
      assert.equal(error.code, "CLAVE_DESCONOCIDA");
      assert.match(error.message, /otraClave/);
      assert.match(error.message, /"rfc"/);
      return true;
    },
  );
});

test("resolve-config: una clave desconocida en la sesión produce error y nombra la capa", () => {
  assert.throws(
    () =>
      resolvePagosConfig({
        sistema: PAGOS_DEFAULTS,
        sesion: { sesionClave: "x" },
      }),
    (error) => {
      assert.ok(error instanceof PagosConfigError);
      assert.equal(error.code, "CLAVE_DESCONOCIDA");
      assert.match(error.message, /sesionClave/);
      assert.match(error.message, /"sesion"/);
      return true;
    },
  );
});

test("resolve-config: una clave desconocida anidada también produce error", () => {
  assert.throws(
    () =>
      resolvePagosConfig({
        sistema: PAGOS_DEFAULTS,
        rfc: { validacionesActivas: { V9: true } },
      }),
    (error) => {
      assert.ok(error instanceof PagosConfigError);
      assert.equal(error.code, "CLAVE_DESCONOCIDA");
      assert.match(error.message, /validacionesActivas\.V9/);
      return true;
    },
  );
  assert.throws(
    () =>
      resolvePagosConfig({
        sistema: PAGOS_DEFAULTS,
        sesion: { limites: { zipMaximo: 1 } },
      }),
    (error) => {
      assert.ok(error instanceof PagosConfigError);
      assert.equal(error.code, "CLAVE_DESCONOCIDA");
      assert.match(error.message, /limites\.zipMaximo/);
      return true;
    },
  );
});

test("resolve-config: un valor simple donde va un objeto es error explícito", () => {
  assert.throws(
    () =>
      resolvePagosConfig({
        sistema: PAGOS_DEFAULTS,
        sesion: { validacionesActivas: false },
      }),
    (error) => {
      assert.ok(error instanceof PagosConfigError);
      assert.equal(error.code, "FORMA_INCOMPATIBLE");
      assert.match(error.message, /validacionesActivas/);
      return true;
    },
  );
});

test("resolve-config: un objeto donde va un valor simple es error explícito", () => {
  assert.throws(
    () =>
      resolvePagosConfig({
        sistema: PAGOS_DEFAULTS,
        rfc: { tolerancia: { valor: TOLERANCIA_RFC } },
      }),
    (error) => {
      assert.ok(error instanceof PagosConfigError);
      assert.equal(error.code, "FORMA_INCOMPATIBLE");
      assert.match(error.message, /tolerancia/);
      return true;
    },
  );
});

test("resolve-config: una capa que no es un objeto es error explícito", () => {
  assert.throws(
    () => resolvePagosConfig({ sistema: PAGOS_DEFAULTS, rfc: "ABC123" }),
    (error) => {
      assert.ok(error instanceof PagosConfigError);
      assert.equal(error.code, "CAPA_INVALIDA");
      assert.match(error.message, /"rfc"/);
      return true;
    },
  );
  assert.throws(
    () => resolvePagosConfig({ sistema: PAGOS_DEFAULTS, sesion: 42 }),
    (error) => {
      assert.ok(error instanceof PagosConfigError);
      assert.equal(error.code, "CAPA_INVALIDA");
      assert.match(error.message, /"sesion"/);
      return true;
    },
  );
});

test("resolve-config: las capas congeladas no se mutan al resolver", () => {
  const sistema = congelarProfundo({ ...PAGOS_DEFAULTS });
  const rfc = congelarProfundo({ tolerancia: TOLERANCIA_RFC });
  const sesion = congelarProfundo({ validacionesActivas: { V8: false } });
  const efectiva = resolvePagosConfig({ sistema, rfc, sesion });
  assert.equal(efectiva.tolerancia, TOLERANCIA_RFC);
  assert.equal(efectiva.validacionesActivas.V8, false);
  assert.equal(efectiva.validacionesActivas.V1, true);
});
