// Reparación chat flotante de Nora (AV 146) — creación desde el flotante.
//
// El fallo a reproducir: desde el Creador, el chat flotante pedía
// «Crea un catálogo de cuentas» y Nora respondía con una explicación
// educativa de la balanza, sin propuesta. Causa raíz, dos roturas
// (ver ~/workspace/contaia-nora-flotante/DIAGNOSTICO.md):
// (A) el dispatch de creación solo existía en el panel inline de la
// isla (`propose()` en workspace.js); el flotante iba directo a
// `requestTutorReply`; (B) desde «hibrido» el flotante no recibía
// contexto de sesión (`buildPagosContextForNora` solo aceptaba
// «pagos»).
//
// La corrección vive en el módulo puro
// src/app/nora-flotante-creacion.js (main.js no es importable en
// Node): el predicado de superficie y la atención de la creación,
// con sus colaboradores inyectados. main.js solo cablea: el
// intercept en `sendTutorMessage` (antes de `requestTutorReply`),
// el contexto con «hibrido», el botón «Ir al Creador de Pagos» en
// los mensajes y su acción (pone `section="hibrido"`).
//
// Q5 del diagnóstico, confirmada aquí: la ventana flotante F1/F2 de
// la isla NO estaba rota — `renderRejillaFlotante` embebe el mismo
// panel inline (`noraHtml` de `renderNoraPanel`), cuyo formulario
// pasa por `propose()` y ya disparaba la creación.
//
// Los datos de prueba se construyen aquí mismo, sin fixtures
// externos salvo el ZIP del fixture del Paso 11, y los números
// esperados se leen de su hoja tests/fixtures/pagos-demo.esperado.json.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MENSAJE_CREACION_FALLIDA,
  MENSAJE_CREACION_SIN_SESION,
  atenderCreacionFlotanteNora,
  esSuperficiePagosNora,
  mensajeCreacionLista,
} from "../src/app/nora-flotante-creacion.js";
import { detectarCreacionNora } from "../src/tablas-hibrido/pagos/nora-creacion.js";
import {
  aplicarPropuestaRejilla,
  crearSesionPagos,
  deshacerPropuestaRejilla,
  ejecutarCreacionNora,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const RFC_A = "AAA010101AAA";
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/tablas-hibrido/workspace.js", import.meta.url), "utf8");
const rejillaFlotante = readFileSync(new URL("../src/tablas-hibrido/pagos/views/rejilla-flotante.js", import.meta.url), "utf8");

async function modeloFixture() {
  const extraidos = await extractXmlEntries(ZIP_BYTES);
  const lote = parsePagosLote(extraidos.files);
  return buildPagosModel(lote);
}

// Sesión activa del fixture, como la sesión «Prueba Paso 8» en vivo.
function sesionFixture() {
  tablasHibridoState.clientId = RFC_A;
  const sesion = crearSesionPagos("Cobranza enero");
  assert.equal(sesion.ok, true, "la sesión del fixture se crea");
}

function publicaciones() {
  const lista = [];
  return {
    lista,
    publicar: (role, text, extra = {}) => { lista.push({ role, text, extra }); },
  };
}

// --- Predicado de superficie ---------------------------------------------

test("flotante-creacion: el predicado acepta Pagos y Creador, y nada más", () => {
  assert.equal(esSuperficiePagosNora({ section: "hibrido" }), true, "el Creador es superficie de Pagos");
  assert.equal(esSuperficiePagosNora({ section: "pagos" }), true, "la sección vieja sigue siendo Pagos");
  assert.equal(esSuperficiePagosNora({ section: "advisor", openMode: true, returnSection: "hibrido" }), true, "el flotante abierto desde el Creador es Pagos");
  assert.equal(esSuperficiePagosNora({ section: "advisor", openMode: true, returnSection: "pagos" }), true, "el flotante abierto desde Pagos es Pagos");
  assert.equal(esSuperficiePagosNora({ desdeIsla: true }), true, "la vía de la isla sigue siendo Pagos");
  assert.equal(esSuperficiePagosNora({ section: "advisor" }), false, "el Asistente a secas no es Pagos");
  assert.equal(esSuperficiePagosNora({ section: "cfdi" }), false, "el Analizador no es Pagos");
  assert.equal(esSuperficiePagosNora({ section: "advisor", returnSection: "hibrido" }), false, "returnSection solo cuenta con el panel abierto");
  assert.equal(esSuperficiePagosNora({}), false, "sin superficie no hay contexto");
});

// --- Detección del prompt exacto en vivo ----------------------------------

test("flotante-creacion: «Crea un catálogo de cuentas» es una creación de catálogo", () => {
  assert.equal(detectarCreacionNora("Crea un catálogo de cuentas"), "catalogo");
});

// --- Atención de la creación (módulo puro, colaboradores reales) ----------

test("flotante-creacion: pedir el catálogo desde el Creador deja la propuesta y Aplicar la guarda en Creados", async () => {
  resetTablasHibridoWorkspace();
  try {
    const modelo = await modeloFixture();
    sesionFixture();
    tablasHibridoState.pagosCarga = { estado: "lista", modelo };
    const { lista, publicar } = publicaciones();
    const atendida = await atenderCreacionFlotanteNora({
      pregunta: "Crea un catálogo de cuentas",
      enSuperficiePagos: esSuperficiePagosNora({ section: "hibrido", openMode: true, returnSection: "hibrido" }),
      haySesionActiva: Boolean(tablasHibridoState.pagosSesion),
      detectar: detectarCreacionNora,
      ejecutar: (creadorId) => ejecutarCreacionNora(creadorId),
      publicar,
    });
    assert.equal(atendida, true, "el flotante atiende la creación sin pasar por el tutor");
    assert.equal(lista.length, 2, "usuario + respuesta de Nora, sin explicación de balanza");
    assert.equal(lista[0].role, "user");
    assert.equal(lista[0].text, "Crea un catálogo de cuentas");
    assert.equal(lista[1].role, "assistant");
    assert.equal(lista[1].extra.accionCreador, true, "el mensaje ofrece ir al Creador");
    assert.ok(lista[1].text.includes("Catálogo de cuentas"), "el mensaje nombra la propuesta");
    assert.ok(lista[1].text.includes("Creador de Pagos"), "el mensaje dice dónde quedó");
    const propuesta = tablasHibridoState.propuestaRejilla;
    assert.ok(propuesta, "queda propuesta pendiente");
    assert.equal(propuesta.tipo, "artefacto");
    assert.equal(propuesta.artefacto.creadorId, "catalogo");
    assert.equal(propuesta.artefacto.filas.length, 5, "las 5 cuentas por defecto de Pólizas");
    // La propuesta se aplica y se deshace en el Creador, como la del panel inline.
    assert.equal(aplicarPropuestaRejilla().ok, true, "Aplicar guarda el artefacto");
    assert.equal(tablasHibridoState.artefactosCreados.length, 1);
    assert.equal(tablasHibridoState.artefactosCreados[0].creadorId, "catalogo");
    assert.equal(deshacerPropuestaRejilla().ok, true, "Deshacer esta propuesta retira el artefacto");
    assert.equal(tablasHibridoState.artefactosCreados.length, 0);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("flotante-creacion: sin sesión no se crea nada y no se cae en la explicación de balanza", async () => {
  resetTablasHibridoWorkspace();
  try {
    const { lista, publicar } = publicaciones();
    const atendida = await atenderCreacionFlotanteNora({
      pregunta: "Crea un catálogo de cuentas",
      enSuperficiePagos: esSuperficiePagosNora({ section: "hibrido", openMode: true, returnSection: "hibrido" }),
      haySesionActiva: false,
      detectar: detectarCreacionNora,
      ejecutar: () => { throw new Error("sin sesión no debe ejecutarse ningún creador"); },
      publicar,
    });
    assert.equal(atendida, true, "la petición queda atendida aunque no se cree nada");
    assert.equal(lista.length, 2);
    assert.equal(lista[1].role, "assistant");
    assert.equal(lista[1].text, MENSAJE_CREACION_SIN_SESION);
    assert.equal(lista[1].extra.accionCreador, true, "también ofrece ir al Creador a abrir sesión");
    assert.equal(tablasHibridoState.propuestaRejilla, null, "sin sesión no queda propuesta");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("flotante-creacion: sin carga, el catálogo se crea y mayor/dinámica dicen que no se pudo", async () => {
  resetTablasHibridoWorkspace();
  try {
    sesionFixture();
    const { lista, publicar } = publicaciones();
    const atendidaCatalogo = await atenderCreacionFlotanteNora({
      pregunta: "Crea un catálogo de cuentas",
      enSuperficiePagos: esSuperficiePagosNora({ section: "hibrido" }),
      haySesionActiva: true,
      detectar: detectarCreacionNora,
      ejecutar: (creadorId) => ejecutarCreacionNora(creadorId),
      publicar,
    });
    assert.equal(atendidaCatalogo, true);
    assert.equal(lista[1].extra.accionCreador, true, "el catálogo no necesita carga");
    assert.equal(tablasHibridoState.propuestaRejilla?.artefacto?.creadorId, "catalogo");
  } finally {
    resetTablasHibridoWorkspace();
  }
  resetTablasHibridoWorkspace();
  try {
    sesionFixture();
    for (const pregunta of ["hazme los esquemas de mayor", "¿me generas una tabla dinámica por forma de pago?"]) {
      const { lista, publicar } = publicaciones();
      const atendida = await atenderCreacionFlotanteNora({
        pregunta,
        enSuperficiePagos: esSuperficiePagosNora({ section: "hibrido" }),
        haySesionActiva: true,
        detectar: detectarCreacionNora,
        ejecutar: (creadorId) => ejecutarCreacionNora(creadorId),
        publicar,
      });
      assert.equal(atendida, true, `«${pregunta}» queda atendida sin carga`);
      assert.equal(lista[1].text, MENSAJE_CREACION_FALLIDA);
      assert.equal(lista[1].extra.accionCreador, undefined, "sin propuesta no se ofrece ir al Creador");
      assert.equal(tablasHibridoState.propuestaRejilla, null, "sin artefacto no queda propuesta pendiente");
    }
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("flotante-creacion: una pregunta normal no se intercepta y sigue al tutor", async () => {
  resetTablasHibridoWorkspace();
  try {
    sesionFixture();
    const { lista, publicar } = publicaciones();
    let ejecuciones = 0;
    const atendida = await atenderCreacionFlotanteNora({
      pregunta: "¿qué es el ISR?",
      enSuperficiePagos: esSuperficiePagosNora({ section: "hibrido" }),
      haySesionActiva: true,
      detectar: detectarCreacionNora,
      ejecutar: () => { ejecuciones += 1; return null; },
      publicar,
    });
    assert.equal(atendida, false, "sin intención de creación no hay intercept");
    assert.equal(lista.length, 0, "nada se publica: la pregunta sigue su ruta normal");
    assert.equal(ejecuciones, 0, "ningún creador se ejecuta");
    assert.equal(tablasHibridoState.propuestaRejilla, null);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("flotante-creacion: fuera de superficie Pagos la creación no se intercepta", async () => {
  resetTablasHibridoWorkspace();
  try {
    sesionFixture();
    for (const superficie of [
      esSuperficiePagosNora({ section: "cfdi" }),
      esSuperficiePagosNora({ section: "advisor", openMode: true, returnSection: "advisor" }),
      esSuperficiePagosNora({ section: "course" }),
    ]) {
      const { lista, publicar } = publicaciones();
      const atendida = await atenderCreacionFlotanteNora({
        pregunta: "Crea un catálogo de cuentas",
        enSuperficiePagos: superficie,
        haySesionActiva: true,
        detectar: detectarCreacionNora,
        ejecutar: () => { throw new Error("fuera de Pagos no debe ejecutarse ningún creador"); },
        publicar,
      });
      assert.equal(atendida, false, "fuera de Pagos la propuesta no tiene isla donde mostrarse");
      assert.equal(lista.length, 0);
    }
    assert.equal(tablasHibridoState.propuestaRejilla, null);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("flotante-creacion: sin colaboradores no se rompe el chat, se sigue la ruta normal", async () => {
  const { lista, publicar } = publicaciones();
  assert.equal(await atenderCreacionFlotanteNora({
    pregunta: "Crea un catálogo de cuentas",
    enSuperficiePagos: true,
    haySesionActiva: true,
    publicar,
  }), false, "sin detectar/ejecutar, fallo cerrado a la ruta normal");
  assert.equal(lista.length, 0);
  assert.equal(mensajeCreacionLista("Catálogo de cuentas"), "Te dejé la propuesta «Catálogo de cuentas» lista en el Creador de Pagos, con su vista previa: ábrelo para revisarla y aplicar o descartar.");
});

// --- Cableado en main.js (texto: main.js no es importable en Node) --------

test("flotante-creacion: main.js cablea el intercept antes del tutor y el contexto con «hibrido»", () => {
  assert.match(main, /import \{ atenderCreacionFlotanteNora, esSuperficiePagosNora \} from "\.\/app\/nora-flotante-creacion\.js"/);
  assert.match(main, /import \{ detectarCreacionNora \} from "\.\/tablas-hibrido\/pagos\/nora-creacion\.js"/);
  assert.match(main, /import \{ ejecutarCreacionNora, tablasHibridoState, resetTablasHibridoWorkspace \} from "\.\/tablas-hibrido\/workspace\.js"/);
  const contexto = main.slice(main.indexOf("function buildPagosContextForNora"), main.indexOf("async function sendTutorMessage"));
  assert.match(contexto, /esSuperficiePagosNora\(\{ section, openMode, returnSection, desdeIsla \}\)/, "el contexto usa el predicado extraído");
  assert.doesNotMatch(contexto, /section === "pagos" \|\| \(openMode && returnSection === "pagos"\)/, "el predicado viejo sin «hibrido» ya no está");
  const envio = main.slice(main.indexOf("async function sendTutorMessage"));
  const intercept = envio.indexOf("await atenderCreacionFlotanteNora({");
  assert.ok(intercept > 0, "sendTutorMessage llama a la atención de creación");
  const request = envio.indexOf("requestTutorReply({", intercept);
  assert.ok(request > intercept, "el intercept va ANTES de requestTutorReply: la creación no pasa por el tutor");
  assert.match(envio, /haySesionActiva: Boolean\(tablasHibridoState\.pagosSesion\)/);
});

test("flotante-creacion: el mensaje con propuesta lleva el botón Ir al Creador y su acción abre el Creador", () => {
  assert.match(main, /message\.accionCreador \? `<button type="button" class="open-creador-boton" data-action="nora-ir-creador">Ir al Creador de Pagos<\/button>` : ""/);
  const accion = main.indexOf('action.dataset.action === "nora-ir-creador"');
  assert.ok(accion > 0, "el despachador atiende nora-ir-creador");
  const bloque = main.slice(accion, accion + 600);
  assert.match(bloque, /state\.assistantPanel\.open = false/);
  assert.match(bloque, /state\.section = "hibrido"/);
});

// --- Q5: la ventana flotante F1/F2 embebe el panel inline -------------------

test("flotante-creacion: la ventana flotante de la rejilla embebe el panel inline de Nora (no estaba rota)", () => {
  assert.match(rejillaFlotante, /noraHtml/, "la ventana recibe el HTML de Nora");
  assert.match(rejillaFlotante, /<aside class="th-rejilla-flotante-nora"[^>]*>\$\{noraHtml\}<\/aside>/, "el lateral de la ventana ES el panel inline");
  assert.match(workspace, /noraHtml: ventanaRejillaAbierta \? noraHtml : ""/, "la isla pasa su panel a la ventana flotante");
  assert.match(workspace, /const noraHtml = renderNoraPanel\(derived\)/, "ese HTML lo construye renderNoraPanel, el del formulario que pasa por propose()");
});
