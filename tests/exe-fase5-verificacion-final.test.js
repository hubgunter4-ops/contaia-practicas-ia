// ContaIA · Fase 5 — Verificación final y cierre (solo lo testeable sin
// Windows/Electron).
//
// Batería de aislamiento entre capas (5.4), cierre/reapertura (5.3),
// recorrido de contador (5.2), lista de instalación (5.1) y puerta de
// la Release (5.5). Todo corre con `node --test` en cualquier máquina.
//
// Honestidad de la fixture: los valores del plan para Jun 2026 (112
// emitidas, 19 recibidas, subtotal $58,311.72, total $67,641.50) son
// cifras de las capturas de Contador Digital DM IA, no de un fixture
// del repo. Aquí se verifica la lógica con una fixture pequeña y
// exacta (2 emitidas + 1 recibida en Jun, 2 emitidas + 1 recibida en
// Jul) y la separación entre sesiones; los conteos 112/19 no se
// inventan. Igual con Jul 2026: cobrado $1,460.25 y pagado $395.56
// se verifican con pagos reales de la fixture; el IVA $153.74, el ISR
// $334.41 y el flujo $1,064.69 NO tienen fórmula en el repo y no se
// afirman aquí (la Fase 3 ya lo dejó documentado).

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openCatalog, openRfcDb } from "../beta/build/app/local-db.js";
import { openNodeSqliteDb } from "../beta/build/app/node-sqlite-driver.js";
import {
  filtrarComprobantesPorSesion,
  filtrarPagosPorSesion,
  resumenGeneral,
  resumenPeriodo,
  breadcrumbSesion,
} from "../src/exe/sesion-tablero.js";
import { esDeSesion } from "../beta/build/app/sync-cola.js";
import { createDailyBackup, pruneBackups } from "../beta/build/app/backup.js";
import {
  BETA_VERSION,
  BETA_INSTALLER_FILENAME,
  BETA_INSTALLER_FILE,
  BETA_BUILD_COMMAND,
  BETA_STATUS_PENDING,
} from "../src/downloads/downloads.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readText = (relative) => readFileSync(path.join(root, relative), "utf8");

function sandbox() {
  const base = mkdtempSync(path.join(tmpdir(), "contaia-fase5-"));
  return { base, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

const RFC_A = "XAXX010101000";
const RFC_B = "AAA010101AAA";

function cfdi({ uuid, rfc, sesionId, fecha, emisor, receptor, subtotal, total, serieFolio }) {
  return {
    uuid, rfc, sesion_id: sesionId, fecha, fecha_timbrado: fecha,
    serie_folio: serieFolio, emisor_rfc: emisor, receptor_rfc: receptor,
    tipo: "I", estado: "vigente", version: "4.0",
    subtotal, descuento: 0, impuestos_trasladados: 0, impuestos_retenidos: 0, total,
  };
}

function abrirCatalogo(base) {
  return openCatalog(openNodeSqliteDb(path.join(base, "contaia-catalogo.db")));
}
function abrirStore(base, nombre) {
  return openRfcDb(openNodeSqliteDb(path.join(base, nombre)));
}

/**
 * Dos contadores/RFC con sus sesiones y CFDIs, como pide la batería
 * 5.4. Nota: la licencia de Pruebas es 1 de 1, así que en la pantalla
 * real no se podrían crear dos contadores en el mismo equipo; aquí
 * se verifica la capa de datos (una base por RFC + filtros + cola
 * con ámbito), que es lo que la batería 5.4 tiene que probar.
 */
function montarDosRfc(base) {
  const catalogo = abrirCatalogo(base);
  const contadorA = catalogo.createContador({ nombre: "Contador A" });
  const contadorB = catalogo.createContador({ nombre: "Contador B" });
  catalogo.createRfc(contadorA.id, { rfc: RFC_A, razonSocial: "Empresa A" });
  catalogo.createRfc(contadorB.id, { rfc: RFC_B, razonSocial: "Empresa B" });
  const storeA = abrirStore(base, "contaia-a.db");
  const storeB = abrirStore(base, "contaia-b.db");
  const sesionJun = storeA.createSesion({ usuarioRef: contadorA.id, rfc: RFC_A, nombre: "Jun 2026", periodo: "2026-06" });
  const sesionJul = storeA.createSesion({ usuarioRef: contadorA.id, rfc: RFC_A, nombre: "Jul 2026", periodo: "2026-07" });
  const sesionB = storeB.createSesion({ usuarioRef: contadorB.id, rfc: RFC_B, nombre: "Jul 2026", periodo: "2026-07" });
  return { catalogo, contadorA, contadorB, storeA, storeB, sesionJun, sesionJul, sesionB };
}

function sesionExe(contador, rfc, sesion) {
  return {
    contadorId: contador.id, contadorNombre: contador.nombre, rfc,
    sesionId: sesion.id, nombre: sesion.nombre, periodo: sesion.periodo,
  };
}

// --- 5.2: recorrido de contador (crear → RFC → sesión → cargar → ver) ---

test("5.2 recorrido: Contador → RFC → Sesión → carga de CFDIs", () => {
  const { base, cleanup } = sandbox();
  try {
    const { catalogo, contadorA, storeA, sesionJun } = montarDosRfc(base);
    // Crear y elegir contador, RFC y sesión (pasos 2.1–2.3).
    assert.equal(catalogo.listContadores().length, 2);
    assert.equal(catalogo.listRfcs(contadorA.id).length, 1);
    assert.equal(catalogo.listRfcs(contadorA.id)[0].rfc, RFC_A);
    assert.equal(storeA.listSesiones(contadorA.id, RFC_A).length, 2);
    catalogo.setActiveSession({ contadorId: contadorA.id, rfc: RFC_A, sesionId: sesionJun.id });
    assert.equal(catalogo.getActiveSession(contadorA.id).sesion_id, sesionJun.id);
    // Cargar XML (aquí, filas CFDI): 2 emitidas + 1 recibida en Jun.
    storeA.insertCfdi(cfdi({
      uuid: "uuid-jun-1", rfc: RFC_A, sesionId: sesionJun.id, fecha: "2026-06-05",
      emisor: RFC_A, receptor: "BBB010101BBB", subtotal: 30000, total: 34000, serieFolio: "A-1",
    }));
    storeA.insertCfdi(cfdi({
      uuid: "uuid-jun-2", rfc: RFC_A, sesionId: sesionJun.id, fecha: "2026-06-20",
      emisor: RFC_A, receptor: "CCC010101CCC", subtotal: 28311.72, total: 33641.5, serieFolio: "A-2",
    }));
    storeA.insertCfdi(cfdi({
      uuid: "uuid-jun-3", rfc: RFC_A, sesionId: sesionJun.id, fecha: "2026-06-25",
      emisor: "DDD010101DDD", receptor: RFC_A, subtotal: 1000, total: 1160, serieFolio: "D-1",
    }));
    const filas = storeA.listCfdis(RFC_A, sesionJun.id);
    assert.equal(filas.length, 3);
    // General de la sesión Jun: totales exactos de la fixture
    // (subtotal y total de las emitidas, como en la referencia).
    const general = resumenGeneral(filas.map((f) => ({
      rfcEmisor: f.emisor_rfc, rfcReceptor: f.receptor_rfc, subtotal: f.subtotal, total: f.total,
    })), RFC_A);
    assert.equal(general.emitidas, 2);
    assert.equal(general.recibidas, 1);
    assert.equal(general.subtotal, 58311.72);
    assert.equal(general.total, 67641.5);
  } finally {
    cleanup();
  }
});

test("5.2 periodo Jul: cobrado y pagado de la fixture; ISR/flujo no se inventan", () => {
  const { base, cleanup } = sandbox();
  try {
    const { contadorA, storeA, sesionJul } = montarDosRfc(base);
    storeA.insertCfdi(cfdi({
      uuid: "uuid-jul-1", rfc: RFC_A, sesionId: sesionJul.id, fecha: "2026-07-03",
      emisor: RFC_A, receptor: "BBB010101BBB", subtotal: 1000, total: 1160, serieFolio: "A-10",
    }));
    storeA.insertCfdi(cfdi({
      uuid: "uuid-jul-2", rfc: RFC_A, sesionId: sesionJul.id, fecha: "2026-07-15",
      emisor: "EEE010101EEE", receptor: RFC_A, subtotal: 500, total: 580, serieFolio: "E-1",
    }));
    const facturas = storeA.listCfdis(RFC_A, sesionJul.id).map((f) => ({
      uuid: f.uuid, rfcEmisor: f.emisor_rfc, rfcReceptor: f.receptor_rfc,
      fecha: f.fecha, subtotal: f.subtotal, total: f.total, iva16: 160, serieFolio: f.serie_folio,
    }));
    const pagos = [
      { docRelacionado: "uuid-jul-1", impPagado: 1460.25 },
      { docRelacionado: "uuid-jul-2", impPagado: 395.56 },
    ];
    const sesion = sesionExe(contadorA, RFC_A, sesionJul);
    const periodo = resumenPeriodo(facturas, pagos, sesion);
    assert.equal(periodo.comprobantes, 2);
    assert.equal(periodo.cobrado, 1460.25);
    assert.equal(periodo.pagado, 395.56);
    // El modelo no tiene ISR a pagar ni flujo del mes: el resumen no
    // los trae, y este test lo fija para que nadie los invente.
    assert.equal("isr" in periodo, false);
    assert.equal("flujo" in periodo, false);
  } finally {
    cleanup();
  }
});

// --- 5.3: cierre y reapertura ("Continuar donde quedaste") ---

test("5.3 cierre y reapertura: sesión activa, vista y borrador sobreviven", () => {
  const { base, cleanup } = sandbox();
  try {
    const { catalogo, contadorA, storeA, sesionJul } = montarDosRfc(base);
    catalogo.setActiveSession({ contadorId: contadorA.id, rfc: RFC_A, sesionId: sesionJul.id });
    catalogo.saveViewState({
      contadorId: contadorA.id, rfc: RFC_A, sesionId: sesionJul.id,
      vista: { pestaña: "General", filtros: { periodo: "2026-07" } },
    });
    storeA.saveDraft({
      usuarioRef: contadorA.id, rfc: RFC_A, sesionId: sesionJul.id,
      estado: { pestaña: "General", filasEditadas: 3 },
    });
    // Cierre: se cierran las bases (como al cerrar con X).
    catalogo.close();
    storeA.close();
    // Reapertura: se reabren sobre los mismos archivos.
    const catalogo2 = abrirCatalogo(base);
    const storeA2 = abrirStore(base, "contaia-a.db");
    const activa = catalogo2.getActiveSession(contadorA.id);
    assert.equal(activa.rfc, RFC_A);
    assert.equal(activa.sesion_id, sesionJul.id);
    assert.deepEqual(catalogo2.getViewState({ contadorId: contadorA.id, rfc: RFC_A, sesionId: sesionJul.id }), {
      pestaña: "General", filtros: { periodo: "2026-07" },
    });
    assert.deepEqual(storeA2.getDraft(sesionJul.id), { pestaña: "General", filasEditadas: 3 });
    catalogo2.close();
    storeA2.close();
  } finally {
    cleanup();
  }
});

test("5.3 respaldo diario: se crea una vez al día y rota a 7 días", () => {
  const { base, cleanup } = sandbox();
  try {
    const rfcDir = path.join(base, "rfc-a");
    mkdirSync(rfcDir, { recursive: true });
    writeFileSync(path.join(rfcDir, "contaia.db"), "base-falsa");
    const primero = createDailyBackup(rfcDir, new Date(2026, 11, 8));
    assert.equal(primero.created, true);
    assert.equal(createDailyBackup(rfcDir, new Date(2026, 11, 8)).created, false);
    for (let d = 1; d <= 9; d++) {
      writeFileSync(path.join(rfcDir, `contaia.db.2026-11-${String(d).padStart(2, "0")}.bak`), "viejo");
    }
    const borrados = pruneBackups(rfcDir, 7);
    assert.equal(borrados.length, 3);
  } finally {
    cleanup();
  }
});

// --- 5.4: batería de aislamiento entre capas ---

test("5.4 aislamiento: dos RFC y dos sesiones, sin datos cruzados (base + filtro)", () => {
  const { base, cleanup } = sandbox();
  try {
    const { contadorA, contadorB, storeA, storeB, sesionJun, sesionJul, sesionB } = montarDosRfc(base);
    storeA.insertCfdi(cfdi({
      uuid: "uuid-a-jun", rfc: RFC_A, sesionId: sesionJun.id, fecha: "2026-06-10",
      emisor: RFC_A, receptor: "BBB010101BBB", subtotal: 100, total: 116, serieFolio: "A-1",
    }));
    storeA.insertCfdi(cfdi({
      uuid: "uuid-a-jul", rfc: RFC_A, sesionId: sesionJul.id, fecha: "2026-07-10",
      emisor: RFC_A, receptor: "BBB010101BBB", subtotal: 200, total: 232, serieFolio: "A-2",
    }));
    storeB.insertCfdi(cfdi({
      uuid: "uuid-b-jul", rfc: RFC_B, sesionId: sesionB.id, fecha: "2026-07-10",
      emisor: RFC_B, receptor: "CCC010101CCC", subtotal: 300, total: 348, serieFolio: "B-1",
    }));
    // Cada base por RFC solo ve lo suyo.
    assert.deepEqual(storeA.listCfdis(RFC_A, sesionJun.id).map((f) => f.uuid), ["uuid-a-jun"]);
    assert.deepEqual(storeA.listCfdis(RFC_A, sesionJul.id).map((f) => f.uuid), ["uuid-a-jul"]);
    assert.deepEqual(storeB.listCfdis(RFC_B, sesionB.id).map((f) => f.uuid), ["uuid-b-jul"]);
    assert.deepEqual(storeB.listCfdis(RFC_B, sesionJun.id), []);
    // El filtro del tablero, con la lista mezclada, solo deja la sesión activa.
    const todas = [
      { uuid: "uuid-a-jun", rfcEmisor: RFC_A, rfcReceptor: "BBB010101BBB", fecha: "2026-06-10" },
      { uuid: "uuid-a-jul", rfcEmisor: RFC_A, rfcReceptor: "BBB010101BBB", fecha: "2026-07-10" },
      { uuid: "uuid-b-jul", rfcEmisor: RFC_B, rfcReceptor: "CCC010101CCC", fecha: "2026-07-10" },
    ];
    const filtradas = filtrarComprobantesPorSesion(todas, sesionExe(contadorA, RFC_A, sesionJul));
    assert.deepEqual(filtradas.map((f) => f.uuid), ["uuid-a-jul"]);
    // Sin sesión activa no se devuelve ningún dato, ni ceros.
    assert.equal(filtrarComprobantesPorSesion(todas, null), null);
    // El breadcrumb identifica siempre de qué cliente son los números.
    assert.equal(
      breadcrumbSesion(sesionExe(contadorA, RFC_A, sesionJul)).texto,
      "Contador A > XAXX010101000 > Jul 2026 (2026-07)"
    );
  } finally {
    cleanup();
  }
});

test("5.4 aislamiento: la cola de sync solo ve la sesión activa", () => {
  const { base, cleanup } = sandbox();
  try {
    const { contadorA, contadorB, storeA, storeB, sesionJun, sesionJul, sesionB } = montarDosRfc(base);
    storeA.saveDraft({
      usuarioRef: contadorA.id, rfc: RFC_A, sesionId: sesionJul.id, estado: { a: 1 },
    });
    storeB.saveDraft({
      usuarioRef: contadorB.id, rfc: RFC_B, sesionId: sesionB.id, estado: { b: 2 },
    });
    const pendientesA = storeA.listSyncPendientes({ usuarioRef: contadorA.id, rfc: RFC_A, sesionId: sesionJul.id });
    assert.ok(pendientesA.length >= 1);
    assert.ok(pendientesA.every((e) => esDeSesion(e, { contadorId: contadorA.id, rfc: RFC_A, sesionId: sesionJul.id })));
    // La sesión Jun del mismo RFC solo ve lo suyo (su propia creación
    // de sesión) y nunca el borrador de Jul.
    const pendientesJun = storeA.listSyncPendientes({ usuarioRef: contadorA.id, rfc: RFC_A, sesionId: sesionJun.id });
    assert.ok(pendientesJun.every((e) => esDeSesion(e, { contadorId: contadorA.id, rfc: RFC_A, sesionId: sesionJun.id })));
    assert.equal(pendientesJun.filter((e) => e.fila_id === sesionJul.id).length, 0);
    // La cola de la otra base ni siquiera está en esta base.
    assert.equal(storeA.contarSyncPendientes({ usuarioRef: contadorB.id, rfc: RFC_B, sesionId: sesionB.id }), 0);
  } finally {
    cleanup();
  }
});

test("5.4 aislamiento: los pagos solo siguen a sus comprobantes", () => {
  const facturas = [
    { uuid: "uuid-a-jul", rfcEmisor: RFC_A, rfcReceptor: "BBB010101BBB", fecha: "2026-07-10" },
    { uuid: "uuid-b-jul", rfcEmisor: RFC_B, rfcReceptor: "CCC010101CCC", fecha: "2026-07-10" },
  ];
  const pagos = [
    { docRelacionado: "uuid-a-jul", impPagado: 100 },
    { docRelacionado: "uuid-b-jul", impPagado: 200 },
    { docRelacionado: null, impPagado: 999 },
  ];
  const filtradas = filtrarComprobantesPorSesion(facturas, {
    contadorId: "c-a", rfc: RFC_A, sesionId: "s-jul", periodo: "2026-07",
  });
  assert.deepEqual(
    filtrarPagosPorSesion(pagos, filtradas).map((p) => p.impPagado),
    [100]
  );
});

// --- 5.1: lista de instalación en equipo limpio (estática, sin instalar) ---

test("5.1 instalador: Inno Setup, carpeta de datos y build en dos pasos", () => {
  const iss = readText("beta/build/app/installer.iss");
  assert.match(iss, /Carpeta de datos/);
  assert.match(iss, /ContaIA/);
  assert.match(iss, /DataPath/);
  const yml = readText("electron-builder.beta.yml");
  assert.match(yml, /target: dir/);
  assert.match(yml, /beta\/build\/app\/sync-client\.js/);
  // installer.iss NO va en files: (ISCC lo consume desde el fuente);
  // el yml solo lo nombra en el comentario del build en dos pasos.
  assert.match(yml, /installer\.iss/);
  assert.match(BETA_BUILD_COMMAND, /--win dir/);
  assert.match(BETA_BUILD_COMMAND, /ISCC\.exe/);
  assert.match(BETA_BUILD_COMMAND, /installer\.iss/);
  // El .gitignore (beta/build/app/dist/ y *.exe) no está en este árbol
  // parcial de trabajo; se verificó por API en la rama Fase 4.
  // En el .iss la clave y el valor van por separado.
  assert.match(iss, /Software\\ContaIA/);
  assert.match(iss, /ValueName: "DataPath"/);
});

// --- 5.5: puerta de la Release (nada publicado; el código sigue en beta.1) ---

test("5.5 puerta: el código sigue apuntando a beta.1, sin beta.2", () => {
  assert.equal(BETA_VERSION, "0.1.0-beta.1");
  assert.equal(BETA_INSTALLER_FILENAME, "Contaia-Setup-0.1.0-beta.1.exe");
  assert.equal(BETA_INSTALLER_FILE.sizeBytes, 161662764);
  assert.equal(BETA_INSTALLER_FILE.sha256, "62dae6af0803b2b6a67c0a17a65b64214e9ba6813c34d8f891b31e311ae5affb");
  assert.match(BETA_INSTALLER_FILE.externalHref, /v0\.1\.0-beta\.1/);
  // La beta.2 no existe todavía: ni en el código ni en el comando.
  assert.equal(BETA_STATUS_PENDING, "En construcción — pendiente del build en Windows");
  assert.equal(readText("src/downloads/downloads.js").includes("beta.2"), false);
  assert.equal(readText("package.json").includes("beta.2"), false);
  assert.equal(readText("beta/build/app/installer.iss").includes("beta.2"), false);
});
