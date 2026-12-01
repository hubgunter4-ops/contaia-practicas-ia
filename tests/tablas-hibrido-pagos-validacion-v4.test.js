// Fase 2, Paso 15 — V4: forma de pago dentro del catálogo SAT
// c_FormaPago.
//
// Regla del plan: toda FormaDePagoP debe existir en el catálogo
// c_FormaPago versionado en el módulo (core/formas-pago.js). El plan
// la numera V4; en el spec §9 es también la V4 ("Forma de pago
// válida"). Los tres tests que ordena el plan (03 válida, 99 válida
// pero marcada como aviso, y una clave inexistente) van aquí, junto
// a los bordes: sin forma de pago (sin datos para juzgar), el
// fixture (que debe salir limpio), el bloque y la marca en Registro.
// La regla señala la fila exacta: cada fallo y cada aviso trae el
// id interno de la operación, su número visible, la clave y su
// nombre; el panel muestra la operación infractora, no solo un
// conteo, y su fila en Registro queda marcada junto a la forma de
// pago.
//
// La clave se juzga tal como viene del XML, sin rellenar ni
// recortar: "3" no es "03" y no está en el catálogo.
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
  filasRegistroPagos,
  nombreFormaPago,
  renderContenidoPestanaPagos,
  renderTablaRegistroPagos,
  renderValidacionV4Pagos,
} from "../src/tablas-hibrido/workspace.js";
import { validarV4 } from "../src/tablas-hibrido/pagos/core/validations.js";
import {
  NOMBRES_FORMA_PAGO,
  nombreFormaPago as nombreFormaPagoDelModulo,
} from "../src/tablas-hibrido/pagos/core/formas-pago.js";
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

function breadcrumbCompleto() {
  return breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" });
}
// F2 — La tabla ya no va incrustada en la pestaña: vive en la
// ventana flotante. El ayudante dibuja la pestaña y la rejilla de
// la ventana, como las ve el usuario con la ventana abierta.
function contenidoConVentana(args) {
  return renderContenidoPestanaPagos(args) + contenidoRejillaVentanaPagos(args);
}


// Un modelo mínimo a mano: operaciones con sus documentos.
function modeloDe(operaciones, documentos = []) {
  return {
    complementos: [{
      id: 0, archivo: "prueba.xml", uuid: null, fecha: null,
      rfcEmisor: null, rfcReceptor: null, total: null,
      operaciones: operaciones.map((operacion) => operacion.id),
    }],
    operaciones,
    documentos,
    errores: [],
    noAplica: [],
  };
}

function operacion(id, { monto = 490, numOperacion = `OP-2026-${String(id).padStart(3, "0")}`, formaPago = "03", documentos = [] } = {}) {
  return {
    id, complementoId: 0, fechaPago: "2026-01-14T10:00:00", formaPago,
    moneda: "MXN", monto, numOperacion, rfcEmisorCtaOrd: null,
    nomBancoOrdExt: null, ctaOrdenante: null, rfcEmisorCtaBen: null,
    ctaBeneficiario: null, documentos,
  };
}

function documento(id, operacionId, { impPagado = 490 } = {}) {
  return {
    id, operacionId, idDocumento: `doc-${id}`, serie: "A", folio: String(1000 + id),
    monedaDR: "MXN", numParcialidad: 1, impSaldoAnt: impPagado, impPagado,
    impSaldoInsoluto: 0, estado: "liquidado",
  };
}

test("V4: 03 válida (clave con su nombre del catálogo)", () => {
  const modelo = modeloDe([operacion(0, { formaPago: "03" })]);
  const resultado = validarV4(modelo);
  assert.equal(resultado.regla, "V4");
  assert.equal(resultado.aplica, true, "con una operación juzgable la regla aplica");
  assert.equal(resultado.operaciones, 1);
  assert.equal(resultado.correctas, 1);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.conAviso, 0);
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
  assert.deepEqual(resultado.avisos, []);
});

test("V4: 99 válida pero marcada como aviso (por definir)", () => {
  const modelo = modeloDe([operacion(0, { formaPago: "99", numOperacion: "OP-2026-009" })]);
  const resultado = validarV4(modelo);
  assert.equal(resultado.conError, 0, "la 99 no es un error: existe en el catálogo");
  assert.equal(resultado.conAviso, 1);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.operaciones, 1);
  assert.deepEqual(resultado.avisos[0], {
    operacionId: 0,
    complementoId: 0,
    numOperacion: "OP-2026-009",
    formaPago: "99",
    nombre: "Por definir",
    motivo: "por-definir",
  });
  assert.deepEqual(resultado.fallos, []);
});

test("V4: una clave inexistente es un error (y '3' no es '03')", () => {
  const modelo = modeloDe([operacion(0, { formaPago: "77", numOperacion: "OP-2026-009" })]);
  const resultado = validarV4(modelo);
  assert.equal(resultado.conError, 1);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conAviso, 0);
  assert.equal(resultado.fallos.length, 1);
  assert.deepEqual(resultado.fallos[0], {
    operacionId: 0,
    complementoId: 0,
    numOperacion: "OP-2026-009",
    formaPago: "77",
    nombre: null,
    motivo: "clave-inexistente",
  });
  const unDigito = modeloDe([operacion(0, { formaPago: "3" })]);
  assert.equal(validarV4(unDigito).conError, 1, "la clave se juzga tal como viene del XML, sin rellenar");
  assert.equal(validarV4(unDigito).fallos[0].formaPago, "3");
});

test("V4: una operación sin forma de pago no es un error, es sin datos para juzgar", () => {
  const sola = modeloDe([operacion(0, { formaPago: null })]);
  const resultadoSola = validarV4(sola);
  assert.equal(resultadoSola.aplica, false, "sin operaciones juzgables la regla no aplica");
  assert.equal(resultadoSola.operaciones, 0);
  assert.equal(resultadoSola.conError, 0);
  assert.equal(resultadoSola.conAviso, 0);
  assert.equal(resultadoSola.noVerificables, 1);
  const vacia = modeloDe([operacion(0, { formaPago: "" })]);
  assert.equal(validarV4(vacia).noVerificables, 1, "la clave vacía tampoco se puede juzgar");
  const mixta = modeloDe([
    operacion(0, { formaPago: "03" }),
    operacion(1, { formaPago: null, numOperacion: "OP-2026-010A" }),
  ]);
  const resultadoMixta = validarV4(mixta);
  assert.equal(resultadoMixta.aplica, true);
  assert.equal(resultadoMixta.correctas, 1);
  assert.equal(resultadoMixta.noVerificables, 1, "la operación sin forma de pago se cuenta aparte");
  assert.equal(resultadoMixta.conError, 0);
  assert.equal(resultadoMixta.conAviso, 0);
});

test("V4: un modelo sin operaciones no aplica", () => {
  const resultado = validarV4(modeloDe([]));
  assert.equal(resultado.aplica, false);
  assert.equal(resultado.operaciones, 0);
  assert.equal(resultado.correctas, 0);
  assert.equal(resultado.conError, 0);
  assert.equal(resultado.conAviso, 0);
  assert.deepEqual(resultado.fallos, []);
  assert.deepEqual(resultado.avisos, []);
});

test("V4: validarV4 no cambia el modelo", () => {
  const modelo = modeloDe([
    operacion(0, { formaPago: "03" }),
    operacion(1, { formaPago: "99" }),
    operacion(2, { formaPago: "77" }),
  ]);
  const antes = JSON.stringify(modelo);
  validarV4(modelo);
  assert.equal(JSON.stringify(modelo), antes, "la validación solo lee el modelo, nunca lo muta");
});

test("V4: validarV4 exige el modelo", () => {
  assert.throws(() => validarV4(null), TypeError);
  assert.throws(() => validarV4({}), TypeError);
  assert.throws(() => validarV4({ operaciones: "no-es-lista" }), TypeError);
});

test("V4: el fixture sale limpio (11 juzgadas, 0 errores, 0 avisos)", async () => {
  const modelo = await modeloDelFixture();
  const resultado = validarV4(modelo);
  assert.equal(resultado.aplica, true);
  assert.equal(resultado.operaciones, ESPERADO.operaciones, "las 11 operaciones del fixture tienen forma de pago");
  assert.equal(resultado.correctas, ESPERADO.operaciones);
  assert.equal(resultado.conError, 0, "ninguna operación del fixture trae una clave inventada");
  assert.equal(resultado.conAviso, 0, "ninguna operación del fixture es por definir");
  assert.equal(resultado.noVerificables, 0);
  assert.deepEqual(resultado.fallos, []);
  assert.deepEqual(resultado.avisos, []);
});

test("V4: el bloque nombra la operación con clave fuera del catálogo, no solo un conteo", () => {
  const resultado = {
    regla: "V4", aplica: true, operaciones: 2, correctas: 1, conError: 1,
    conAviso: 0, noVerificables: 0,
    fallos: [{
      operacionId: 8, complementoId: 8, numOperacion: "OP-2026-009",
      formaPago: "77", nombre: null, motivo: "clave-inexistente",
    }],
    avisos: [],
  };
  const html = renderValidacionV4Pagos(resultado);
  assert.ok(html.includes("data-th-pagos-validacion-v4"), "el bloque lleva su marca");
  assert.ok(html.includes("OP-2026-009"), "el bloque nombra la operación infractora");
  assert.ok(html.includes("77"), "el bloque muestra la clave fuera del catálogo");
  assert.ok(html.includes("fuera del catálogo"), "el bloque dice el motivo");
  assert.ok(html.includes("1 de 2"), "el bloque muestra el conteo de afectadas");
  const limpio = renderValidacionV4Pagos({
    regla: "V4", aplica: true, operaciones: 11, correctas: 11, conError: 0,
    conAviso: 0, noVerificables: 0, fallos: [], avisos: [],
  });
  assert.ok(limpio.includes("11 de 11"), "sin error el bloque dice cuántas cuadran");
  assert.ok(!limpio.includes("is-error"), "sin error el bloque no se marca como error");
  const soloAviso = renderValidacionV4Pagos({
    regla: "V4", aplica: true, operaciones: 2, correctas: 1, conError: 0,
    conAviso: 1, noVerificables: 0, fallos: [],
    avisos: [{
      operacionId: 8, complementoId: 8, numOperacion: "OP-2026-009",
      formaPago: "99", nombre: "Por definir", motivo: "por-definir",
    }],
  });
  assert.ok(soloAviso.includes("1 aviso"), "con solo avisos el bloque los cuenta");
  assert.ok(soloAviso.includes("OP-2026-009"), "el bloque nombra la operación por definir");
  assert.ok(!soloAviso.includes("is-error"), "con solo avisos el bloque no se marca como error");
  const noAplica = renderValidacionV4Pagos({
    regla: "V4", aplica: false, operaciones: 0, correctas: 0, conError: 0,
    conAviso: 0, noVerificables: 1, fallos: [], avisos: [],
  });
  assert.ok(noAplica.includes("no aplica"), "sin operaciones juzgables la regla dice que no aplica");
});

test("V4: Registro marca la fila con clave fuera del catálogo", () => {
  const modelo = modeloDe(
    [
      operacion(0, { formaPago: "03", numOperacion: "OP-2026-008", documentos: [0] }),
      operacion(1, { formaPago: "77", numOperacion: "OP-2026-009", documentos: [1] }),
    ],
    [documento(0, 0, { impPagado: 490 }), documento(1, 1, { impPagado: 490 })],
  );
  const filas = filasRegistroPagos(modelo);
  const v4 = validarV4(modelo);
  const html = renderTablaRegistroPagos(filas, { v4 });
  assert.equal((html.match(/class="is-error"/g) || []).length, 1, "solo la fila infractora se marca");
  assert.ok(html.includes("V4: clave 77 fuera del catálogo"), "la fila muestra la clave infractora");
  assert.ok(html.includes("OP-2026-009"), "la fila marcada es la de la operación infractora");
  const sinV4 = renderTablaRegistroPagos(filas);
  assert.ok(!sinV4.includes("is-error"), "sin el resultado de V4 no se marca ninguna fila");
  assert.ok(!sinV4.includes("is-aviso"), "sin el resultado de V4 tampoco hay avisos");
  assert.equal((sinV4.match(/<tr/g) || []).length, 3, "el encabezado más las dos filas");
});

test("V4: Registro marca la fila por definir como aviso, no como error", () => {
  const modelo = modeloDe(
    [
      operacion(0, { formaPago: "03", numOperacion: "OP-2026-008", documentos: [0] }),
      operacion(1, { formaPago: "99", numOperacion: "OP-2026-009", documentos: [1] }),
    ],
    [documento(0, 0, { impPagado: 490 }), documento(1, 1, { impPagado: 490 })],
  );
  const filas = filasRegistroPagos(modelo);
  const v4 = validarV4(modelo);
  const html = renderTablaRegistroPagos(filas, { v4 });
  assert.equal((html.match(/class="is-aviso"/g) || []).length, 1, "solo la fila por definir se marca como aviso");
  assert.equal((html.match(/class="is-error"/g) || []).length, 0, "el aviso no se marca como error");
  assert.ok(html.includes("V4: por definir, se revisa"), "la fila muestra el aviso");
  assert.ok(html.includes("99 — Por definir"), "la fila sigue mostrando el nombre junto a la clave");
});

test("V4: Registro muestra el nombre junto a la clave solo cuando la clave existe", () => {
  const modelo = modeloDe([
    operacion(0, { formaPago: "03", numOperacion: "OP-2026-008", documentos: [0] }),
    operacion(1, { formaPago: "77", numOperacion: "OP-2026-009", documentos: [1] }),
    operacion(2, { formaPago: "99", numOperacion: "OP-2026-010", documentos: [2] }),
  ], [
    documento(0, 0, { impPagado: 490 }),
    documento(1, 1, { impPagado: 490 }),
    documento(2, 2, { impPagado: 490 }),
  ]);
  const filas = filasRegistroPagos(modelo);
  const html = renderTablaRegistroPagos(filas, { v4: validarV4(modelo) });
  assert.ok(html.includes("03 — Transferencia electrónica de fondos"), "la clave válida muestra su nombre");
  assert.ok(html.includes("99 — Por definir"), "la clave por definir muestra su nombre");
  assert.ok(html.includes(">77 <small"), "la clave inexistente se muestra sola, sin nombre inventado");
  assert.ok(!html.includes("77 —"), "la clave inexistente no lleva nombre junto a ella");
});

test("V4: el contenido de Registro muestra los bloques V1 y V4 junto a su tabla", async () => {
  const modelo = await modeloDelFixture();
  const contenido = contenidoConVentana({
    pestana: "registro",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 15, total: 15, modelo, errores: [], error: "" },
  });
  assert.ok(contenido.includes("data-th-pagos-validacion-v1"), "Registro muestra el bloque de V1");
  assert.ok(contenido.includes("data-th-pagos-validacion-v4"), "Registro muestra el bloque de V4");
  assert.ok(contenido.includes("9 de 9"), "con el fixture, V1 dice que las 9 cuadran");
  assert.ok(contenido.includes("11 de 11"), "con el fixture, V4 dice que las 11 cuadran");
  assert.ok(!contenido.includes("is-error"), "con el fixture, ninguna fila de Registro se marca");
  assert.ok(!contenido.includes("is-aviso"), "con el fixture, ninguna fila de Registro se marca como aviso");
  assert.ok(contenido.includes("data-th-pagos-registro"), "la tabla de Registro sigue ahí");
});

test("V4: con una operación manipulada, Registro muestra la infractora y la marca", () => {
  const modelo = modeloDe(
    [
      operacion(0, { formaPago: "03", numOperacion: "OP-2026-008", documentos: [0] }),
      operacion(1, { formaPago: "77", numOperacion: "OP-2026-009", documentos: [1] }),
    ],
    [documento(0, 0, { impPagado: 490 }), documento(1, 1, { impPagado: 490 })],
  );
  const contenido = contenidoConVentana({
    pestana: "registro",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" },
  });
  assert.ok(contenido.includes("OP-2026-009"), "el bloque nombra la operación infractora");
  assert.ok(contenido.includes("fuera del catálogo"), "el bloque muestra el motivo");
  assert.equal((contenido.match(/is-error/g) || []).length, 2, "el bloque y la fila infractora se marcan");
});

test("V4: una operación con error de V1 y aviso de V4 lleva ambas marcas", () => {
  const modelo = modeloDe(
    [
      operacion(0, { monto: 490, numOperacion: "OP-2026-008", formaPago: "03", documentos: [0] }),
      operacion(1, { monto: 490, numOperacion: "OP-2026-009", formaPago: "99", documentos: [1] }),
    ],
    [documento(0, 0, { impPagado: 490 }), documento(1, 1, { impPagado: 490.02 })],
  );
  const contenido = contenidoConVentana({
    pestana: "registro",
    breadcrumb: breadcrumbCompleto(),
    carga: { estado: "lista", procesados: 1, total: 1, modelo, errores: [], error: "" },
  });
  assert.ok(contenido.includes("V1: documentos suman $490.02; diferencia $0.02"), "la fila lleva la marca de V1 junto al monto");
  assert.ok(contenido.includes("V4: por definir, se revisa"), "la fila lleva la marca de V4 junto a la forma de pago");
  assert.equal((contenido.match(/class="is-error"/g) || []).length, 1, "la fila es de error (el error manda sobre el aviso)");
  assert.ok(!contenido.includes('class="is-aviso"'), "la fila con error no se marca además como aviso");
});

test("V4: el catálogo vive en un solo sitio (core/formas-pago.js)", () => {
  assert.ok(Object.isFrozen(NOMBRES_FORMA_PAGO), "el mapa del catálogo está congelado");
  assert.equal(Object.keys(NOMBRES_FORMA_PAGO).length, 22, "el catálogo trae sus 22 claves");
  assert.equal(NOMBRES_FORMA_PAGO["03"], "Transferencia electrónica de fondos");
  assert.equal(NOMBRES_FORMA_PAGO["99"], "Por definir");
  assert.equal(nombreFormaPagoDelModulo, nombreFormaPago, "workspace.js reexporta la misma función del módulo, sin copiarla");
  assert.equal(nombreFormaPagoDelModulo("01"), "Efectivo");
  assert.equal(nombreFormaPagoDelModulo("77"), null, "una clave fuera del catálogo no tiene nombre inventado");
  assert.equal(nombreFormaPagoDelModulo(null), null);
});
