import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  normalizeRfc,
  isValidRfc,
  isValidNombre,
  isValidPin,
  hashPin,
  verifyPin,
  canCreateContador,
  canCreateRfc,
  isSessionNameTaken,
  folderNameForContador,
  rfcDbPath,
  catalogDbPath,
  resolveResume,
  gateSessionData,
} from "../beta/build/app/start-state.js";
import { openCatalog, openRfcDb, SCHEMA_VERSION } from "../beta/build/app/local-db.js";
import { openNodeSqliteDb } from "../beta/build/app/node-sqlite-driver.js";
import { createDailyBackup, pruneBackups, backupFileName } from "../beta/build/app/backup.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readText = (relative) => readFileSync(path.join(root, relative), "utf8");

function sandbox() {
  const base = mkdtempSync(path.join(tmpdir(), "contaia-fase2-"));
  return { base, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

// --- 2.1 / 2.2: validación de RFC y PIN -------------------------------

test("RFC válido: 12 persona moral y 13 persona física, patrón SAT", () => {
  assert.equal(isValidRfc("ABC123456DE1"), true);
  assert.equal(isValidRfc("ABCD123456EFG"), true);
  assert.equal(isValidRfc("XAXX010101000"), true);
  assert.equal(isValidRfc("abc123456de1"), true); // se normaliza a mayúsculas
  assert.equal(normalizeRfc("  abcd123456efg "), "ABCD123456EFG");
});

test("RFC inválido: corto, con caracteres no permitidos o con dígitos fuera de sitio", () => {
  assert.equal(isValidRfc("ABC123456DE"), false);
  assert.equal(isValidRfc("ABC123456DE12"), false);
  assert.equal(isValidRfc("AB1123456DE1"), false);
  assert.equal(isValidRfc("ABC-123456DE1"), false);
  assert.equal(isValidRfc(""), false);
  assert.equal(isValidRfc(null), false);
});

test("PIN: 4 dígitos opcional; hash scrypt verifica y el PIN en claro nunca se guarda", () => {
  assert.equal(isValidPin(null), true);
  assert.equal(isValidPin(""), true);
  assert.equal(isValidPin("1234"), true);
  assert.equal(isValidPin("123"), false);
  assert.equal(isValidPin("12345"), false);
  assert.equal(isValidPin("abcd"), false);
  const hash = hashPin("1234");
  assert.equal(hash.includes("1234"), false);
  assert.equal(hash.startsWith("scrypt$"), true);
  assert.equal(verifyPin("1234", hash), true);
  assert.equal(verifyPin("4321", hash), false);
  assert.equal(verifyPin("1234", "roto"), false);
  assert.equal(verifyPin("1234", null), false);
});

// --- Licencia (Pruebas: 1 usuario, 1 RFC) ------------------------------

test("licencia: el 2º contador y el 2º RFC se rechazan y se ofrece Comprar", () => {
  assert.equal(canCreateContador(0).ok, true);
  const noContador = canCreateContador(1);
  assert.equal(noContador.ok, false);
  assert.equal(noContador.code, "limite-licencia");
  assert.match(noContador.message, /compra la licencia/);
  assert.equal(canCreateRfc(0).ok, true);
  assert.equal(canCreateRfc(1).code, "limite-licencia");
});

test("nombre de sesión duplicado (sin distinguir mayúsculas) se detecta", () => {
  const sesiones = [{ nombre: "Jul 2026" }, { nombre: "Cobranza enero" }];
  assert.equal(isSessionNameTaken(sesiones, "jul 2026"), true);
  assert.equal(isSessionNameTaken(sesiones, " Jul 2026 "), true);
  assert.equal(isSessionNameTaken(sesiones, "Ago 2026"), false);
  assert.equal(isValidNombre("Jul 2026"), true);
  assert.equal(isValidNombre("  "), false);
  assert.equal(isValidNombre("x".repeat(81)), false);
});

test("carpeta del contador es el id, nunca el nombre visible", () => {
  assert.equal(folderNameForContador("550e8400-e29b-41d4-a716-446655440000"), "550e8400-e29b-41d4-a716-446655440000");
  assert.throws(() => folderNameForContador("Juan Martínez"), /no válido/);
  assert.throws(() => folderNameForContador("../escape"), /no válido/);
  assert.equal(
    rfcDbPath("/datos", "550e8400-e29b-41d4-a716-446655440000", "xaxx010101000"),
    path.join("/datos", "550e8400-e29b-41d4-a716-446655440000", "XAXX010101000", "contaia.db")
  );
  assert.equal(catalogDbPath("/datos"), path.join("/datos", "contaia-catalogo.db"));
});

// --- 2.4: catálogo y base por RFC (driver node:sqlite) -----------------

test("catálogo: crear contador con PIN, verificarlo y listar RFC", () => {
  const { base, cleanup } = sandbox();
  try {
    const catalog = openCatalog(openNodeSqliteDb(path.join(base, "contaia-catalogo.db")));
    assert.equal(catalog.version, SCHEMA_VERSION);
    const contador = catalog.createContador({ nombre: "Juan Martínez", pinHash: hashPin("1234") });
    assert.equal(contador.nombre, "Juan Martínez");
    assert.equal(verifyPin("1234", catalog.getContador(contador.id).pin_hash), true);
    assert.equal(verifyPin("0000", catalog.getContador(contador.id).pin_hash), false);
    assert.equal(catalog.listContadores().length, 1);
    const rfc = catalog.createRfc(contador.id, { rfc: "XAXX010101000", razonSocial: "Empresa Prueba" });
    assert.equal(rfc.rfc, "XAXX010101000");
    assert.throws(
      () => catalog.createRfc(contador.id, { rfc: "XAXX010101000", razonSocial: "Otra" }),
      /UNIQUE constraint/
    );
    assert.equal(catalog.listRfcs(contador.id).length, 1);
    catalog.close();
  } finally {
    cleanup();
  }
});

test("migraciones: abrir dos veces aplica solo lo que falta y deja versión 2", () => {
  const { base, cleanup } = sandbox();
  try {
    const file = path.join(base, "contaia-catalogo.db");
    const first = openCatalog(openNodeSqliteDb(file));
    first.close();
    const second = openCatalog(openNodeSqliteDb(file));
    assert.equal(second.version, 2);
    second.close();
    const raw = openNodeSqliteDb(file);
    assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get().n, 2);
    assert.equal(raw.prepare("PRAGMA journal_mode").get().journal_mode, "wal");
    raw.close();
  } finally {
    cleanup();
  }
});

test("base por RFC: sesiones únicas por usuario+RFC, empresa y CFDI por sesión", () => {
  const { base, cleanup } = sandbox();
  try {
    const store = openRfcDb(openNodeSqliteDb(path.join(base, "contaia.db")));
    assert.equal(store.version, SCHEMA_VERSION);
    const sesion = store.createSesion({
      usuarioRef: "contador-1", rfc: "XAXX010101000", nombre: "Jul 2026", periodo: "2026-07",
    });
    assert.equal(sesion.nombre, "Jul 2026");
    assert.throws(
      () => store.createSesion({ usuarioRef: "contador-1", rfc: "XAXX010101000", nombre: "jul 2026", periodo: "2026-07" }),
      /UNIQUE constraint/
    );
    // Mismo nombre en otro RFC no choca.
    store.createSesion({ usuarioRef: "contador-1", rfc: "AAA010101AAA", nombre: "Jul 2026", periodo: "2026-07" });
    assert.equal(store.listSesiones("contador-1", "XAXX010101000").length, 1);
    store.ensureEmpresa({ rfc: "XAXX010101000", razonSocial: "Empresa Prueba" });
    store.insertCfdi({
      uuid: "uuid-1", rfc: "XAXX010101000", tipo: "I", estado: "Vigente", version: "4.0",
      fecha: "2026-07-01", total: 1000, sesion_id: sesion.id,
    });
    assert.equal(store.listCfdis("XAXX010101000", sesion.id).length, 1);
    assert.equal(store.listCfdis("XAXX010101000", "otra-sesion").length, 0);
    store.close();
  } finally {
    cleanup();
  }
});

test("esquema espejo de Pagos: insoluto generado y referencia de libro diario obligatoria", () => {
  const { base, cleanup } = sandbox();
  try {
    const db = openNodeSqliteDb(path.join(base, "contaia.db"));
    const store = openRfcDb(db);
    // Impagado a mano debe fallar: la columna es generada.
    db.prepare(
      "INSERT INTO pagos_documentos (id, usuario_ref, sesion_id, rfc, id_documento, imp_saldo_ant, imp_pagado, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("doc-1", "c1", "s1", "XAXX010101000", "F-1", 1000, 400, "2026-12-08T00:00:00.000Z");
    const row = db.prepare("SELECT imp_saldo_insoluto AS insoluto FROM pagos_documentos WHERE id = ?").get("doc-1");
    assert.equal(row.insoluto, 600);
    assert.throws(
      () => db.prepare("INSERT INTO pagos_documentos (id, imp_saldo_ant, imp_pagado, imp_saldo_insoluto, created_at) VALUES (?, ?, ?, ?, ?)").run("doc-2", 1, 1, 99, "2026-12-08T00:00:00.000Z"),
      /generated/
    );
    assert.throws(
      () => db.prepare("INSERT INTO libro_diario (id, referencia_tipo, created_at) VALUES (?, ?, ?)").run("ld-1", "pago", "2026-12-08T00:00:00.000Z"),
      /NOT NULL constraint failed: libro_diario\.referencia_id/
    );
    store.close();
  } finally {
    cleanup();
  }
});

// --- 2.5: autoguardado + restauración ----------------------------------

test("sesión activa y estado de la vista: se guardan y se reponen al reabrir", () => {
  const { base, cleanup } = sandbox();
  try {
    const catalog = openCatalog(openNodeSqliteDb(path.join(base, "contaia-catalogo.db")));
    const contador = catalog.createContador({ nombre: "Juan Martínez", pinHash: null });
    assert.equal(catalog.getActiveSession(contador.id), null);
    catalog.setActiveSession({ contadorId: contador.id, rfc: "XAXX010101000", sesionId: "sesion-1" });
    const activa = catalog.getActiveSession(contador.id);
    assert.equal(activa.rfc, "XAXX010101000");
    assert.equal(activa.sesion_id, "sesion-1");
    // Reponer la vista: filtros y pestaña donde estaba.
    catalog.saveViewState({
      contadorId: contador.id, rfc: "XAXX010101000", sesionId: "sesion-1",
      vista: { pestana: "Registro", filtros: { tipo: "emitidas" } },
    });
    assert.deepEqual(catalog.getViewState({ contadorId: contador.id, rfc: "XAXX010101000", sesionId: "sesion-1" }), {
      pestana: "Registro", filtros: { tipo: "emitidas" },
    });
    assert.equal(catalog.getViewState({ contadorId: contador.id, rfc: "XAXX010101000", sesionId: "otra" }), null);
    catalog.clearActiveSession(contador.id);
    assert.equal(catalog.getActiveSession(contador.id), null);
    catalog.close();
  } finally {
    cleanup();
  }
});

test("borrador: cada guardado hace commit inmediato y el segundo actualiza, no duplica", () => {
  const { base, cleanup } = sandbox();
  try {
    const db = openNodeSqliteDb(path.join(base, "contaia.db"));
    const store = openRfcDb(db);
    store.saveDraft({ usuarioRef: "c1", rfc: "XAXX010101000", sesionId: "s1", estado: { filas: 1 } });
    assert.deepEqual(store.getDraft("s1"), { filas: 1 });
    store.saveDraft({ usuarioRef: "c1", rfc: "XAXX010101000", sesionId: "s1", estado: { filas: 2 } });
    assert.deepEqual(store.getDraft("s1"), { filas: 2 });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pagos_borradores").get().n, 1);
    assert.equal(store.getDraft("sin-sesion"), null);
    store.close();
  } finally {
    cleanup();
  }
});

// --- 2.6: respaldo diario ----------------------------------------------

test("respaldo diario: se crea una vez al día y la rotación deja los últimos 7", () => {
  const { base, cleanup } = sandbox();
  try {
    const rfcDir = path.join(base, "contador-1", "XAXX010101000");
    mkdirSync(rfcDir, { recursive: true });
    writeFileSync(path.join(rfcDir, "contaia.db"), "datos-v1", "utf8");
    const first = createDailyBackup(rfcDir, new Date(2026, 11, 8));
    assert.equal(first.created, true);
    assert.equal(first.path, path.join(rfcDir, "contaia.db.2026-12-08.bak"));
    assert.equal(readFileSync(first.path, "utf8"), "datos-v1");
    assert.equal(createDailyBackup(rfcDir, new Date(2026, 11, 8)).created, false);
    assert.equal(createDailyBackup(path.join(base, "vacio"), new Date()).created, false);
    // 10 días de respaldos -> quedan 7.
    for (let day = 1; day <= 10; day++) {
      writeFileSync(path.join(rfcDir, `contaia.db.2026-11-${String(day).padStart(2, "0")}.bak`), "x", "utf8");
    }
    assert.equal(backupFileName(new Date(2026, 11, 8)), "contaia.db.2026-12-08.bak");
    const deleted = pruneBackups(rfcDir, 7);
    assert.equal(deleted.length, 4);
    assert.equal(readdirSync(rfcDir).filter((f) => f.endsWith(".bak")).length, 7);
  } finally {
    cleanup();
  }
});

// --- Puerta de la fase: sin sesión no hay números ----------------------

test("puerta: sin sesión activa no se devuelve ningún dato, ni ceros", () => {
  assert.equal(gateSessionData(null, { total: 67641.5, emitidas: 112 }), null);
  assert.equal(gateSessionData({ sesion_id: null }, { total: 1 }), null);
  assert.deepEqual(gateSessionData({ sesion_id: "s1" }, { total: 67641.5 }), { total: 67641.5 });
});

test("continuar donde quedaste: solo resuelve si contador, RFC y sesión existen", () => {
  const contadores = [
    { id: "c1", rfcs: [{ rfc: "XAXX010101000", sesiones: [{ id: "s1", nombre: "Jul 2026" }] }] },
  ];
  const resume = resolveResume({
    contadores,
    sesionActiva: { contador_id: "c1", rfc: "XAXX010101000", sesion_id: "s1" },
  });
  assert.equal(resume.sesion.nombre, "Jul 2026");
  assert.equal(resolveResume({ contadores, sesionActiva: { contador_id: "c1", rfc: "XAXX010101000", sesion_id: "no-existe" } }), null);
  assert.equal(resolveResume({ contadores, sesionActiva: null }), null);
});

// --- Estático: la pantalla, el proceso principal y el empaquetado ------

test("start.html: tres pasos + continuar donde quedaste, sin URLs externas", () => {
  const html = readText("beta/build/app/start.html");
  assert.match(html, /Contador/);
  assert.match(html, /RFC/);
  assert.match(html, /Sesión/);
  assert.match(html, /Continuar donde quedaste/);
  assert.match(html, /PIN/);
  assert.doesNotMatch(html, /https?:\/\//);
});

test("main.js: abre la pantalla de inicio primero y solo entra con sesión", () => {
  const main = readText("beta/build/app/main.js");
  assert.match(main, /contaia:\/\/inicio\/start\.html/);
  assert.match(main, /createStartWindow/);
  assert.match(main, /ipcMain\.handle\('inicio:create-contador'/);
  assert.match(main, /ipcMain\.handle\('inicio:create-rfc'/);
  assert.match(main, /ipcMain\.handle\('inicio:create-sesion'/);
  assert.match(main, /ipcMain\.handle\('inicio:enter'/);
  assert.match(main, /openBetterSqliteDb/);
  assert.match(main, /createDailyBackup/);
  assert.match(main, /Sin entrar a una sesión no hay tablero/);
});

test("electron-builder.beta.yml: los módulos de la Fase 2 viajan en el paquete", () => {
  const yml = readText("electron-builder.beta.yml");
  for (const file of [
    "beta/build/app/start-state.js",
    "beta/build/app/local-db.js",
    "beta/build/app/sqlite-driver.js",
    "beta/build/app/backup.js",
    "beta/build/app/start.html",
    "beta/build/app/start-preload.js",
    "beta/build/app/start-renderer.js",
    "beta/build/app/main-preload.js",
  ]) {
    assert.ok(yml.includes(file), `falta en files: ${file}`);
  }
  assert.ok(existsSync(path.join(root, "beta/build/app/start-state.js")));
  assert.ok(existsSync(path.join(root, "beta/build/app/local-db.js")));
});
