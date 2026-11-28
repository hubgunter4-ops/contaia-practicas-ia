// Fase 2, Paso 5 — Selector de sesión o clasificación, con creación.
//
// Junto al selector de RFC, el selector de sesión: lista las sesiones
// y clasificaciones de ese RFC, permite crear una nueva pidiendo solo
// un nombre (por ejemplo "Cobranza enero") y marca siempre cuál es la
// activa. Crear una sesión nueva la deja vacía y activa, sin heredar
// datos, borrador ni configuración de otra, salvo la configuración del
// RFC resuelta por capas (Sección 0). No se permite renombrar ni
// borrar sesiones en esta fase. Las sesiones viven solo en cliente,
// en memoria (la persistencia en Supabase es la Fase 3).
//
// La forma de la sesión que define este paso es
// { id, nombre, tipo, rfc }: id local único dentro del RFC, nombre
// dado por el usuario (único por usuario y RFC), tipo "sesion" o
// "clasificacion" y rfc del RFC al que pertenece.
//
// Los datos de prueba se construyen aquí mismo, sin fixtures
// externos salvo el ZIP del fixture del Paso 11, y los números
// esperados se leen de su hoja tests/fixtures/pagos-demo.esperado.json:
// este test no escribe ninguna cifra del video como valor esperado.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bindTablasHibridoWorkspace,
  cambiarRfcPagos,
  cambiarSesionPagos,
  cargarZipPagos,
  crearSesionPagos,
  listarSesionesPagos,
  nombreSesionPagos,
  normalizarNombreSesion,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

const RFC_A = "AAA010101AAA";
const RFC_B = "BBB010101BBB";

function conRfc(rfc = RFC_A) {
  resetTablasHibridoWorkspace();
  tablasHibridoState.clientId = rfc;
}

function selectorSesion(html) {
  const inicio = html.indexOf("<select data-th-pagos-sesion");
  const fin = html.indexOf("</select>", inicio);
  return html.slice(inicio, fin);
}

test("sesion: crear sin RFC no crea nada y explica por qué", () => {
  resetTablasHibridoWorkspace();
  try {
    const resultado = crearSesionPagos("Cobranza enero");
    assert.equal(resultado.ok, false);
    assert.match(resultado.error, /RFC/);
    assert.equal(tablasHibridoState.pagosSesion, null);
    assert.deepEqual(listarSesionesPagos(), []);
    assert.equal(tablasHibridoState.pagosSesionError, resultado.error);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: crear con RFC deja la sesión vacía y activa con su forma completa", () => {
  conRfc();
  try {
    const resultado = crearSesionPagos("Cobranza enero");
    assert.equal(resultado.ok, true);
    assert.deepEqual(resultado.sesion, {
      id: "sesion-1",
      nombre: "Cobranza enero",
      tipo: "sesion",
      rfc: RFC_A,
    });
    assert.equal(tablasHibridoState.pagosSesion, resultado.sesion);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null);
    assert.equal(tablasHibridoState.pagosSesionError, "");
    assert.equal(listarSesionesPagos().length, 1);
    assert.equal(nombreSesionPagos(tablasHibridoState.pagosSesion), "Cobranza enero");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: el nombre se recorta y un nombre vacío no crea nada", () => {
  conRfc();
  try {
    const resultado = crearSesionPagos("  Cobranza enero  ");
    assert.equal(resultado.ok, true);
    assert.equal(resultado.sesion.nombre, "Cobranza enero");
    const vacio = crearSesionPagos("   ");
    assert.equal(vacio.ok, false);
    assert.match(vacio.error, /nombre/i);
    assert.equal(listarSesionesPagos().length, 1);
    assert.equal(normalizarNombreSesion("  Cobranza enero  "), "Cobranza enero");
    assert.equal(normalizarNombreSesion(42), "");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: el nombre es único por RFC sin distinguir mayúsculas ni espacios", () => {
  conRfc();
  try {
    assert.equal(crearSesionPagos("Cobranza enero").ok, true);
    const duplicada = crearSesionPagos("  COBRANZA ENERO  ");
    assert.equal(duplicada.ok, false);
    assert.match(duplicada.error, /Ya existe/);
    assert.equal(listarSesionesPagos().length, 1);
    assert.equal(tablasHibridoState.pagosSesion.nombre, "Cobranza enero");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: el mismo nombre sí vale en otro RFC", () => {
  conRfc(RFC_A);
  try {
    assert.equal(crearSesionPagos("Cobranza enero").ok, true);
    cambiarRfcPagos(RFC_B);
    assert.equal(listarSesionesPagos().length, 0);
    const enB = crearSesionPagos("Cobranza enero");
    assert.equal(enB.ok, true);
    assert.equal(enB.sesion.rfc, RFC_B);
    assert.equal(enB.sesion.id, "sesion-1");
    cambiarRfcPagos(RFC_A);
    assert.equal(listarSesionesPagos().length, 1);
    assert.equal(listarSesionesPagos()[0].rfc, RFC_A);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: crear una sesión nueva limpia la carga de la anterior y no hereda nada", async () => {
  conRfc();
  try {
    crearSesionPagos("Cobranza enero");
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.equal(modelo.complementos.length, ESPERADO.complementos);
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
    const febrero = crearSesionPagos("Cobranza febrero");
    assert.equal(febrero.ok, true);
    assert.equal(tablasHibridoState.pagosSesion.nombre, "Cobranza febrero");
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: verificación del plan — cargar el fixture solo en enero y febrero sigue vacía", async () => {
  conRfc();
  try {
    const enero = crearSesionPagos("Cobranza enero").sesion;
    const febrero = crearSesionPagos("Cobranza febrero").sesion;
    assert.equal(tablasHibridoState.pagosSesion.id, febrero.id);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
    assert.equal(cambiarSesionPagos(enero.id), true);
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.equal(modelo.complementos.length, ESPERADO.complementos);
    assert.equal(modelo.operaciones.length, ESPERADO.operaciones);
    assert.equal(modelo.documentos.length, ESPERADO.documentos);
    assert.equal(cambiarSesionPagos(febrero.id), true);
    assert.equal(tablasHibridoState.pagosSesion.nombre, "Cobranza febrero");
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null);
    const html = renderTablasHibridoWorkspace({});
    assert.ok(!html.includes("Reporte de parseo"), "febrero no muestra el reporte de enero");
    assert.ok(html.includes("Cobranza febrero"), "el breadcrumb muestra la sesión activa");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: cambiar a la misma sesión no limpia nada", async () => {
  conRfc();
  try {
    const enero = crearSesionPagos("Cobranza enero").sesion;
    await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.equal(cambiarSesionPagos(enero.id), false);
    assert.equal(tablasHibridoState.pagosSesion.id, enero.id);
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: cambiar a una sesión que no existe no cambia nada", () => {
  conRfc();
  try {
    crearSesionPagos("Cobranza enero");
    assert.equal(cambiarSesionPagos("sesion-99"), false);
    assert.equal(cambiarSesionPagos(""), false);
    assert.equal(cambiarSesionPagos(null), false);
    assert.equal(tablasHibridoState.pagosSesion.nombre, "Cobranza enero");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: cambiar de RFC limpia la sesión y el error, pero guarda las sesiones de cada RFC", () => {
  conRfc(RFC_A);
  try {
    crearSesionPagos("Cobranza enero");
    crearSesionPagos("Cobranza enero");
    assert.match(tablasHibridoState.pagosSesionError, /Ya existe/);
    cambiarRfcPagos(RFC_B);
    assert.equal(tablasHibridoState.pagosSesion, null);
    assert.equal(tablasHibridoState.pagosSesionError, "");
    assert.deepEqual(listarSesionesPagos(), []);
    crearSesionPagos("Cobranza enero");
    cambiarRfcPagos(RFC_A);
    assert.equal(listarSesionesPagos().length, 1);
    assert.equal(listarSesionesPagos()[0].rfc, RFC_A);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: el selector lista las sesiones del RFC con la activa marcada", () => {
  conRfc();
  try {
    crearSesionPagos("Cobranza enero");
    crearSesionPagos("Cobranza febrero");
    const html = renderTablasHibridoWorkspace({});
    const select = selectorSesion(html);
    assert.ok(select.includes('<option value="sesion-1">Cobranza enero</option>'), "enero está en la lista");
    assert.ok(select.includes('<option value="sesion-2" selected>Cobranza febrero</option>'), "febrero, la activa, está marcada");
    assert.ok(!select.includes("disabled"), "con sesiones el selector está habilitado");
    assert.ok(html.includes('data-th-pagos-sesion-nombre'), "el formulario de creación está presente");
    assert.ok(html.includes('data-th-pagos-sesion-crear'), "el botón de creación está presente");
    assert.ok(!html.includes("data-th-pagos-subir disabled"), "con sesión activa el botón de subida está habilitado");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: sin sesiones el selector queda deshabilitado y el botón explica el motivo", () => {
  conRfc();
  try {
    const html = renderTablasHibridoWorkspace({});
    const select = selectorSesion(html);
    assert.ok(select.includes("Sin sesiones todavía"), "sin sesiones no hay nada que listar");
    assert.ok(select.includes("disabled"), "sin sesiones el selector queda deshabilitado");
    assert.ok(html.includes("Elige o crea una sesión primero"), "el botón de subida explica el motivo");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: sin RFC la creación queda deshabilitada", () => {
  resetTablasHibridoWorkspace();
  try {
    const html = renderTablasHibridoWorkspace({});
    assert.ok(html.includes("Elige un RFC primero para crear sesiones."), "sin RFC se explica por qué no se puede crear");
    assert.ok(html.includes('data-th-pagos-sesion-crear disabled'), "sin RFC el botón de creación está deshabilitado");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: un nombre duplicado muestra el error en el panel", () => {
  conRfc();
  try {
    crearSesionPagos("Cobranza enero");
    crearSesionPagos("Cobranza enero");
    const html = renderTablasHibridoWorkspace({});
    assert.ok(html.includes("Ya existe una sesión con ese nombre para este RFC."), "el error de creación se muestra en el panel");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: el tipo clasificacion se guarda cuando se pide y lo demás es sesion", () => {
  conRfc();
  try {
    const clasificacion = crearSesionPagos("Proveedores", { tipo: "clasificacion" });
    assert.equal(clasificacion.ok, true);
    assert.equal(clasificacion.sesion.tipo, "clasificacion");
    const otra = crearSesionPagos("Cobranza marzo", { tipo: "otro" });
    assert.equal(otra.sesion.tipo, "sesion");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// El bind se prueba con un host falso mínimo: registra los listeners
// y dispara el change o el click con un objetivo falso. Node no tiene
// Element, así que el test lo define de forma temporal y lo restaura.
function hostFalso(inputNombre) {
  const listeners = {};
  return {
    listeners,
    querySelector: (selector) => (selector === "[data-th-pagos-sesion-nombre]" ? inputNombre : null),
    addEventListener: (type, handler) => {
      (listeners[type] ||= []).push(handler);
    },
    removeEventListener: () => {},
  };
}

function conElemento(fn) {
  const ElementPrevio = globalThis.Element;
  globalThis.Element = class Element {};
  try {
    return fn();
  } finally {
    if (ElementPrevio === undefined) delete globalThis.Element;
    else globalThis.Element = ElementPrevio;
  }
}

test("sesion: cambiar el selector limpia la carga anterior y repinta", async () => {
  conRfc();
  try {
    const enero = crearSesionPagos("Cobranza enero").sesion;
    const febrero = crearSesionPagos("Cobranza febrero").sesion;
    await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
    const host = hostFalso(null);
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    conElemento(() => {
      class Objetivo extends globalThis.Element {
        constructor() {
          super();
          this.value = enero.id;
        }
        matches(sel) {
          return sel === "[data-th-pagos-sesion]";
        }
      }
      host.listeners.change[0]({ target: new Objetivo() });
    });
    assert.equal(tablasHibridoState.pagosSesion.id, enero.id);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
    assert.equal(avisos, 1, "el cambio repinta una vez");
    assert.equal(febrero.id, "sesion-2");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: el botón de creación crea la sesión con el nombre escrito y repinta", () => {
  conRfc();
  try {
    const host = hostFalso({ value: "Cobranza marzo" });
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    conElemento(() => {
      const boton = { disabled: false };
      class Objetivo extends globalThis.Element {
        closest(sel) {
          return sel === "[data-th-pagos-sesion-crear]" ? boton : null;
        }
      }
      host.listeners.click[0]({ target: new Objetivo() });
    });
    assert.equal(tablasHibridoState.pagosSesion.nombre, "Cobranza marzo");
    assert.equal(listarSesionesPagos().length, 1);
    assert.equal(avisos, 1, "la creación repinta una vez");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// ---------------------------------------------------------------------------
// Reparación H (el chat de Nora filtra entre sesiones): la conversación
// pertenece a la sesión anterior y se vacía al cambiar de RFC o de
// sesión, como la carga. Si quedara, las respuestas citando los datos
// de la sesión anterior seguirían visibles mientras las vistas
// muestran "Sin carga".
// ---------------------------------------------------------------------------

function conChatPrevio() {
  conRfc();
  crearSesionPagos("Prueba Paso 8");
  tablasHibridoState.assistant.messages = [
    { role: "user", text: "¿qué facturas quedan con saldo?" },
    { role: "assistant", text: "Factura A-1002 (Detalle, documento 1 (folio A-1002)): parcialidad 2 · insoluto $150.00." },
  ];
  tablasHibridoState.assistant.open = true;
  tablasHibridoState.assistant.draft = "¿cuánto se pagó en efectivo?";
}

test("sesion: cambiar de sesión vacía el chat de Nora de la sesión anterior", () => {
  conChatPrevio();
  try {
    crearSesionPagos("Prueba Aislamiento");
    // La creación ya vacía el chat; se simula una conversación en
    // la sesión nueva para probar el cambio en sí.
    tablasHibridoState.assistant.messages = [
      { role: "user", text: "¿qué facturas quedan con saldo?" },
      { role: "assistant", text: "Factura A-1002 (Detalle, documento 1 (folio A-1002)): parcialidad 2 · insoluto $150.00." },
    ];
    const htmlAntes = renderTablasHibridoWorkspace({});
    assert.ok(htmlAntes.includes("insoluto $150.00"), "antes del cambio el chat se ve");
    const requestIdAntes = tablasHibridoState.assistant.requestId;
    assert.equal(cambiarSesionPagos("sesion-1"), true);
    assert.deepEqual(tablasHibridoState.assistant.messages, []);
    assert.equal(tablasHibridoState.assistant.pending, false);
    assert.equal(tablasHibridoState.assistant.error, "");
    assert.equal(tablasHibridoState.assistant.requestId, requestIdAntes + 1);
    assert.equal(tablasHibridoState.assistant.open, true, "el panel sigue abierto, vacío");
    assert.equal(tablasHibridoState.assistant.draft, "¿cuánto se pagó en efectivo?", "el borrador no es dato de la sesión");
    const htmlDespues = renderTablasHibridoWorkspace({});
    assert.ok(!htmlDespues.includes("insoluto $150.00"), "tras el cambio el chat ya no se ve");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: cambiar de RFC vacía el chat de Nora del RFC anterior", () => {
  conChatPrevio();
  try {
    assert.equal(cambiarRfcPagos(RFC_B), true);
    assert.deepEqual(tablasHibridoState.assistant.messages, []);
    assert.equal(tablasHibridoState.assistant.pending, false);
    assert.equal(tablasHibridoState.assistant.error, "");
    assert.equal(tablasHibridoState.pagosSesion, null);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: crear una sesión nueva no hereda el chat de la anterior", () => {
  conChatPrevio();
  try {
    const resultado = crearSesionPagos("Prueba Aislamiento");
    assert.equal(resultado.ok, true);
    assert.deepEqual(tablasHibridoState.assistant.messages, []);
    assert.equal(tablasHibridoState.pagosSesion.nombre, "Prueba Aislamiento");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: una petición en vuelo se aborta al cambiar de sesión y su respuesta tardía no aterriza", () => {
  conChatPrevio();
  try {
    const controller = new AbortController();
    tablasHibridoState.assistant.pending = true;
    tablasHibridoState.assistant.requestId = 5;
    tablasHibridoState.assistant.abortController = controller;
    // La creación de la sesión nueva ya aborta la petición en vuelo.
    crearSesionPagos("Prueba Aislamiento");
    assert.equal(controller.signal.aborted, true, "la creación aborta la petición en vuelo");
    assert.equal(tablasHibridoState.assistant.abortController, null);
    assert.equal(tablasHibridoState.assistant.pending, false);
    // Una segunda petición en vuelo, en la sesión nueva, se aborta
    // al volver a la primera sesión.
    const controller2 = new AbortController();
    tablasHibridoState.assistant.pending = true;
    tablasHibridoState.assistant.requestId = 5;
    tablasHibridoState.assistant.abortController = controller2;
    assert.equal(cambiarSesionPagos("sesion-1"), true);
    assert.equal(controller2.signal.aborted, true, "la petición se aborta");
    assert.equal(tablasHibridoState.assistant.abortController, null);
    assert.equal(tablasHibridoState.assistant.pending, false);
    assert.equal(tablasHibridoState.assistant.requestId, 6, "el requestId sube y descarta la respuesta tardía");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("sesion: elegir el mismo RFC o la misma sesión no vacía el chat", () => {
  conChatPrevio();
  try {
    assert.equal(cambiarRfcPagos(RFC_A), false);
    assert.equal(tablasHibridoState.assistant.messages.length, 2, "el mismo RFC no limpia nada");
    assert.equal(cambiarSesionPagos("sesion-1"), false);
    assert.equal(tablasHibridoState.assistant.messages.length, 2, "la misma sesión no limpia nada");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
