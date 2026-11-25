// Sección 0, Función 1, Paso 2 — Registro de fuentes por parámetro.
//
// El motor rechaza cualquier fuente no habilitada en la configuración
// efectiva de la sesión, con un error por archivo, no con un fallo
// general. La configuración efectiva es la que devuelve
// `resolvePagosConfig` (Sección 0, Paso 5); por defecto solo ZIP
// está admitida (`entradasAdmitidas: ["zip"]` en `PAGOS_DEFAULTS`).
//
// No hay ninguna fuente CSV real en este paso (el plan no habilita
// ninguna fuente nueva): el CSV de los tests es una fuente falsa
// construida a mano con la interfaz del Paso 1, suficiente para
// comprobar el rechazo, porque la puerta decide por el `tipo` antes
// de leer nada. Ninguna cifra de la fixture del video aparece aquí:
// los archivos son textos sintéticos mínimos.

import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {
  extractXmlEntries,
} from "../src/tablas-hibrido/pagos/core/zip.js";
import { PAGOS_DEFAULTS } from "../src/tablas-hibrido/pagos/core/defaults.js";
import { resolvePagosConfig } from "../src/tablas-hibrido/pagos/core/resolve-config.js";
import {
  PagosFuenteError,
  crearFuenteMemoria,
  crearFuenteZip,
  esEntradaAdmitida,
  leerFuente,
} from "../src/tablas-hibrido/pagos/adapters/sources/source.js";

// Construye un ZIP en memoria con JSZip.
async function buildZip(files) {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({ type: "uint8array", compression: "STORE" });
}

async function assertFuenteError(promise, code) {
  try {
    await promise;
  } catch (error) {
    assert.ok(
      error instanceof PagosFuenteError,
      `se esperaba PagosFuenteError, llegó ${error}`,
    );
    assert.equal(error.code, code);
    assert.ok(error.message.length > 0, "el error debe explicar el motivo");
    return;
  }
  assert.fail(`se esperaba el error ${code} y no se lanzó ninguno`);
}

// Configuración efectiva con solo los valores del sistema
// (PAGOS_DEFAULTS): solo ZIP admitida.
function configPorDefecto() {
  return resolvePagosConfig({ sistema: PAGOS_DEFAULTS });
}

// Fuente falsa de tipo "csv": su `leer` recibe una lista de archivos
// y la devuelve con la forma de la interfaz. No hay ninguna fuente
// CSV real en este paso; esta basta para comprobar el registro,
// porque la puerta decide por el `tipo` antes de leer nada.
// `fueLlamada()` dice si `leer` llegó a ejecutarse.
function crearFuenteCsv() {
  let llamadas = 0;
  const fuente = {
    tipo: "csv",
    async leer(archivos) {
      llamadas += 1;
      return {
        files: archivos.map((a) => ({ name: a.name, text: a.text })),
        errors: [],
      };
    },
  };
  return { fuente, fueLlamada: () => llamadas > 0 };
}

test("registro: con la configuración por defecto, un CSV se rechaza con error por archivo (verificación del plan)", async () => {
  const { fuente, fueLlamada } = crearFuenteCsv();
  const salida = await leerFuente(
    fuente,
    [{ name: "datos.csv", text: "a;b\n1;2" }],
    { config: configPorDefecto() },
  );
  assert.deepEqual(Object.keys(salida).sort(), ["errors", "files"]);
  assert.deepEqual(salida.files, []);
  assert.equal(salida.errors.length, 1);
  assert.equal(salida.errors[0].name, "datos.csv");
  assert.equal(salida.errors[0].code, "ENTRADA_NO_ADMITIDA");
  assert.match(salida.errors[0].message, /"csv"/);
  assert.match(salida.errors[0].message, /datos\.csv/);
  assert.match(salida.errors[0].message, /zip/);
  // El rechazo es por archivo, no un fallo general: no se lanza
  // ninguna excepción y la fuente no se lee (el CSV nunca se abre).
  assert.equal(fueLlamada(), false);
});

test("registro: el rechazo es por archivo: varios CSV dan un error por archivo y ninguno se lee", async () => {
  const { fuente, fueLlamada } = crearFuenteCsv();
  const entrada = [
    { name: "enero.csv", text: "a;b\n1;2" },
    { name: "febrero.csv", text: "a;b\n3;4" },
    { name: "marzo.csv", text: "a;b\n5;6" },
  ];
  const salida = await leerFuente(fuente, entrada, {
    config: configPorDefecto(),
  });
  assert.deepEqual(salida.files, []);
  assert.deepEqual(
    salida.errors.map((e) => e.name),
    ["enero.csv", "febrero.csv", "marzo.csv"],
  );
  assert.ok(
    salida.errors.every((e) => e.code === "ENTRADA_NO_ADMITIDA"),
    "todos los errores son ENTRADA_NO_ADMITIDA",
  );
  assert.ok(
    salida.errors.every((e) => e.message.length > 0),
    "cada error explica el motivo",
  );
  assert.equal(fueLlamada(), false);
});

test("registro: con la misma configuración por defecto, un ZIP admitido se lee normal", async () => {
  const zip = await buildZip({ "a.xml": "<a>uno</a>" });
  const porInterfaz = await leerFuente(crearFuenteZip(), zip, {
    config: configPorDefecto(),
  });
  const directo = await extractXmlEntries(zip);
  assert.deepEqual(porInterfaz, directo);
  assert.deepEqual(porInterfaz.files, [{ name: "a.xml", text: "<a>uno</a>" }]);
  assert.deepEqual(porInterfaz.errors, []);
});

test("registro: el rechazo no toca al resto de la carga: tras rechazar un CSV, un ZIP se lee con la misma configuración", async () => {
  const config = configPorDefecto();
  const { fuente: csv } = crearFuenteCsv();
  const rechazado = await leerFuente(
    csv,
    [{ name: "datos.csv", text: "a;b\n1;2" }],
    { config },
  );
  assert.deepEqual(rechazado.files, []);
  assert.equal(rechazado.errors.length, 1);
  const zip = await buildZip({ "a.xml": "<a>uno</a>" });
  const admitido = await leerFuente(crearFuenteZip(), zip, { config });
  assert.deepEqual(admitido.files, [{ name: "a.xml", text: "<a>uno</a>" }]);
  assert.deepEqual(admitido.errors, []);
});

test("registro: la sesión puede admitir el CSV por parámetro", async () => {
  const config = resolvePagosConfig({
    sistema: PAGOS_DEFAULTS,
    sesion: { entradasAdmitidas: ["zip", "csv"] },
  });
  const { fuente, fueLlamada } = crearFuenteCsv();
  const salida = await leerFuente(
    fuente,
    [{ name: "datos.csv", text: "a;b\n1;2" }],
    { config },
  );
  assert.equal(fueLlamada(), true);
  assert.deepEqual(salida.files, [{ name: "datos.csv", text: "a;b\n1;2" }]);
  assert.deepEqual(salida.errors, []);
});

test("registro: la lista se reemplaza entera, no se concatena: una sesión con solo CSV admite el CSV y rechaza el ZIP", async () => {
  const config = resolvePagosConfig({
    sistema: PAGOS_DEFAULTS,
    sesion: { entradasAdmitidas: ["csv"] },
  });
  const { fuente: csv, fueLlamada } = crearFuenteCsv();
  const admitido = await leerFuente(
    csv,
    [{ name: "datos.csv", text: "a;b\n1;2" }],
    { config },
  );
  assert.equal(fueLlamada(), true);
  assert.equal(admitido.files.length, 1);
  const zip = await buildZip({ "a.xml": "<a>uno</a>" });
  const rechazado = await leerFuente(crearFuenteZip(), zip, { config });
  assert.deepEqual(rechazado.files, []);
  assert.equal(rechazado.errors.length, 1);
  assert.equal(rechazado.errors[0].code, "ENTRADA_NO_ADMITIDA");
  assert.match(rechazado.errors[0].message, /"zip"/);
  assert.match(rechazado.errors[0].message, /csv/);
});

test("registro: sin config no hay puerta: leerFuente sin opciones.config se comporta como antes", async () => {
  const lista = [{ name: "a.xml", text: "<a>uno</a>" }];
  const salida = await leerFuente(crearFuenteMemoria(), lista);
  assert.deepEqual(salida.files, lista);
  assert.deepEqual(salida.errors, []);
  const { fuente: csv, fueLlamada } = crearFuenteCsv();
  const salidaCsv = await leerFuente(csv, [
    { name: "datos.csv", text: "a;b\n1;2" },
  ]);
  assert.equal(fueLlamada(), true);
  assert.equal(salidaCsv.files.length, 1);
});

test("esEntradaAdmitida: con la configuración por defecto, zip sí y csv y memoria no", () => {
  const config = configPorDefecto();
  assert.equal(esEntradaAdmitida("zip", config), true);
  assert.equal(esEntradaAdmitida("csv", config), false);
  assert.equal(esEntradaAdmitida("memoria", config), false);
  assert.equal(esEntradaAdmitida("pdf", config), false);
  assert.equal(esEntradaAdmitida("xlsx", config), false);
  assert.equal(esEntradaAdmitida("", config), false);
  assert.equal(esEntradaAdmitida(42, config), false);
});

test("esEntradaAdmitida: la sesión manda sobre el sistema para las entradas", () => {
  const config = resolvePagosConfig({
    sistema: PAGOS_DEFAULTS,
    sesion: { entradasAdmitidas: ["csv"] },
  });
  assert.equal(esEntradaAdmitida("csv", config), true);
  assert.equal(esEntradaAdmitida("zip", config), false);
  const conRfc = resolvePagosConfig({
    sistema: PAGOS_DEFAULTS,
    rfc: { entradasAdmitidas: ["zip", "csv"] },
  });
  assert.equal(esEntradaAdmitida("csv", conRfc), true);
  assert.equal(esEntradaAdmitida("zip", conRfc), true);
});

test("registro: una config sin entradasAdmitidas como lista es CONFIG_INVALIDA, no un rechazo silencioso", async () => {
  const zip = await buildZip({ "a.xml": "<a>uno</a>" });
  await assertFuenteError(
    leerFuente(crearFuenteZip(), zip, { config: {} }),
    "CONFIG_INVALIDA",
  );
  await assertFuenteError(
    leerFuente(crearFuenteZip(), zip, { config: { entradasAdmitidas: "zip" } }),
    "CONFIG_INVALIDA",
  );
  assert.throws(
    () => esEntradaAdmitida("zip", {}),
    (error) => error instanceof PagosFuenteError && error.code === "CONFIG_INVALIDA",
  );
  assert.throws(
    () => esEntradaAdmitida("zip", undefined),
    (error) => error instanceof PagosFuenteError && error.code === "CONFIG_INVALIDA",
  );
});

test("registro: config null es ausente, como las capas de resolvePagosConfig: no hay puerta", async () => {
  const zip = await buildZip({ "a.xml": "<a>uno</a>" });
  const salida = await leerFuente(crearFuenteZip(), zip, { config: null });
  assert.deepEqual(salida.files, [{ name: "a.xml", text: "<a>uno</a>" }]);
  assert.deepEqual(salida.errors, []);
});

test("registro: FUENTE_INVALIDA sigue primero: una fuente inválida con config lanza antes del registro", async () => {
  const config = configPorDefecto();
  await assertFuenteError(leerFuente(null, [], { config }), "FUENTE_INVALIDA");
  await assertFuenteError(
    leerFuente({ tipo: "csv" }, [], { config }),
    "FUENTE_INVALIDA",
  );
  await assertFuenteError(
    leerFuente({ leer: async () => ({ files: [], errors: [] }) }, [], { config }),
    "FUENTE_INVALIDA",
  );
});

test("registro: el rechazo nombra la entrada aunque venga como un solo archivo con nombre", async () => {
  const { fuente, fueLlamada } = crearFuenteCsv();
  const salida = await leerFuente(
    fuente,
    { name: "datos.csv", text: "a;b\n1;2" },
    { config: configPorDefecto() },
  );
  assert.deepEqual(salida.files, []);
  assert.equal(salida.errors.length, 1);
  assert.equal(salida.errors[0].name, "datos.csv");
  assert.equal(salida.errors[0].code, "ENTRADA_NO_ADMITIDA");
  assert.equal(fueLlamada(), false);
});

test("registro: el rechazo de una entrada sin nombre usa el tipo de la fuente", async () => {
  const { fuente, fueLlamada } = crearFuenteCsv();
  const salida = await leerFuente(fuente, new Uint8Array([1, 2, 3]), {
    config: configPorDefecto(),
  });
  assert.deepEqual(salida.files, []);
  assert.equal(salida.errors.length, 1);
  assert.equal(salida.errors[0].name, "csv");
  assert.equal(salida.errors[0].code, "ENTRADA_NO_ADMITIDA");
  assert.equal(fueLlamada(), false);
});

test("registro: la fuente en memoria también pasa por el registro cuando hay config", async () => {
  const lista = [
    { name: "a.xml", text: "<a>uno</a>" },
    { name: "b.xml", text: "<a>dos</a>" },
  ];
  const rechazado = await leerFuente(crearFuenteMemoria(), lista, {
    config: configPorDefecto(),
  });
  assert.deepEqual(rechazado.files, []);
  assert.deepEqual(
    rechazado.errors.map((e) => e.name),
    ["a.xml", "b.xml"],
  );
  assert.ok(
    rechazado.errors.every((e) => e.code === "ENTRADA_NO_ADMITIDA"),
  );
  const admitida = await leerFuente(crearFuenteMemoria(), lista, {
    config: resolvePagosConfig({
      sistema: PAGOS_DEFAULTS,
      sesion: { entradasAdmitidas: ["zip", "memoria"] },
    }),
  });
  assert.deepEqual(admitida.files, lista);
  assert.deepEqual(admitida.errors, []);
});

test("registro: las demás opciones pasan a la fuente admitida", async () => {
  const zip = await buildZip({
    "pequeno.xml": "<a>ok</a>",
    "grande.xml": "x".repeat(100),
  });
  const { files, errors } = await leerFuente(crearFuenteZip(), zip, {
    config: configPorDefecto(),
    maxFileBytes: 30,
  });
  assert.deepEqual(files, [{ name: "pequeno.xml", text: "<a>ok</a>" }]);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].name, "grande.xml");
  assert.equal(errors[0].code, "XML_TOO_LARGE");
});
