// Fase 6, Paso 9 — Borrar el código muerto de las plantillas retiradas.
//
// Lo que fija este archivo: las definiciones de CFDI, Conciliación,
// Pólizas, Libro diario y En blanco ya no existen (ni sus cargadores,
// ni su gating, ni las propuestas de Nora por plantilla); el único
// registro de campos es TPL_REQUIRES.pagos; un borrador viejo con una
// plantilla retirada se normaliza al estado neutro "vacia" sin perder
// sus columnas; el toolbar sigue mostrando el aviso de Libro derivado
// y ya no muestra aviso de borrador retirado ni botones de plantilla.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as tabla from "../src/tablas-hibrido/table.js";
import {
  AVISO_LIBRO_DERIVADO,
  TPL_REQUIRES,
  fileBase,
} from "../src/tablas-hibrido/table.js";
import { buildTablasHibridoWorkbookSpec } from "../src/tablas-hibrido/excel.js";
import {
  deriveTablasHibrido,
  resetTablasHibridoWorkspace,
} from "../src/tablas-hibrido/workspace.js";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  loadTablasHibridoSession,
  pickTablasHibridoState,
  saveTablasHibridoSession,
} from "../src/tablas-hibrido/session-persistence.js";

const RFC = "AAA010101AAA";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

function fakeHost() {
  const handlers = {};
  return {
    handlers,
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
}

async function mount(host, storage) {
  resetTablasHibridoWorkspace();
  return mountIsland({
    host,
    islandId: "hibrido",
    session: { storage },
    capabilities: {
      getFiscalProfiles: () => [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }],
      getSelectedProfileId: () => RFC,
      getAccessToken: async () => "",
    },
  });
}

test("Fase 6 Paso 9: TPL_REQUIRES solo registra Pagos", () => {
  assert.deepEqual(Object.keys(TPL_REQUIRES), ["pagos"]);
  assert.deepEqual(
    [...TPL_REQUIRES.pagos],
    ["fecha", "emisor", "receptor", "uuid", "formaPago", "total"],
  );
});

test("Fase 6 Paso 9: las definiciones de plantillas retiradas ya no se exportan", () => {
  for (const nombre of [
    "TEMPLATES",
    "TPL_NAMES",
    "TEMPLATES_OFRECIDAS",
    "AVISO_PLANTILLAS_RETIRADAS",
    "HERRAMIENTA_ORIGEN_POR_PLANTILLA",
    "avisoBorradorRetirado",
    "TPL_SUBTITLES",
    "EXAMPLE_REQUIRES",
    "EXAMPLES",
    "noraPropose",
    "buildNoraProposalPrompt",
    "parseNoraProposal",
    "rowsFromCfdiAnalysis",
    "rowsFromJournalDrafts",
    "rowsFromLedgerEntries",
    "rowsFromReconciliationResults",
  ]) {
    assert.equal(nombre in tabla, false, `sigue exportado: ${nombre}`);
  }
  // Lo que se conserva: el aviso de Libro derivado y el registro Pagos.
  assert.equal(typeof AVISO_LIBRO_DERIVADO, "string");
  assert.ok(AVISO_LIBRO_DERIVADO.includes("se genera solo"));
});

test("Fase 6 Paso 9: deriveTablasHibrido solo registra la fuente Pagos", () => {
  const filas = [{
    fecha: "2026-01-05", emisor: "AAA010101AAA", receptor: "BBB020202BBB",
    uuid: "U", formaPago: "01", total: 100,
  }];
  const derived = deriveTablasHibrido({ sourceRows: { pagos: filas } });
  assert.deepEqual(Object.keys(derived.uploadedByTemplate), ["pagos"]);
  for (const campo of TPL_REQUIRES.pagos) {
    assert.equal(derived.uploadedByTemplate.pagos[campo], true, campo);
  }
  const vacio = deriveTablasHibrido();
  assert.deepEqual(Object.keys(vacio.uploadedByTemplate), ["pagos"]);
  assert.deepEqual(vacio.uploadedByTemplate.pagos, {});
});

test("Fase 6 Paso 9: un borrador viejo con plantilla retirada se normaliza a vacia", () => {
  for (const template of ["cfdi", "conciliacion", "polizas", "libro", "inexistente", ""]) {
    const picked = pickTablasHibridoState({
      template, columns: ["fecha", "total"], period: "all", clientId: "",
    });
    assert.equal(picked.template, "vacia", template);
    assert.deepEqual(picked.columns, ["fecha", "total"], template);
  }
  assert.equal(pickTablasHibridoState({ template: "pagos" }).template, "pagos");
  // Y el viaje completo por el borrador guardado conserva las columnas.
  const storage = fakeStorage();
  assert.equal(saveTablasHibridoSession(storage, {
    template: "polizas", columns: ["fecha", "debe"], period: "2026-11", clientId: "p1",
  }), true);
  const restored = loadTablasHibridoSession(storage);
  assert.equal(restored.template, "vacia");
  assert.deepEqual(restored.columns, ["fecha", "debe"]);
  assert.equal(restored.period, "2026-11");
  assert.equal(restored.clientId, "p1");
});

test("Fase 6 Paso 9: el toolbar muestra el aviso de Libro y ya no hay aviso de borrador retirado", async () => {
  const storage = fakeStorage();
  assert.equal(saveTablasHibridoSession(storage, {
    template: "cfdi", columns: ["fecha", "total"], period: "all", clientId: RFC,
  }), true);
  const host = fakeHost();
  const instance = await mount(host, storage);
  assert.ok(host.innerHTML.includes(AVISO_LIBRO_DERIVADO), "falta el aviso de Libro");
  assert.equal(host.innerHTML.includes("th-aviso-borrador"), false, "sigue el aviso de borrador retirado");
  for (const tpl of ["cfdi", "conciliacion", "polizas", "libro", "vacia"]) {
    assert.equal(host.innerHTML.includes(`data-th-tpl="${tpl}"`), false, `sigue el botón ${tpl}`);
  }
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 9: Restablecer sigue siendo la vía para vaciar y no hay botones de plantilla", async () => {
  const host = fakeHost();
  const instance = await mount(host, fakeStorage());
  assert.equal(host.innerHTML.includes("data-th-pagos-restablecer"), true);
  assert.equal(host.innerHTML.includes("Restablecer"), true);
  assert.equal(host.innerHTML.includes("data-th-tpl="), false);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 9: fileBase y el workbook usan la plantilla neutra", () => {
  assert.equal(fileBase("vacia", { rfc: "CDC210315KL7" }, "Noviembre 2026"), "tabla-vacia-CDC210315KL7-Noviembre-2026");
  assert.equal(fileBase(), "tabla-vacia-sin-rfc-ejercicio");
  const spec = buildTablasHibridoWorkbookSpec({
    aoa: [["T"], ["Fecha", "Total"], ["2026-11-05", 116], ["TOTALES", 116]],
    cols: ["fecha", "total"], template: "vacia", title: "T",
  });
  assert.equal(spec.templateName, "Tabla");
  assert.equal(spec.sheets[0].name, "Tabla");
});

test("Fase 6 Paso 9: main.js ya no orienta a armar la tabla desde la hoja", () => {
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.equal(main.includes("armar la tabla desde la hoja"), false);
  assert.ok(main.includes("Puedes seguir trabajando en Pagos 2.0"));
});
