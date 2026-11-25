// Sección 0, Función 1, Paso 1 — Interfaz única de fuente.
//
// Los ZIP de prueba se construyen aquí mismo con JSZip (la misma
// dependencia que usa la extracción), sin fixtures externos y sin leer
// ningún archivo del disco. Ninguna cifra de la fixture del video
// aparece aquí: los XML son textos sintéticos mínimos y la fuente no
// los interpreta (eso es parser.js).

import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {
  PagosZipError,
  extractXmlEntries,
} from "../src/tablas-hibrido/pagos/core/zip.js";
import {
  PagosFuenteError,
  crearFuenteMemoria,
  crearFuenteZip,
  esFuentePagos,
  leerFuente,
  validarFuente,
} from "../src/tablas-hibrido/pagos/adapters/sources/source.js";

// Construye un ZIP en memoria con JSZip.
// files: { nombre: contenido } (el contenido es texto).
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

async function assertZipError(promise, code) {
  try {
    await promise;
  } catch (error) {
    assert.ok(
      error instanceof PagosZipError,
      `se esperaba PagosZipError, llegó ${error}`,
    );
    assert.equal(error.code, code);
    assert.ok(error.message.length > 0, "el error debe explicar el motivo");
    return;
  }
  assert.fail(`se esperaba el error ${code} y no se lanzó ninguno`);
}

test("fuente zip: crearFuenteZip devuelve una fuente válida de tipo zip", () => {
  const fuente = crearFuenteZip();
  assert.equal(fuente.tipo, "zip");
  assert.equal(typeof fuente.leer, "function");
  assert.equal(esFuentePagos(fuente), true);
  assert.equal(validarFuente(fuente), true);
});

test("fuente zip: leerFuente devuelve la misma lista que extractXmlEntries, sin traducir nada", async () => {
  const zip = await buildZip({
    "a.xml": "<a>uno</a>",
    "notas.txt": "esto no es XML",
    "b.xml": "<a>dos</a>",
  });
  const porInterfaz = await leerFuente(crearFuenteZip(), zip);
  const directo = await extractXmlEntries(zip);
  assert.deepEqual(porInterfaz, directo);
  assert.deepEqual(porInterfaz.files, [
    { name: "a.xml", text: "<a>uno</a>" },
    { name: "b.xml", text: "<a>dos</a>" },
  ]);
  assert.deepEqual(porInterfaz.errors, []);
  // El .txt no aparece ni en files ni en errors: se ignora en silencio.
  assert.equal(
    porInterfaz.files.some((f) => f.name === "notas.txt"),
    false,
  );
  assert.equal(
    porInterfaz.errors.some((e) => e.name === "notas.txt"),
    false,
  );
});

test("fuente zip: las opciones pasan a la extracción; el XML grande va a errors sin abortar al pequeño", async () => {
  const zip = await buildZip({
    "pequeno.xml": "<a>ok</a>",
    "grande.xml": "x".repeat(100),
  });
  const { files, errors } = await leerFuente(crearFuenteZip(), zip, {
    maxFileBytes: 30,
  });
  assert.deepEqual(files, [{ name: "pequeno.xml", text: "<a>ok</a>" }]);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].name, "grande.xml");
  assert.equal(errors[0].code, "XML_TOO_LARGE");
  assert.ok(errors[0].message.length > 0, "el error debe explicar el motivo");
});

test("fuente zip: un archivo que no es ZIP propaga PagosZipError NOT_A_ZIP sin envolverlo", async () => {
  await assertZipError(
    leerFuente(crearFuenteZip(), new Uint8Array([1, 2, 3, 4])),
    "NOT_A_ZIP",
  );
});

test("fuente zip: un ZIP vacío propaga PagosZipError EMPTY_ZIP", async () => {
  const vacio = await new JSZip().generateAsync({
    type: "uint8array",
    compression: "STORE",
  });
  await assertZipError(leerFuente(crearFuenteZip(), vacio), "EMPTY_ZIP");
});

test("fuente memoria: devuelve la lista con la misma forma que la fuente ZIP", async () => {
  const lista = [
    { name: "a.xml", text: "<a>uno</a>" },
    { name: "b.xml", text: "<a>dos</a>" },
  ];
  const salida = await leerFuente(crearFuenteMemoria(), lista);
  assert.deepEqual(Object.keys(salida).sort(), ["errors", "files"]);
  assert.deepEqual(salida.files, lista);
  assert.deepEqual(salida.errors, []);
  assert.equal(esFuentePagos(crearFuenteMemoria()), true);
  assert.equal(crearFuenteMemoria().tipo, "memoria");
});

test("fuente memoria y fuente ZIP producen exactamente la misma forma de salida (verificación del plan)", async () => {
  const contenido = {
    "a.xml": "<a>uno</a>",
    "b.xml": "<a>dos</a>",
  };
  const zip = await buildZip(contenido);
  const porZip = await leerFuente(crearFuenteZip(), zip);
  const lista = Object.entries(contenido).map(([name, text]) => ({
    name,
    text,
  }));
  const porMemoria = await leerFuente(crearFuenteMemoria(), lista);
  assert.deepEqual(porMemoria, porZip);
  assert.deepEqual(Object.keys(porMemoria).sort(), ["errors", "files"]);
});

test("fuente memoria: la entrada debe ser una lista de { name, text } como texto", async () => {
  const fuente = crearFuenteMemoria();
  await assert.rejects(leerFuente(fuente, "no-es-una-lista"), TypeError);
  await assert.rejects(leerFuente(fuente, null), TypeError);
  await assert.rejects(
    leerFuente(fuente, [{ name: "a.xml" }]),
    TypeError,
  );
  await assert.rejects(
    leerFuente(fuente, [{ text: "<a>1</a>" }]),
    TypeError,
  );
  await assert.rejects(
    leerFuente(fuente, [{ name: "a.xml", text: 42 }]),
    TypeError,
  );
});

test("fuente memoria: mutar la salida no toca la lista de entrada", async () => {
  const lista = [{ name: "a.xml", text: "<a>uno</a>" }];
  const salida = await leerFuente(crearFuenteMemoria(), lista);
  salida.files[0].text = "<a>cambiado</a>";
  salida.files.push({ name: "b.xml", text: "<a>dos</a>" });
  assert.deepEqual(lista, [{ name: "a.xml", text: "<a>uno</a>" }]);
  const segunda = await leerFuente(crearFuenteMemoria(), lista);
  assert.deepEqual(segunda.files, [{ name: "a.xml", text: "<a>uno</a>" }]);
});

test("leerFuente: rechaza lo que no cumple la interfaz con FUENTE_INVALIDA", async () => {
  await assertFuenteError(leerFuente(null, []), "FUENTE_INVALIDA");
  await assertFuenteError(leerFuente(undefined, []), "FUENTE_INVALIDA");
  await assertFuenteError(leerFuente({}, []), "FUENTE_INVALIDA");
  await assertFuenteError(leerFuente("zip", []), "FUENTE_INVALIDA");
  await assertFuenteError(
    leerFuente({ tipo: "zip" }, []),
    "FUENTE_INVALIDA",
  );
  await assertFuenteError(
    leerFuente({ leer: async () => ({ files: [], errors: [] }) }, []),
    "FUENTE_INVALIDA",
  );
  await assertFuenteError(
    leerFuente(
      { tipo: "", leer: async () => ({ files: [], errors: [] }) },
      [],
    ),
    "FUENTE_INVALIDA",
  );
  await assertFuenteError(
    leerFuente({ tipo: "zip", leer: "no-es-una-función" }, []),
    "FUENTE_INVALIDA",
  );
});

test("leerFuente: el mensaje de FUENTE_INVALIDA dice qué le falta a la fuente", async () => {
  try {
    await leerFuente({ tipo: "zip" }, []);
    assert.fail("se esperaba FUENTE_INVALIDA");
  } catch (error) {
    assert.equal(error.code, "FUENTE_INVALIDA");
    assert.match(error.message, /leer/);
  }
  try {
    await leerFuente({ leer: async () => ({ files: [], errors: [] }) }, []);
    assert.fail("se esperaba FUENTE_INVALIDA");
  } catch (error) {
    assert.equal(error.code, "FUENTE_INVALIDA");
    assert.match(error.message, /tipo/);
  }
});

test("esFuentePagos: acepta ambas fuentes y rechaza lo demás", () => {
  assert.equal(esFuentePagos(crearFuenteZip()), true);
  assert.equal(esFuentePagos(crearFuenteMemoria()), true);
  assert.equal(esFuentePagos(null), false);
  assert.equal(esFuentePagos(undefined), false);
  assert.equal(esFuentePagos({}), false);
  assert.equal(esFuentePagos("zip"), false);
  assert.equal(esFuentePagos({ tipo: "zip" }), false);
  assert.equal(
    esFuentePagos({ leer: async () => ({ files: [], errors: [] }) }),
    false,
  );
  assert.equal(
    esFuentePagos({
      tipo: "",
      leer: async () => ({ files: [], errors: [] }),
    }),
    false,
  );
});

test("leerFuente: rechaza una salida que no es { files, errors } con SALIDA_INVALIDA", async () => {
  const mala = (salida) => ({ tipo: "rara", leer: async () => salida });
  await assertFuenteError(leerFuente(mala(null), []), "SALIDA_INVALIDA");
  await assertFuenteError(leerFuente(mala([]), []), "SALIDA_INVALIDA");
  await assertFuenteError(
    leerFuente(mala({ files: "no-es-una-lista", errors: [] }), []),
    "SALIDA_INVALIDA",
  );
  await assertFuenteError(
    leerFuente(mala({ files: [] }), []),
    "SALIDA_INVALIDA",
  );
  await assertFuenteError(
    leerFuente(mala({ files: [], errors: "no-es-una-lista" }), []),
    "SALIDA_INVALIDA",
  );
  await assertFuenteError(
    leerFuente(mala({ files: [{ name: "a.xml" }], errors: [] }), []),
    "SALIDA_INVALIDA",
  );
  await assertFuenteError(
    leerFuente(mala({ files: [{ text: "<a>1</a>" }], errors: [] }), []),
    "SALIDA_INVALIDA",
  );
  await assertFuenteError(
    leerFuente(
      mala({ files: [], errors: [{ name: "a.xml", code: "X" }] }),
      [],
    ),
    "SALIDA_INVALIDA",
  );
});

test("leerFuente: devuelve exactamente { files, errors }, sin claves de más", async () => {
  const salida = await leerFuente(
    {
      tipo: "rara",
      leer: async () => ({
        files: [{ name: "a.xml", text: "<a>1</a>" }],
        errors: [],
        extra: "esto no pasa",
      }),
    },
    [],
  );
  assert.deepEqual(Object.keys(salida).sort(), ["errors", "files"]);
  assert.deepEqual(salida.files, [{ name: "a.xml", text: "<a>1</a>" }]);
});

test("leerFuente: acepta una fuente con leer síncrono", async () => {
  const salida = await leerFuente(
    {
      tipo: "sincrona",
      leer: () => ({ files: [{ name: "a.xml", text: "<a>1</a>" }], errors: [] }),
    },
    [],
  );
  assert.deepEqual(salida.files, [{ name: "a.xml", text: "<a>1</a>" }]);
  assert.deepEqual(salida.errors, []);
});

test("fuente zip: la salida es la misma llamando a leer directo que por leerFuente", async () => {
  const zip = await buildZip({ "a.xml": "<a>uno</a>" });
  const fuente = crearFuenteZip();
  assert.deepEqual(await fuente.leer(zip), await leerFuente(fuente, zip));
});
