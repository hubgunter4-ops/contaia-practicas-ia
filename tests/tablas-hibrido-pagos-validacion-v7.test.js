// Fase 2, Paso 18 — V7: UUID de complemento no duplicado en la
// sesión.
//
// Regla del plan: el mismo UUID de complemento no puede aparecer
// dos veces en la misma sesión. Se conserva la primera copia
// (spec §7: "mismo uuidPago dos veces en el ZIP — se conserva el
// primero y se avisa") y cada copia posterior es un fallo con su
// UUID, su archivo y cuántas operaciones y documentos trae; la
// segunda copia queda excluida de los conteos y el bloque lo dice.
// La unicidad es por sesión: el mismo UUID en dos sesiones
// distintas no se marca (contraprueba del plan) — V7 juzga solo el
// modelo que recibe, la carga de una sesión, y nunca compara
// contra otra sesión. Un UUID es un valor de 128 bits escrito en
// hexadecimal: la comparación ignora mayúsculas y minúsculas (la
// caja es presentación, no identidad). Un complemento sin UUID no
// se puede juzgar: se cuenta aparte como sin datos para revisar,
// no como error. La V7 del plan es parte de la V6 del spec §9
// ("UUIDs presentes y únicos"); el formato UUID de uuidPago e
// IdDocumento que el spec también pide no se juzga en este paso.
//
// Los datos de prueba se construyen aquí mismo: modelos a mano y el
// ZIP del fixture del Paso 11 con su hoja de números esperados.
// Este test no escribe ninguna cifra del video como valor esperado
// en el código de producción: los conteos del fixture se leen de la
// hoja o del modelo construido desde el fixture.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  breadcrumbPagos,
  contenidoRejillaVentanaPagos,
  renderContenidoPestanaPagos,
  renderTablaRegistroPagos,
  renderValidacionV7Pagos,
} from "../src/tablas-hibrido/workspace.js";
import { validarV7 } from "../src/tablas-hibrido/pagos/core/validations.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

// El pipeline completo del motor sobre el ZIP del fixture.
async function modeloDelFixture() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  const modelo = buildPagosModel(parsePagosLote(files));
  return modelo;
}

// El caso del plan por el pipeline: el mismo XML dos veces en una
// sesión. Se toma un archivo del fixture que trae pagos y se añade
// una segunda copia con otro nombre y el mismo texto: el modelo
// trae el mismo UUID dos veces y V7 debe marcar la segunda.
async function modeloConDuplicado() {
  const { files } = await extractXmlEntries(ZIP_BYTES);
  const base = buildPagosModel(parsePagosLote(files));
  const conPagos = base.complementos.find((c) => c.operaciones.length > 0);
  const texto = files.find((f) => f.name === conPagos.archivo).text;
  const duplicados = [...files, { name: "pago-duplicado.xml", text: texto }];
  const modelo = buildPagosModel(parsePagosLote(duplicados));
  return { modelo, uuid: conPagos.uuid, archivoOriginal: conPagos.archivo };
}

function breadcrumbCompleto() {
  return breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" });
}
// F2 — La tabla ya no va incrustada en la pestaña: vive en la
// ventana flotante. El ayudante dibuja la pestaña y la rejilla de
// la ventana, como las ve el usuario con la ventana abierta.
function contenidoConVentana(args) {
  return renderContenidoPestanaPagos(args) + contenidoRejillaVentanaPagos(args);
}


// Un modelo mínimo a mano: complementos con sus pagos.
function modeloDe(complementos, operaciones) {
  return {
    complementos,
    operaciones,
    documentos: [],
    errores: [],
    noAplica: [],
  };
}

function complemento(id, { uuid = `uuid-complemento-${id}`, archivo = `pago-${id}.xml`, operaciones = [] } = {}) {
  return {
    id, archivo, uuid,
    fecha: "2026-01-15T10:00:00", rfcEmisor: "AAA010101AAA",
    rfcReceptor: "BBB010101BBB", total: 490,
    operaciones: operaciones.map((operacion) => operacion.id),
  };
}

function operacion(id, complementoId, { numOperacion = `OP-2026-${String(id).padStart(3, "0")}`, documentos = [] } = {}) {
  return {
    id, complementoId, fechaPago: "2026-01-05T09:00:00", formaPago: "03",
    moneda: "MXN", monto: 490, numOperacion, rfcEmisorCtaOrd: null,
    nomBancoOrdExt: null, ctaOrdenante: null, rfcEmisorCtaBen: null,
    ctaBeneficiario: null, documentos,
  };
}

// El caso del plan: el mismo XML dos veces en una sesión. La
// primera copia se conserva y la segunda es el fallo, con su UUID,
// su archivo y sus conteos.
test("V7: el mismo XML dos veces en una sesión marca la segunda copia (plan)", async () => {
  const { modelo, uuid, archivoOriginal } = await modeloConDuplicado();
  const resultado = validarV7(modelo);
  assert.equal(resultado.regla, "V7");
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.complementos, ESPERADO.complementos + 1);
  assert.equal(resultado.correctas, ESPERADO.complementos);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.noVerificables, 0);
  assert.equal(resultado.fallos.length, 1);
  assert.equal(resultado.fallos[0].uuid, uuid);
  assert.equal(resultado.fallos[0].archivo, "pago-duplicado.xml");
  assert.notEqual(resultado.fallos[0].archivo, archivoOriginal);
  assert.ok(resultado.fallos[0].operaciones >= 1);
  // La primera copia no está en los fallos: se conserva.
  const primera = modelo.complementos.find((c) => c.archivo === archivoOriginal);
  assert.equal(resultado.fallos[0].complementoId, modelo.complementos[modelo.complementos.length - 1].id);
  assert.notEqual(resultado.fallos[0].complementoId, primera.id);
});

// La contraprueba del plan: el mismo UUID en dos sesiones distintas
// no se marca. V7 juzga solo el modelo que recibe (la carga de una
// sesión), así que dos cargas separadas con el mismo UUID salen
// limpias las dos.
test("V7: el mismo UUID en dos sesiones distintas no se marca (contraprueba del plan)", () => {
  const pagoEnero = operacion(0, 0);
  const sesionEnero = modeloDe(
    [complemento(0, { uuid: "uuid-compartido", archivo: "pago-01.xml", operaciones: [pagoEnero] })],
    [pagoEnero],
  );
  const pagoFebrero = operacion(0, 0);
  const sesionFebrero = modeloDe(
    [complemento(0, { uuid: "uuid-compartido", archivo: "pago-01.xml", operaciones: [pagoFebrero] })],
    [pagoFebrero],
  );
  const enero = validarV7(sesionEnero);
  const febrero = validarV7(sesionFebrero);
  assert.equal(enero.conError, 0);
  assert.equal(enero.correctas, 1);
  assert.equal(febrero.conError, 0);
  assert.equal(febrero.correctas, 1);
});

test("V7: tres copias del mismo UUID son una correcta y dos errores", () => {
  const pagoA = operacion(0, 0);
  const pagoB = operacion(1, 1);
  const pagoC = operacion(2, 2);
  const resultado = validarV7(modeloDe(
    [
      complemento(0, { uuid: "uuid-triple", archivo: "pago-a.xml", operaciones: [pagoA] }),
      complemento(1, { uuid: "uuid-triple", archivo: "pago-b.xml", operaciones: [pagoB] }),
      complemento(2, { uuid: "uuid-triple", archivo: "pago-c.xml", operaciones: [pagoC] }),
    ],
    [pagoA, pagoB, pagoC],
  ));
  assert.equal(resultado.complementos, 3);
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 2);
  assert.deepEqual(resultado.fallos.map((f) => f.complementoId), [1, 2]);
  assert.deepEqual(resultado.fallos.map((f) => f.archivo), ["pago-b.xml", "pago-c.xml"]);
});

// La segunda copia no infla las correctas: los conteos de V7
// cuentan UUID distintos como correctos, y la copia duplicada
// queda excluida de los conteos como complemento válido.
test("V7: la segunda copia no se cuenta como complemento válido", () => {
  const pagoA = operacion(0, 0);
  const pagoB = operacion(1, 1);
  const resultado = validarV7(modeloDe(
    [
      complemento(0, { uuid: "uuid-doble", archivo: "pago-a.xml", operaciones: [pagoA] }),
      complemento(1, { uuid: "uuid-doble", archivo: "pago-b.xml", operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
  ));
  assert.equal(resultado.complementos, 2);
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos[0].complementoId, 1);
  assert.equal(resultado.fallos[0].uuid, "uuid-doble");
});

// El fallo trae los conteos de la copia duplicada: son los que el
// bloque dice que quedan excluidos de los conteos.
test("V7: el fallo trae las operaciones y los documentos de la copia duplicada", () => {
  const pagoA = operacion(0, 0, { documentos: [0] });
  const pagoB = operacion(1, 1, { documentos: [1, 2] });
  const resultado = validarV7(modeloDe(
    [
      complemento(0, { uuid: "uuid-con-docs", archivo: "pago-a.xml", operaciones: [pagoA] }),
      complemento(1, { uuid: "uuid-con-docs", archivo: "pago-b.xml", operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
  ));
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos[0].operaciones, 1);
  assert.equal(resultado.fallos[0].documentos, 2);
});

test("V7: complemento sin UUID no se puede juzgar", () => {
  const pago = operacion(0, 0);
  const resultado = validarV7(modeloDe(
    [complemento(0, { uuid: null, operaciones: [pago] })],
    [pago],
  ));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.complementos, 0);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.noVerificables, 1);
  assert.deepEqual(resultado.fallos, []);
});

test("V7: UUID vacío no se puede juzgar (no es error)", () => {
  const pago = operacion(0, 0);
  const resultado = validarV7(modeloDe(
    [complemento(0, { uuid: "", operaciones: [pago] })],
    [pago],
  ));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.noVerificables, 1);
  assert.equal(resultado.conError, 0);
});

// Un UUID es un valor en hexadecimal: la caja es presentación, no
// identidad. Dos copias del mismo UUID con distinta caja son el
// mismo UUID y se marcan.
test("V7: el mismo UUID con distinta caja es el mismo UUID", () => {
  const pagoA = operacion(0, 0);
  const pagoB = operacion(1, 1);
  const resultado = validarV7(modeloDe(
    [
      complemento(0, { uuid: "A1B2C3D4-1111-2222-3333-444455556666", operaciones: [pagoA] }),
      complemento(1, { uuid: "a1b2c3d4-1111-2222-3333-444455556666", operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
  ));
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.fallos[0].complementoId, 1);
});

test("V7: modelo sin complementos no aplica", () => {
  const resultado = validarV7(modeloDe([], []));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.complementos, 0);
  assert.equal(resultado.noVerificables, 0);
});

test("V7: no cambia el modelo", () => {
  const pagoA = operacion(0, 0);
  const pagoB = operacion(1, 1);
  const modelo = modeloDe(
    [
      complemento(0, { uuid: "uuid-doble", operaciones: [pagoA] }),
      complemento(1, { uuid: "uuid-doble", operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
  );
  const antes = JSON.stringify(modelo);
  validarV7(modelo);
  assert.equal(JSON.stringify(modelo), antes);
});

test("V7: exige el modelo", () => {
  assert.throws(() => validarV7(null), TypeError);
  assert.throws(() => validarV7({}), TypeError);
  assert.throws(() => validarV7({ complementos: [], operaciones: "no-es-lista" }), TypeError);
  assert.throws(() => validarV7({ complementos: "no-es-lista", operaciones: [] }), TypeError);
});

test("V7: el fixture sale limpio (15 juzgados, 0 errores)", async () => {
  const modelo = await modeloDelFixture();
  const resultado = validarV7(modelo);
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.complementos, ESPERADO.complementos);
  assert.equal(resultado.correctas, 15);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
});

test("V7: el bloque nombra el UUID duplicado y dice que queda excluido de los conteos", () => {
  const pagoA = operacion(0, 0, { numOperacion: "OP-2026-001" });
  const pagoB = operacion(1, 1, { numOperacion: "OP-2026-002" });
  const resultado = validarV7(modeloDe(
    [
      complemento(0, { uuid: "uuid-doble", archivo: "pago-a.xml", operaciones: [pagoA] }),
      complemento(1, { uuid: "uuid-doble", archivo: "pago-b.xml", operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
  ));
  const bloque = renderValidacionV7Pagos(resultado);
  assert.match(bloque, /data-th-pagos-validacion-v7/);
  assert.match(bloque, /uuid-doble/);
  assert.match(bloque, /pago-b\.xml/);
  assert.match(bloque, /excluida de los conteos/);
  assert.match(bloque, /is-error/);
  const limpio = renderValidacionV7Pagos({ aplica: true, complementos: 15, correctas: 15, conError: 0, noVerificables: 0, fallos: [] });
  assert.match(limpio, /15 de 15 complementos cuadran/);
  assert.doesNotMatch(limpio, /is-error/);
  const noAplica = renderValidacionV7Pagos({ aplica: false, complementos: 0, correctas: 0, conError: 0, noVerificables: 1, fallos: [] });
  assert.match(noAplica, /no aplica/);
  assert.match(renderValidacionV7Pagos(null), /no aplica/);
});

test("V7: Registro marca solo las filas de la copia duplicada", () => {
  const pagoA = operacion(0, 0, { numOperacion: "OP-2026-001" });
  const pagoB = operacion(1, 1, { numOperacion: "OP-2026-002" });
  const modelo = modeloDe(
    [
      complemento(0, { uuid: "uuid-doble", archivo: "pago-a.xml", operaciones: [pagoA] }),
      complemento(1, { uuid: "uuid-doble", archivo: "pago-b.xml", operaciones: [pagoB] }),
    ],
    [pagoA, pagoB],
  );
  const resultado = validarV7(modelo);
  const filas = [
    { id: 0, fechaPago: "2026-01-05T09:00:00", formaPago: "03", moneda: "MXN", monto: 490, numOperacion: "OP-2026-001", nomBancoOrdExt: null, ctaOrdenante: null, ctaBeneficiario: null, complementoId: 0, documentos: [] },
    { id: 1, fechaPago: "2026-01-05T09:00:00", formaPago: "03", moneda: "MXN", monto: 490, numOperacion: "OP-2026-002", nomBancoOrdExt: null, ctaOrdenante: null, ctaBeneficiario: null, complementoId: 1, documentos: [] },
  ];
  const html = renderTablaRegistroPagos(filas, { v7: resultado });
  assert.equal((html.match(/<tr class="is-error"/g) || []).length, 1);
  assert.match(html, /V7: UUID duplicado/);
  assert.match(html, /OP-2026-002/);
  // La primera copia no se marca: se conserva. Se comprueba por
  // fila (el HTML es una sola línea, así que un .* cruzaría filas).
  const filasHtml = html.split("<tr").slice(1);
  const filaPrimera = filasHtml.find((f) => f.includes("OP-2026-001"));
  const filaDuplicada = filasHtml.find((f) => f.includes("OP-2026-002"));
  assert.doesNotMatch(filaPrimera, /is-error/);
  assert.doesNotMatch(filaPrimera, /V7: UUID duplicado/);
  assert.match(filaDuplicada, /is-error/);
  assert.match(filaDuplicada, /V7: UUID duplicado/);
  // Sin el resultado de V7, ninguna fila se marca.
  const sinV7 = renderTablaRegistroPagos(filas);
  assert.doesNotMatch(sinV7, /is-error/);
  assert.doesNotMatch(sinV7, /V7:/);
});

test("V7: Registro muestra V1, V4, V5, V6 y V7 con el fixture, sin marcas", async () => {
  const modelo = await modeloDelFixture();
  const carga = { estado: "lista", modelo };
  const html = contenidoConVentana({
    pestana: "registro", breadcrumb: breadcrumbCompleto(), carga,
  });
  assert.match(html, /data-th-pagos-validacion-v1/);
  assert.match(html, /9 de 9 operaciones cuadran/);
  assert.match(html, /data-th-pagos-validacion-v4/);
  assert.match(html, /11 de 11 operaciones cuadran/);
  assert.match(html, /data-th-pagos-validacion-v5/);
  assert.match(html, /10 de 10 complementos cuadran/);
  assert.match(html, /data-th-pagos-validacion-v6/);
  assert.match(html, /11 de 11 operaciones cuadran/);
  assert.match(html, /data-th-pagos-validacion-v7/);
  assert.match(html, /15 de 15 complementos cuadran/);
  // G2 — Registro es la rejilla: 2 filas de encabezado (letras A–H
  // + títulos) y 11 de datos, no 1 + 11 como la tabla de solo lectura.
  assert.equal((html.match(/<tr/g) || []).length, 13);
  assert.equal((html.match(/<tr class="is-error"/g) || []).length, 0);
  assert.equal((html.match(/<tr class="is-aviso"/g) || []).length, 0);

  // Un complemento duplicado en memoria (misma UUID, otro archivo):
  // el bloque V7 nombra su UUID y solo sus filas quedan marcadas.
  const manipulado = await modeloDelFixture();
  const original = manipulado.complementos.find((c) => c.operaciones.length > 0);
  const copia = {
    ...original,
    id: manipulado.complementos.length,
    archivo: "pago-duplicado.xml",
    operaciones: original.operaciones.map((id, i) => {
      const operacionOriginal = manipulado.operaciones.find((o) => o.id === id);
      const clon = { ...operacionOriginal, id: manipulado.operaciones.length + i, complementoId: manipulado.complementos.length };
      manipulado.operaciones.push(clon);
      return clon.id;
    }),
  };
  manipulado.complementos.push(copia);
  const htmlManipulado = contenidoConVentana({
    pestana: "registro", breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", modelo: manipulado },
  });
  assert.match(htmlManipulado, /data-th-pagos-validacion-v7/);
  assert.match(htmlManipulado, /1 de 16 complementos no cuadran/);
  assert.match(htmlManipulado, new RegExp(original.uuid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(htmlManipulado, /pago-duplicado\.xml/);
  assert.match(htmlManipulado, /V7: UUID duplicado/);
  // Solo las filas de la copia duplicada quedan marcadas: la
  // primera copia no se marca.
  const marcadas = (htmlManipulado.match(/<tr class="is-error"/g) || []).length;
  assert.equal(marcadas, copia.operaciones.length);
});

test("V7: una operación con error de V1 y su complemento duplicado lleva ambas marcas", async () => {
  const modelo = await modeloDelFixture();
  // Se duplica en memoria el complemento de la primera operación
  // (misma UUID, otro archivo) y se descuadra un documento de esa
  // operación: V1 marca la fila junto al monto y V7 junto al número
  // de operación; la fila es is-error por ambas.
  const original = modelo.complementos.find((c) => c.operaciones.length > 0);
  const operacionAfectada = modelo.operaciones.find((o) => o.id === original.operaciones[0]);
  const copia = {
    ...original,
    id: modelo.complementos.length,
    archivo: "pago-duplicado.xml",
    operaciones: original.operaciones.map((id, i) => {
      const operacionOriginal = modelo.operaciones.find((o) => o.id === id);
      const clon = { ...operacionOriginal, id: modelo.operaciones.length + i, complementoId: modelo.complementos.length };
      modelo.operaciones.push(clon);
      return clon.id;
    }),
  };
  modelo.complementos.push(copia);
  const documento = modelo.documentos.find((d) => d.operacionId === operacionAfectada.id);
  documento.impPagado = Math.round((documento.impPagado + 1) * 100) / 100;
  const carga = { estado: "lista", modelo };
  const html = contenidoConVentana({
    pestana: "registro", breadcrumb: breadcrumbCompleto(), carga,
  });
  assert.match(html, /data-th-pagos-validacion-v1/);
  assert.match(html, /data-th-pagos-validacion-v7/);
  // La operación afectada lleva V1 junto al monto; las operaciones
  // clonadas comparten sus documentos con el original, así que
  // también descuadran en V1, y además llevan V7 junto al número
  // de operación. Todas esas filas son is-error y ambas marcas
  // aparecen.
  assert.match(html, /V1: documentos suman/);
  assert.match(html, /V7: UUID duplicado/);
  assert.equal(
    (html.match(/<tr class="is-error"/g) || []).length,
    1 + copia.operaciones.length,
  );
});
