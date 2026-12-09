import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openCatalog, openRfcDb, RFC_MIGRATIONS, CATALOG_MIGRATIONS, applyMigrations } from "../beta/build/app/local-db.js";
import { openNodeSqliteDb } from "../beta/build/app/node-sqlite-driver.js";
import {
  SYNC_API_BASE_DEFAULT,
  validarApiBase,
  rutaParaTabla,
  resolverConflicto,
  compactarCola,
  dedupPorUuidCfdi,
} from "../beta/build/app/sync-cola.js";
import { syncOnce, syncEstado, INTERVALO_SYNC_MS } from "../beta/build/app/sync-client.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readText = (relative) => readFileSync(path.join(root, relative), "utf8");

function sandbox() {
  const base = mkdtempSync(path.join(tmpdir(), "contaia-fase4-"));
  return { base, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

function abrirCatalogo(base) {
  return openCatalog(openNodeSqliteDb(path.join(base, "contaia-catalogo.db")));
}

function abrirStore(base, nombre = "contaia.db") {
  return openRfcDb(openNodeSqliteDb(path.join(base, nombre)));
}

const SESION = { contadorId: "contador-1", rfc: "XAXX010101000", sesionId: "sesion-1" };

/** fetch falso que graba las llamadas y responde lo programado. */
function fetchFalso(responder) {
  const llamadas = [];
  const fetchImpl = async (url, opciones) => {
    llamadas.push({ url, metodo: opciones?.method, headers: opciones?.headers, body: opciones?.body });
    const estado = typeof responder === "function" ? responder(url, opciones, llamadas.length) : responder;
    return {
      ok: estado >= 200 && estado < 300,
      status: estado,
      json: async () => ({}),
    };
  };
  return { llamadas, fetchImpl };
}

// --- 4.1: cola de cambios local --------------------------------------

test("cola: cada escritura local deja un registro con updated_at", () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    store.ensureEmpresa({
      rfc: SESION.rfc, razonSocial: "Empresa Prueba",
      usuarioRef: SESION.contadorId, sesionId: sesion.id,
    });
    store.insertCfdi({
      uuid: "uuid-1", rfc: SESION.rfc, tipo: "I", estado: "Vigente", version: "4.0",
      fecha: "2026-07-01", total: 1000, sesion_id: sesion.id,
    });
    store.saveDraft({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id, estado: { filas: 1 },
    });
    const pendientes = store.listSyncPendientes({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id,
    });
    assert.equal(pendientes.length, 4);
    assert.deepEqual(
      pendientes.map((fila) => fila.tabla).sort(),
      ["cfdis", "empresas", "pagos_borradores", "sesiones"]
    );
    for (const fila of pendientes) {
      assert.equal(Number.isFinite(Date.parse(fila.updated_at)), true);
      assert.equal(fila.estado, "pendiente");
      assert.equal(fila.intentos, 0);
    }
    store.close();
  } finally {
    cleanup();
  }
});

test("cola: el segundo guardado del mismo borrador actualiza, no duplica", () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    store.saveDraft({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id, estado: { filas: 1 },
    });
    store.saveDraft({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id, estado: { filas: 2 },
    });
    const pendientes = store.listSyncPendientes({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id,
    });
    const borradores = pendientes.filter((fila) => fila.tabla === "pagos_borradores");
    assert.equal(borradores.length, 1);
    assert.deepEqual(JSON.parse(borradores[0].payload_json).estado, { filas: 2 });
    store.close();
  } finally {
    cleanup();
  }
});

test("cola: sin ámbito no se encola (la empresa sin sesión no deja registro)", () => {
  const { base, cleanup } = sandbox();
  try {
    const db = openNodeSqliteDb(path.join(base, "contaia.db"));
    const store = openRfcDb(db);
    store.ensureEmpresa({ rfc: SESION.rfc, razonSocial: "Empresa Prueba" });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sync_cola").get().n, 0);
    store.close();
  } finally {
    cleanup();
  }
});

test("migración v2: una base v1 existente gana sync_cola sin perder datos", () => {
  const { base, cleanup } = sandbox();
  try {
    const archivo = path.join(base, "contaia.db");
    const db = openNodeSqliteDb(archivo);
    applyMigrations(db, RFC_MIGRATIONS.slice(0, 1));
    db.prepare(
      `INSERT INTO sesiones (id, usuario_ref, rfc, nombre, periodo, created_at)
       VALUES ('s1', 'contador-1', 'XAXX010101000', 'Jul 2026', '2026-07', '2026-07-01T00:00:00.000Z')`
    ).run();
    const store = openRfcDb(db);
    assert.equal(store.version, 2);
    assert.equal(store.listSesiones("contador-1", "XAXX010101000").length, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sync_cola").get().n, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get().n, 2);
    store.close();
  } finally {
    cleanup();
  }
});

test("catálogo v2: el token de sync se guarda por contador y por defecto es null", () => {
  const { base, cleanup } = sandbox();
  try {
    const catalog = abrirCatalogo(base);
    assert.equal(catalog.version, 2);
    const uno = catalog.createContador({ nombre: "Juan Martínez", pinHash: null });
    const dos = catalog.createContador({ nombre: "Ana López", pinHash: null });
    assert.equal(catalog.getSyncToken(uno.id), null);
    catalog.setSyncToken(uno.id, "tok-contador-1");
    assert.equal(catalog.getSyncToken(uno.id), "tok-contador-1");
    assert.equal(catalog.getSyncToken(dos.id), null);
    catalog.setSyncToken(uno.id, null);
    assert.equal(catalog.getSyncToken(uno.id), null);
    catalog.close();
  } finally {
    cleanup();
  }
});

// --- 4.2: subida en segundo plano por API interna ----------------------

test("sync: sube empresa, sesión y borrador por sus rutas, con Bearer, en orden", async () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    store.ensureEmpresa({
      rfc: SESION.rfc, razonSocial: "Empresa Prueba",
      usuarioRef: SESION.contadorId, sesionId: sesion.id,
    });
    store.saveDraft({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id, estado: { filas: 3 },
    });
    const { llamadas, fetchImpl } = fetchFalso(201);
    const resumen = await syncOnce({
      store,
      sesion: { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id },
      apiBase: SYNC_API_BASE_DEFAULT,
      getToken: () => "tok-contador-1",
      fetchImpl,
    });
    assert.equal(resumen.estado, "ok");
    assert.equal(resumen.subidos, 3);
    assert.equal(resumen.pendientes, 0);
    assert.equal(llamadas.length, 3);
    assert.deepEqual(
      llamadas.map((llamada) => [llamada.metodo, llamada.url.replace(SYNC_API_BASE_DEFAULT, "")]),
      [
        ["POST", "/api/pagos/empresas"],
        ["POST", "/api/pagos/sesiones"],
        ["PUT", "/api/pagos/borrador"],
      ]
    );
    for (const llamada of llamadas) {
      assert.equal(llamada.headers.Authorization, "Bearer tok-contador-1");
      assert.equal(llamada.url.startsWith(SYNC_API_BASE_DEFAULT), true);
    }
    assert.deepEqual(JSON.parse(llamadas[0].body), { rfc: "XAXX010101000", razon_social: "Empresa Prueba" });
    assert.deepEqual(JSON.parse(llamadas[1].body), {
      rfc: "XAXX010101000", tipo: "sesion", nombre: "Jul 2026", descripcion: null,
    });
    assert.deepEqual(JSON.parse(llamadas[2].body), {
      rfc: "XAXX010101000", sesion_id: sesion.id, estado: { filas: 3 },
    });
    store.close();
  } finally {
    cleanup();
  }
});

test("sync: sin token no hace ninguna petición y la cola espera", async () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    const fetchImpl = async () => {
      throw new Error("no se debería llamar a la red sin token");
    };
    const resumen = await syncOnce({
      store,
      sesion: { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id },
      getToken: () => null,
      fetchImpl,
    });
    assert.equal(resumen.estado, "sin-token");
    assert.equal(resumen.pendientes, 1);
    store.close();
  } finally {
    cleanup();
  }
});

test("sync: sin internet la cola espera intacta", async () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    const fetchImpl = async () => {
      throw new TypeError("fetch failed");
    };
    const resumen = await syncOnce({
      store,
      sesion: { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id },
      getToken: () => "tok-contador-1",
      fetchImpl,
    });
    assert.equal(resumen.estado, "sin-conexion");
    assert.equal(resumen.subidos, 0);
    assert.equal(resumen.pendientes, 1);
    const pendientes = store.listSyncPendientes({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id,
    });
    assert.equal(pendientes.length, 1);
    assert.equal(pendientes[0].intentos, 0);
    store.close();
  } finally {
    cleanup();
  }
});

test("sync: 409 duplicado se marca enviado, no duplica", async () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    const { fetchImpl } = fetchFalso(409);
    const resumen = await syncOnce({
      store,
      sesion: { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id },
      getToken: () => "tok-contador-1",
      fetchImpl,
    });
    assert.equal(resumen.duplicados, 1);
    assert.equal(resumen.pendientes, 0);
    store.close();
  } finally {
    cleanup();
  }
});

test("sync: 500 deja la fila pendiente con un intento más y se detiene", async () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    store.saveDraft({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id, estado: { filas: 1 },
    });
    const { llamadas, fetchImpl } = fetchFalso(500);
    const resumen = await syncOnce({
      store,
      sesion: { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id },
      getToken: () => "tok-contador-1",
      fetchImpl,
    });
    assert.equal(resumen.estado, "reintentable");
    assert.equal(llamadas.length, 1);
    assert.equal(resumen.pendientes, 2);
    const pendientes = store.listSyncPendientes({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id,
    });
    assert.equal(pendientes.find((fila) => fila.tabla === "sesiones").intentos, 1);
    store.close();
  } finally {
    cleanup();
  }
});

test("sync: 401 detiene la subida sin marcar nada", async () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    const { llamadas, fetchImpl } = fetchFalso(401);
    const resumen = await syncOnce({
      store,
      sesion: { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id },
      getToken: () => "tok-viejo",
      fetchImpl,
    });
    assert.equal(resumen.estado, "no-autorizado");
    assert.equal(llamadas.length, 1);
    assert.equal(resumen.pendientes, 1);
    store.close();
  } finally {
    cleanup();
  }
});

test("sync: la base directa a la nube y el http se rechazan antes de llamar", async () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    let llamadas = 0;
    const fetchImpl = async () => {
      llamadas += 1;
      return { ok: true, status: 200, json: async () => ({}) };
    };
    await assert.rejects(
      syncOnce({
        store,
        sesion: { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id },
        apiBase: "https://contaiaxyz.supabase.co",
        getToken: () => "tok-contador-1",
        fetchImpl,
      }),
      /nunca habla directo/
    );
    await assert.rejects(
      syncOnce({
        store,
        sesion: { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id },
        apiBase: "http://contaia.site",
        getToken: () => "tok-contador-1",
        fetchImpl,
      }),
      /solo se usa por https/
    );
    assert.equal(llamadas, 0);
    assert.equal(validarApiBase("https://contaia.site/"), "https://contaia.site");
    store.close();
  } finally {
    cleanup();
  }
});

test("sync: sin sesión no se lee la cola", async () => {
  const store = {
    listSyncPendientes: () => {
      throw new Error("la cola no se debe leer sin sesión activa");
    },
    contarSyncPendientes: () => {
      throw new Error("la cola no se debe leer sin sesión activa");
    },
  };
  const resumen = await syncOnce({ store, sesion: null, getToken: () => "tok" });
  assert.equal(resumen.estado, "sin-sesion");
  assert.equal(resumen.subidos, 0);
});

// --- 4.3: conflictos por updated_at / UUID ----------------------------

test("conflicto: gana el updated_at mayor; en empate gana lo local", () => {
  assert.equal(
    resolverConflicto(
      { updated_at: "2026-12-08T10:00:00.000Z" },
      { updated_at: "2026-12-08T09:00:00.000Z" }
    ).ganador,
    "local"
  );
  assert.equal(
    resolverConflicto(
      { updated_at: "2026-12-08T09:00:00.000Z" },
      { updated_at: "2026-12-08T10:00:00.000Z" }
    ).ganador,
    "remoto"
  );
  assert.equal(
    resolverConflicto(
      { updated_at: "2026-12-08T10:00:00.000Z" },
      { updated_at: "2026-12-08T10:00:00.000Z" }
    ).ganador,
    "local"
  );
  assert.equal(resolverConflicto({}, { updated_at: "2026-12-08T10:00:00.000Z" }).ganador, "remoto");
  assert.equal(resolverConflicto({ updated_at: "2026-12-08T10:00:00.000Z" }, {}).ganador, "local");
});

test("compactarCola: la misma fila dos veces queda la más nueva, en orden empresa-sesión-borrador", () => {
  const entradas = [
    { tabla: "pagos_borradores", fila_id: "s1", updated_at: "2026-12-08T10:00:00.000Z" },
    { tabla: "sesiones", fila_id: "s1", updated_at: "2026-12-08T09:00:00.000Z" },
    { tabla: "sesiones", fila_id: "s1", updated_at: "2026-12-08T11:00:00.000Z" },
    { tabla: "empresas", fila_id: "XAXX010101000", updated_at: "2026-12-08T08:00:00.000Z" },
  ];
  const compactadas = compactarCola(entradas);
  assert.equal(compactadas.length, 3);
  assert.deepEqual(
    compactadas.map((fila) => fila.tabla),
    ["empresas", "sesiones", "pagos_borradores"]
  );
  assert.equal(compactadas[1].updated_at, "2026-12-08T11:00:00.000Z");
});

test("duplicado por UUID: el mismo complemento dos veces viaja una sola vez", () => {
  const entradas = [
    {
      tabla: "pagos_complementos", fila_id: "c1", rfc: "XAXX010101000", sesion_id: "s1",
      updated_at: "2026-12-08T09:00:00.000Z",
      payload_json: JSON.stringify({ uuid_cfdi: "uuid-complemento" }),
    },
    {
      tabla: "pagos_complementos", fila_id: "c2", rfc: "XAXX010101000", sesion_id: "s1",
      updated_at: "2026-12-08T10:00:00.000Z",
      payload_json: JSON.stringify({ uuid_cfdi: "uuid-complemento" }),
    },
    {
      tabla: "pagos_complementos", fila_id: "c3", rfc: "XAXX010101000", sesion_id: "s1",
      updated_at: "2026-12-08T10:00:00.000Z",
      payload_json: JSON.stringify({ uuid_cfdi: "uuid-otro" }),
    },
  ];
  const dedup = dedupPorUuidCfdi(entradas);
  assert.equal(dedup.length, 2);
  assert.deepEqual(
    dedup.map((fila) => fila.fila_id).sort(),
    ["c2", "c3"]
  );
});

test("sync: un CFDI encolado queda sin ruta y no se sube", async () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    // La sesión recién creada ya está en la cola: se marca enviada
    // para que solo quede el CFDI pendiente.
    const cola = store.listSyncCola({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id,
    });
    store.marcarSyncEnviados(cola.map((fila) => fila.id));
    store.insertCfdi({
      uuid: "uuid-1", rfc: SESION.rfc, tipo: "I", estado: "Vigente", version: "4.0",
      fecha: "2026-07-01", total: 1000, sesion_id: sesion.id,
    });
    let llamadas = 0;
    const fetchImpl = async () => {
      llamadas += 1;
      return { ok: true, status: 200, json: async () => ({}) };
    };
    const resumen = await syncOnce({
      store,
      sesion: { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id },
      getToken: () => "tok-contador-1",
      fetchImpl,
    });
    assert.equal(llamadas, 0);
    assert.equal(resumen.sinRuta, 1);
    assert.equal(resumen.pendientes, 1);
    assert.equal(rutaParaTabla("cfdis"), null);
    store.close();
  } finally {
    cleanup();
  }
});

// --- 4.4: prueba de aislamiento --------------------------------------

test("aislamiento: dos RFC y dos sesiones, solo se sube la sesión activa", async () => {
  const { base, cleanup } = sandbox();
  try {
    const storeA = abrirStore(base, "a.db");
    const sesionA1 = storeA.createSesion({
      usuarioRef: "contador-1", rfc: "XAXX010101000", nombre: "Jul 2026", periodo: "2026-07",
    });
    const sesionA2 = storeA.createSesion({
      usuarioRef: "contador-1", rfc: "XAXX010101000", nombre: "Ago 2026", periodo: "2026-08",
    });
    storeA.saveDraft({
      usuarioRef: "contador-1", rfc: "XAXX010101000", sesionId: sesionA1.id, estado: { filas: 1 },
    });
    storeA.saveDraft({
      usuarioRef: "contador-1", rfc: "XAXX010101000", sesionId: sesionA2.id, estado: { filas: 2 },
    });
    const storeB = abrirStore(base, "b.db");
    const sesionB = storeB.createSesion({
      usuarioRef: "contador-1", rfc: "AAA010101AAA", nombre: "Jul 2026", periodo: "2026-07",
    });
    const { llamadas, fetchImpl } = fetchFalso(201);
    const resumen = await syncOnce({
      store: storeA,
      sesion: { contadorId: "contador-1", rfc: "XAXX010101000", sesionId: sesionA1.id },
      getToken: () => "tok-contador-1",
      fetchImpl,
    });
    assert.equal(resumen.estado, "ok");
    assert.equal(resumen.subidos, 2);
    assert.equal(llamadas.length, 2);
    for (const llamada of llamadas) {
      const cuerpo = JSON.parse(llamada.body);
      assert.notEqual(cuerpo.sesion_id, sesionA2.id);
      assert.notEqual(cuerpo.nombre, "Ago 2026");
      assert.equal(cuerpo.rfc, "XAXX010101000");
    }
    // La sesión A2 sigue pendiente y el RFC B no se tocó.
    assert.equal(
      storeA.contarSyncPendientes({ usuarioRef: "contador-1", rfc: "XAXX010101000", sesionId: sesionA2.id }),
      2
    );
    assert.equal(
      storeB.contarSyncPendientes({ usuarioRef: "contador-1", rfc: "AAA010101AAA", sesionId: sesionB.id }),
      1
    );
    assert.equal(
      storeB.listSyncCola({ usuarioRef: "contador-1", rfc: "AAA010101AAA", sesionId: sesionB.id }).length,
      1
    );
    storeA.close();
    storeB.close();
  } finally {
    cleanup();
  }
});

test("aislamiento: ninguna petición sale a la base en la nube", async () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesion = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    const { llamadas, fetchImpl } = fetchFalso(201);
    await syncOnce({
      store,
      sesion: { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesion.id },
      getToken: () => "tok-contador-1",
      fetchImpl,
    });
    assert.equal(llamadas.length, 1);
    for (const llamada of llamadas) {
      assert.equal(llamada.url.startsWith(`${SYNC_API_BASE_DEFAULT}/api/pagos/`), true);
      assert.equal(llamada.url.includes("supabase"), false);
    }
    store.close();
  } finally {
    cleanup();
  }
});

test("código: el cliente de sync no lleva la clave maestra ni cliente directo a la nube", () => {
  const cliente = readText("beta/build/app/sync-client.js");
  const cola = readText("beta/build/app/sync-cola.js");
  for (const texto of [cliente, cola]) {
    assert.equal(texto.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(texto.includes("service_role"), false);
    assert.equal(texto.includes("createClient("), false);
  }
  assert.equal(cliente.includes("Authorization: `Bearer ${token}`"), true);
});

// --- Costura: main.js, puente y empaquetado ---------------------------

test("main.js: sync en segundo plano al entrar y IPC sync:ahora / sync:estado", () => {
  const main = readText("beta/build/app/main.js");
  assert.equal(main.includes("iniciarSyncPeriodico"), true);
  assert.equal(main.includes("detenerSyncPeriodico"), true);
  assert.equal(main.includes("sync:ahora"), true);
  assert.equal(main.includes("sync:estado"), true);
  assert.equal(main.includes("INTERVALO_SYNC_MS"), true);
  assert.equal(main.includes("getSyncToken"), true);
  const preload = readText("beta/build/app/main-preload.js");
  assert.equal(preload.includes("sincronizar"), true);
  assert.equal(preload.includes("estadoSync"), true);
});

test("electron-builder.beta.yml: los módulos de sync viajan en el paquete", () => {
  const yml = readText("electron-builder.beta.yml");
  assert.equal(yml.includes("beta/build/app/sync-cola.js"), true);
  assert.equal(yml.includes("beta/build/app/sync-client.js"), true);
});

test("syncEstado: cuenta solo los pendientes de la sesión activa", () => {
  const { base, cleanup } = sandbox();
  try {
    const store = abrirStore(base);
    const sesionA = store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Jul 2026", periodo: "2026-07",
    });
    store.createSesion({
      usuarioRef: SESION.contadorId, rfc: SESION.rfc, nombre: "Ago 2026", periodo: "2026-08",
    });
    assert.equal(
      syncEstado(store, { contadorId: SESION.contadorId, rfc: SESION.rfc, sesionId: sesionA.id }).pendientes,
      1
    );
    assert.equal(syncEstado(store, null).pendientes, 0);
    assert.equal(INTERVALO_SYNC_MS, 5 * 60 * 1000);
    store.close();
  } finally {
    cleanup();
  }
});
