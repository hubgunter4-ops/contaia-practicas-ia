// ContaIA · Capa de inicio + SQLite local del .exe (Fase 2).
//
// Dos bases, como define definicion-capa-inicio-exe.md §5:
//   - Catálogo (una sola vez, fuera de la DB por RFC):
//     <dataPath>/contaia-catalogo.db — contadores, RFC por contador,
//     sesión activa y estado de la vista (filtros y pestaña).
//   - Una base por RFC: <dataPath>/<contadorId>/<RFC>/contaia.db —
//     sesiones, empresas, cfdis, pagos_* y libro_diario.
//
// El esquema de la base por RFC es el espejo 1 a 1 de la migración de
// Pagos de Supabase (supabase/migrations/20261125120000_pagos.sql,
// Pasos 1-9), adaptado a SQLite:
//   - uuid -> TEXT (el id se genera en JS con crypto.randomUUID()).
//   - timestamptz / date -> TEXT en ISO (new Date().toISOString()).
//   - numeric(18,2) -> NUMERIC (misma afinidad que los números JSON
//     de la web; el insoluto se calcula, nunca se captura).
//   - jsonb -> TEXT (JSON.stringify).
//   - imp_saldo_insoluto sigue siendo GENERATED ALWAYS AS
//     (imp_saldo_ant - imp_pagado) STORED, como en Postgres.
//   - Los índices compuestos del Paso 9 se crean igual.
//   - La FK de libro_diario.referencia_id sigue siendo NOT NULL.
//   - pagos_borradores: una fila por sesión; aquí sesion_id es la PK,
//     que es la misma unicidad (usuario, RFC, sesión) de Postgres.
//   - sesiones lleva además periodo y clasificacion (definición §5),
//     además de tipo/descripcion de la migración.
//
// El driver es inyectado: cualquier objeto con exec(sql),
// prepare(sql) -> { run, get, all } y close(). Eso lo cumplen
// better-sqlite3 (producción, sqlite-driver.js) y node:sqlite
// (pruebas/CI, node-sqlite-driver.js). Este módulo no importa ningún
// driver: así los tests corren sin dependencias nativas.
// Cada sentencia hace commit inmediato (autocommit del driver
// síncrono): ese es el autoguardado de §6, sin botón Guardar.

import { randomUUID } from 'node:crypto';

const SCHEMA_VERSION = 1;

// --- Catálogo -------------------------------------------------------
const CATALOG_MIGRATIONS = [
  {
    version: 1,
    sql: `
CREATE TABLE IF NOT EXISTS contadores (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  pin_hash TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rfcs_por_contador (
  contador_id TEXT NOT NULL,
  rfc TEXT NOT NULL,
  razon_social TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (contador_id, rfc)
);
CREATE TABLE IF NOT EXISTS sesion_activa (
  contador_id TEXT PRIMARY KEY,
  rfc TEXT NOT NULL,
  sesion_id TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS estado_vista (
  contador_id TEXT NOT NULL,
  rfc TEXT NOT NULL,
  sesion_id TEXT NOT NULL,
  vista_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (contador_id, rfc, sesion_id)
);`,
  },
];

// --- Base por RFC ---------------------------------------------------
const RFC_MIGRATIONS = [
  {
    version: 1,
    sql: `
CREATE TABLE IF NOT EXISTS sesiones (
  id TEXT PRIMARY KEY,
  usuario_ref TEXT NOT NULL,
  rfc TEXT NOT NULL,
  tipo TEXT CHECK (tipo IN ('sesion', 'clasificacion')),
  nombre TEXT NOT NULL,
  periodo TEXT NOT NULL,
  clasificacion TEXT,
  descripcion TEXT,
  created_at TEXT NOT NULL,
  -- El nombre es único sin distinguir mayúsculas: SQLite compara TEXT
  -- con BINARY por defecto, así que sin COLLATE NOCASE "Jul 2026" y
  -- "jul 2026" serían dos sesiones distintas y la regla del plan
  -- (nombre único por usuario+RFC) no se cumpliría en la base.
  UNIQUE (usuario_ref, rfc, nombre COLLATE NOCASE)
);
CREATE TABLE IF NOT EXISTS empresas (
  rfc TEXT PRIMARY KEY,
  razon_social TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cfdis (
  uuid TEXT PRIMARY KEY,
  rfc TEXT NOT NULL,
  tipo TEXT,
  estado TEXT,
  version TEXT,
  fecha TEXT,
  fecha_timbrado TEXT,
  serie_folio TEXT,
  emisor_rfc TEXT,
  receptor_rfc TEXT,
  subtotal NUMERIC,
  descuento NUMERIC,
  impuestos_trasladados NUMERIC,
  impuestos_retenidos NUMERIC,
  total NUMERIC,
  sesion_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cfdis_rfc_sesion_idx ON cfdis (rfc, sesion_id);
CREATE INDEX IF NOT EXISTS cfdis_rfc_fecha_idx ON cfdis (rfc, fecha);
CREATE INDEX IF NOT EXISTS cfdis_rfc_uuid_idx ON cfdis (rfc, uuid);
CREATE TABLE IF NOT EXISTS pagos_uploads (
  id TEXT PRIMARY KEY,
  usuario_ref TEXT,
  sesion_id TEXT,
  rfc TEXT,
  file_name TEXT,
  total_xml INTEGER,
  total_pagado NUMERIC,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pagos_complementos (
  id TEXT PRIMARY KEY,
  usuario_ref TEXT,
  sesion_id TEXT,
  rfc TEXT,
  rfc_emisor TEXT,
  rfc_receptor TEXT,
  uuid_cfdi TEXT,
  folio TEXT,
  fecha TEXT,
  total NUMERIC,
  upload_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (usuario_ref, rfc, sesion_id, uuid_cfdi)
);
CREATE INDEX IF NOT EXISTS pagos_complementos_usuario_rfc_sesion_idx
  ON pagos_complementos (usuario_ref, rfc, sesion_id);
CREATE INDEX IF NOT EXISTS pagos_complementos_rfc_sesion_rfc_receptor_idx
  ON pagos_complementos (rfc, sesion_id, rfc_receptor);
CREATE TABLE IF NOT EXISTS pagos_operaciones (
  id TEXT PRIMARY KEY,
  usuario_ref TEXT,
  sesion_id TEXT,
  rfc TEXT,
  complemento_id TEXT REFERENCES pagos_complementos (id),
  fecha_pago TEXT,
  forma_pago TEXT,
  moneda_p TEXT,
  monto NUMERIC,
  num_operacion TEXT,
  banco_ordenante TEXT,
  cuenta_ordenante TEXT,
  cuenta_beneficiario TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pagos_operaciones_usuario_rfc_sesion_idx
  ON pagos_operaciones (usuario_ref, rfc, sesion_id);
CREATE INDEX IF NOT EXISTS pagos_operaciones_usuario_rfc_sesion_fecha_idx
  ON pagos_operaciones (usuario_ref, rfc, sesion_id, fecha_pago);
CREATE TABLE IF NOT EXISTS pagos_documentos (
  id TEXT PRIMARY KEY,
  usuario_ref TEXT,
  sesion_id TEXT,
  rfc TEXT,
  operacion_id TEXT REFERENCES pagos_operaciones (id),
  id_documento TEXT,
  serie TEXT,
  folio TEXT,
  num_parcialidad INTEGER,
  imp_saldo_ant NUMERIC,
  imp_pagado NUMERIC,
  imp_saldo_insoluto NUMERIC GENERATED ALWAYS AS (imp_saldo_ant - imp_pagado) STORED,
  moneda_dr TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pagos_documentos_usuario_rfc_sesion_idx
  ON pagos_documentos (usuario_ref, rfc, sesion_id);
CREATE INDEX IF NOT EXISTS pagos_documentos_rfc_sesion_id_documento_idx
  ON pagos_documentos (rfc, sesion_id, id_documento);
CREATE TABLE IF NOT EXISTS libro_diario (
  id TEXT PRIMARY KEY,
  usuario_ref TEXT,
  sesion_id TEXT,
  rfc TEXT,
  fecha TEXT,
  cuenta TEXT,
  concepto TEXT,
  debe NUMERIC,
  haber NUMERIC,
  referencia_tipo TEXT DEFAULT 'pago',
  referencia_id TEXT NOT NULL REFERENCES pagos_operaciones (id),
  folio TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS libro_diario_usuario_rfc_sesion_idx
  ON libro_diario (usuario_ref, rfc, sesion_id);
CREATE INDEX IF NOT EXISTS libro_diario_usuario_rfc_sesion_fecha_idx
  ON libro_diario (usuario_ref, rfc, sesion_id, fecha);
CREATE INDEX IF NOT EXISTS libro_diario_rfc_sesion_folio_idx
  ON libro_diario (rfc, sesion_id, folio);
CREATE TABLE IF NOT EXISTS pagos_borradores (
  sesion_id TEXT PRIMARY KEY,
  usuario_ref TEXT,
  rfc TEXT,
  estado_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pagos_borradores_usuario_rfc_sesion_idx
  ON pagos_borradores (usuario_ref, rfc, sesion_id);`,
  },
];

function nowIso() {
  return new Date().toISOString();
}

/**
 * Aplica las migraciones que falten, en orden, dentro de una
 * transacción. Si la base ya existe y es vieja, aplica solo la que
 * falta; si ya está al día, no hace nada. Devuelve la versión final.
 */
function applyMigrations(db, migrations) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)'
  );
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get();
  const current = row && row.v !== null ? row.v : 0;
  const pending = migrations.filter((m) => m.version > current).sort((a, b) => a.version - b.version);
  for (const migration of pending) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        migration.version,
        nowIso()
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return migrations.reduce((max, m) => Math.max(max, m.version), current);
}

/** Pragmas de durabilidad (§5): WAL + synchronous NORMAL. */
function applyPragmas(db) {
  db.exec('PRAGMA journal_mode=WAL');
  db.exec('PRAGMA synchronous=NORMAL');
  db.exec('PRAGMA foreign_keys=ON');
}

/** Abre el catálogo sobre un driver ya abierto. */
function openCatalog(db) {
  applyPragmas(db);
  const version = applyMigrations(db, CATALOG_MIGRATIONS);
  return {
    version,
    close: () => db.close(),

    listContadores() {
      return db.prepare('SELECT id, nombre, pin_hash, created_at FROM contadores ORDER BY created_at').all();
    },
    getContador(id) {
      return db.prepare('SELECT id, nombre, pin_hash, created_at FROM contadores WHERE id = ?').get(id) || null;
    },
    createContador({ nombre, pinHash = null }) {
      const id = randomUUID();
      const createdAt = nowIso();
      db.prepare('INSERT INTO contadores (id, nombre, pin_hash, created_at) VALUES (?, ?, ?, ?)').run(
        id, nombre, pinHash, createdAt
      );
      return { id, nombre, pin_hash: pinHash, created_at: createdAt };
    },
    listRfcs(contadorId) {
      return db.prepare(
        'SELECT contador_id, rfc, razon_social, created_at FROM rfcs_por_contador WHERE contador_id = ? ORDER BY rfc'
      ).all(contadorId);
    },
    createRfc(contadorId, { rfc, razonSocial }) {
      const createdAt = nowIso();
      db.prepare(
        'INSERT INTO rfcs_por_contador (contador_id, rfc, razon_social, created_at) VALUES (?, ?, ?, ?)'
      ).run(contadorId, rfc, razonSocial, createdAt);
      return { contador_id: contadorId, rfc, razon_social: razonSocial, created_at: createdAt };
    },
    getActiveSession(contadorId) {
      return db.prepare(
        'SELECT contador_id, rfc, sesion_id, updated_at FROM sesion_activa WHERE contador_id = ?'
      ).get(contadorId) || null;
    },
    setActiveSession({ contadorId, rfc, sesionId }) {
      const updatedAt = nowIso();
      db.prepare(
        `INSERT INTO sesion_activa (contador_id, rfc, sesion_id, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(contador_id) DO UPDATE SET rfc = excluded.rfc, sesion_id = excluded.sesion_id, updated_at = excluded.updated_at`
      ).run(contadorId, rfc, sesionId, updatedAt);
      return { contador_id: contadorId, rfc, sesion_id: sesionId, updated_at: updatedAt };
    },
    clearActiveSession(contadorId) {
      db.prepare('DELETE FROM sesion_activa WHERE contador_id = ?').run(contadorId);
    },
    saveViewState({ contadorId, rfc, sesionId, vista }) {
      const updatedAt = nowIso();
      const vistaJson = JSON.stringify(vista);
      db.prepare(
        `INSERT INTO estado_vista (contador_id, rfc, sesion_id, vista_json, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(contador_id, rfc, sesion_id) DO UPDATE SET vista_json = excluded.vista_json, updated_at = excluded.updated_at`
      ).run(contadorId, rfc, sesionId, vistaJson, updatedAt);
      return { contador_id: contadorId, rfc, sesion_id: sesionId, vista_json: vistaJson, updated_at: updatedAt };
    },
    getViewState({ contadorId, rfc, sesionId }) {
      const row = db.prepare(
        'SELECT vista_json FROM estado_vista WHERE contador_id = ? AND rfc = ? AND sesion_id = ?'
      ).get(contadorId, rfc, sesionId);
      if (!row) return null;
      try {
        return JSON.parse(row.vista_json);
      } catch {
        return null;
      }
    },
  };
}

/** Abre la base por RFC sobre un driver ya abierto. */
function openRfcDb(db) {
  applyPragmas(db);
  const version = applyMigrations(db, RFC_MIGRATIONS);
  return {
    version,
    close: () => db.close(),

    createSesion({ usuarioRef, rfc, nombre, periodo, clasificacion = null, tipo = 'sesion', descripcion = null }) {
      const id = randomUUID();
      const createdAt = nowIso();
      db.prepare(
        `INSERT INTO sesiones (id, usuario_ref, rfc, tipo, nombre, periodo, clasificacion, descripcion, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, usuarioRef, rfc, tipo, nombre, periodo, clasificacion, descripcion, createdAt);
      return { id, usuario_ref: usuarioRef, rfc, tipo, nombre, periodo, clasificacion, descripcion, created_at: createdAt };
    },
    listSesiones(usuarioRef, rfc) {
      return db.prepare(
        'SELECT id, usuario_ref, rfc, tipo, nombre, periodo, clasificacion, descripcion, created_at FROM sesiones WHERE usuario_ref = ? AND rfc = ? ORDER BY created_at'
      ).all(usuarioRef, rfc);
    },
    getSesion(id) {
      return db.prepare(
        'SELECT id, usuario_ref, rfc, tipo, nombre, periodo, clasificacion, descripcion, created_at FROM sesiones WHERE id = ?'
      ).get(id) || null;
    },
    ensureEmpresa({ rfc, razonSocial }) {
      db.prepare(
        `INSERT INTO empresas (rfc, razon_social) VALUES (?, ?)
         ON CONFLICT(rfc) DO UPDATE SET razon_social = excluded.razon_social`
      ).run(rfc, razonSocial);
      return { rfc, razon_social: razonSocial };
    },
    insertCfdi(row) {
      db.prepare(
        `INSERT INTO cfdis (uuid, rfc, tipo, estado, version, fecha, fecha_timbrado, serie_folio, emisor_rfc, receptor_rfc, subtotal, descuento, impuestos_trasladados, impuestos_retenidos, total, sesion_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        row.uuid, row.rfc, row.tipo ?? null, row.estado ?? null, row.version ?? null,
        row.fecha ?? null, row.fecha_timbrado ?? null, row.serie_folio ?? null,
        row.emisor_rfc ?? null, row.receptor_rfc ?? null, row.subtotal ?? null,
        row.descuento ?? null, row.impuestos_trasladados ?? null,
        row.impuestos_retenidos ?? null, row.total ?? null, row.sesion_id
      );
      return row.uuid;
    },
    listCfdis(rfc, sesionId) {
      return db.prepare(
        'SELECT uuid, rfc, tipo, estado, version, fecha, fecha_timbrado, serie_folio, emisor_rfc, receptor_rfc, subtotal, descuento, impuestos_trasladados, impuestos_retenidos, total, sesion_id FROM cfdis WHERE rfc = ? AND sesion_id = ? ORDER BY fecha'
      ).all(rfc, sesionId);
    },
    // Autoguardado (§6): cada cambio hace commit local inmediato
    // (el driver síncrono confirma cada sentencia) y el borrador es
    // una fila por sesión: el segundo guardado actualiza, nunca duplica.
    saveDraft({ usuarioRef, rfc, sesionId, estado }) {
      const updatedAt = nowIso();
      const estadoJson = JSON.stringify(estado);
      db.prepare(
        `INSERT INTO pagos_borradores (sesion_id, usuario_ref, rfc, estado_json, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(sesion_id) DO UPDATE SET estado_json = excluded.estado_json, updated_at = excluded.updated_at`
      ).run(sesionId, usuarioRef, rfc, estadoJson, updatedAt);
      return { sesion_id: sesionId, usuario_ref: usuarioRef, rfc, estado_json: estadoJson, updated_at: updatedAt };
    },
    getDraft(sesionId) {
      const row = db.prepare('SELECT estado_json FROM pagos_borradores WHERE sesion_id = ?').get(sesionId);
      if (!row) return null;
      try {
        return JSON.parse(row.estado_json);
      } catch {
        return null;
      }
    },
  };
}

export { SCHEMA_VERSION, CATALOG_MIGRATIONS, RFC_MIGRATIONS, applyMigrations, applyPragmas, openCatalog, openRfcDb };
