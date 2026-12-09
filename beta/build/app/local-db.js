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
//
// Fase 4 — sync híbrido: cada escritura del store deja además un
// registro en `sync_cola` (migración v2), en la misma transacción
// que el dato. El catálogo lleva el token de sync del contador
// (migración v2, `sync_token`), que emite el servidor al vincular
// el contador; sin él, el cliente de sync no hace peticiones.

import { randomUUID } from 'node:crypto';

// Fase 4: versión 2 — cola de sync en la base por RFC y token de
// sync en el catálogo.
const SCHEMA_VERSION = 2;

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
  {
    // Fase 4 — el token de sync del contador. Lo emite el servidor
    // al vincular el contador; mientras no exista, el cliente de
    // sync no hace ninguna petición (estado 'sin-token'). Es un
    // token opaco del servidor, no la clave maestra: nunca se
    // guarda, se registra ni se usa otra clave aquí.
    version: 2,
    sql: `ALTER TABLE contadores ADD COLUMN sync_token TEXT;`,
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
  {
    // Fase 4 (4.1) — cola de cambios local. Cada escritura local
    // deja un registro con su updated_at; la cola es lo único que
    // lee el cliente de sync. El UNIQUE (tabla, fila_id) hace que
    // una fila que cambia dos veces deje un solo registro, con la
    // versión más nueva: subir todo cada vez saturaría la red.
    version: 2,
    sql: `
CREATE TABLE IF NOT EXISTS sync_cola (
  id TEXT PRIMARY KEY,
  tabla TEXT NOT NULL,
  fila_id TEXT NOT NULL,
  operacion TEXT NOT NULL DEFAULT 'upsert',
  usuario_ref TEXT NOT NULL,
  rfc TEXT NOT NULL,
  sesion_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'pendiente',
  intentos INTEGER NOT NULL DEFAULT 0,
  ultimo_error TEXT,
  UNIQUE (tabla, fila_id)
);
CREATE INDEX IF NOT EXISTS sync_cola_pendientes_idx ON sync_cola (estado, updated_at);
CREATE INDEX IF NOT EXISTS sync_cola_sesion_idx ON sync_cola (usuario_ref, rfc, sesion_id);`,
  },
];

function nowIso() {
  return new Date().toISOString();
}

/**
 * Ejecuta fn dentro de una transacción: si algo falla, no queda ni
 * el dato ni su registro en la cola. Así "cada cambio local deja
 * un registro" (Fase 4, 4.1) es atómico, no dos escrituras sueltas.
 */
function enTransaccion(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const resultado = fn();
    db.exec('COMMIT');
    return resultado;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Si el rollback falla, la base ya está en un estado que no
      // se puede asegurar: se propaga el error original.
    }
    throw error;
  }
}

/**
 * Deja un registro en la cola de sync (Fase 4, 4.1). Si la fila ya
 * tenía un registro pendiente, se actualiza con la versión más
 * nueva: la cola nunca guarda dos versiones de la misma fila.
 */
function encolar(db, { tabla, filaId, usuarioRef, rfc, sesionId, payload }) {
  const id = `${tabla}:${filaId}`;
  const updatedAt = nowIso();
  const payloadJson = JSON.stringify(payload);
  db.prepare(
    `INSERT INTO sync_cola (id, tabla, fila_id, operacion, usuario_ref, rfc, sesion_id, payload_json, updated_at, estado, intentos, ultimo_error)
     VALUES (?, ?, ?, 'upsert', ?, ?, ?, ?, ?, 'pendiente', 0, NULL)
     ON CONFLICT(tabla, fila_id) DO UPDATE SET
       payload_json = excluded.payload_json,
       updated_at = excluded.updated_at,
       estado = 'pendiente',
       intentos = 0,
       ultimo_error = NULL`
  ).run(id, tabla, filaId, usuarioRef, rfc, sesionId, payloadJson, updatedAt);
  return { id, tabla, fila_id: filaId, updated_at: updatedAt };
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
    // Fase 4 — token de sync del contador (migración v2 del
    // catálogo). Lo emite el servidor al vincular el contador;
    // mientras sea null, el cliente de sync no hace ninguna
    // petición. Es opaco y nunca se registra en ningún log.
    getSyncToken(contadorId) {
      const row = db.prepare('SELECT sync_token FROM contadores WHERE id = ?').get(contadorId);
      return row && typeof row.sync_token === 'string' && row.sync_token !== '' ? row.sync_token : null;
    },
    setSyncToken(contadorId, token) {
      const valor = typeof token === 'string' && token !== '' ? token : null;
      db.prepare('UPDATE contadores SET sync_token = ? WHERE id = ?').run(valor, contadorId);
      return valor;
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
      const fila = { id, usuario_ref: usuarioRef, rfc, tipo, nombre, periodo, clasificacion, descripcion, created_at: createdAt };
      // Fase 4 (4.1): la sesión y su registro en la cola se
      // escriben en la misma transacción.
      enTransaccion(db, () => {
        db.prepare(
          `INSERT INTO sesiones (id, usuario_ref, rfc, tipo, nombre, periodo, clasificacion, descripcion, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(id, usuarioRef, rfc, tipo, nombre, periodo, clasificacion, descripcion, createdAt);
        encolar(db, { tabla: 'sesiones', filaId: id, usuarioRef, rfc, sesionId: id, payload: fila });
      });
      return fila;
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
    ensureEmpresa({ rfc, razonSocial, usuarioRef = null, sesionId = null }) {
      // Fase 4 (4.1): la empresa y su registro en la cola van en
      // la misma transacción. La empresa solo se encola cuando se
      // conoce su ámbito (contador + RFC + sesión): sin ámbito, el
      // cliente no podría subirla sin leer fuera de la sesión
      // activa, así que no deja registro en la cola.
      enTransaccion(db, () => {
        db.prepare(
          `INSERT INTO empresas (rfc, razon_social) VALUES (?, ?)
           ON CONFLICT(rfc) DO UPDATE SET razon_social = excluded.razon_social`
        ).run(rfc, razonSocial);
        if (usuarioRef && sesionId) {
          encolar(db, {
            tabla: 'empresas',
            filaId: rfc,
            usuarioRef,
            rfc,
            sesionId,
            payload: { rfc, razon_social: razonSocial },
          });
        }
      });
      return { rfc, razon_social: razonSocial };
    },
    insertCfdi(row) {
      // Fase 4 (4.1): el CFDI y su registro en la cola van en la
      // misma transacción. El CFDI no tiene ruta de subida por fila
      // (entra por la ingesta ZIP), pero queda encolado con su
      // updated_at y deduplicado por UUID. El ámbito (contador) se
      // deriva de la sesión a la que pertenece el CFDI; si la
      // sesión no existe, el CFDI queda huérfano y no se encola,
      // porque el cliente no puede subirlo sin ámbito.
      enTransaccion(db, () => {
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
        const sesion = db.prepare('SELECT usuario_ref FROM sesiones WHERE id = ?').get(row.sesion_id);
        if (sesion && sesion.usuario_ref) {
          encolar(db, {
            tabla: 'cfdis',
            filaId: row.uuid,
            usuarioRef: sesion.usuario_ref,
            rfc: row.rfc,
            sesionId: row.sesion_id,
            payload: { ...row },
          });
        }
      });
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
      const fila = { sesion_id: sesionId, usuario_ref: usuarioRef, rfc, estado_json: estadoJson, updated_at: updatedAt };
      // Fase 4 (4.1): el borrador y su registro en la cola van en
      // la misma transacción. El UNIQUE (tabla, fila_id) de la cola
      // hace que el segundo guardado actualice el registro, nunca
      // duplique: el borrador viaja una sola vez, con su versión
      // más nueva.
      enTransaccion(db, () => {
        db.prepare(
          `INSERT INTO pagos_borradores (sesion_id, usuario_ref, rfc, estado_json, updated_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(sesion_id) DO UPDATE SET estado_json = excluded.estado_json, updated_at = excluded.updated_at`
        ).run(sesionId, usuarioRef, rfc, estadoJson, updatedAt);
        encolar(db, {
          tabla: 'pagos_borradores',
          filaId: sesionId,
          usuarioRef,
          rfc,
          sesionId,
          payload: { rfc, sesion_id: sesionId, estado },
        });
      });
      return fila;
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

    // --- Cola de sync (Fase 4) ------------------------------------
    // Todas las lecturas van con el ámbito completo (contador +
    // RFC + sesión): el cliente de sync nunca ve entradas de otra
    // sesión, y una pregunta de Nora o una vista tampoco llegan a
    // la cola por otro camino (la cola no se expone al renderer).
    listSyncPendientes({ usuarioRef, rfc, sesionId }) {
      return db.prepare(
        `SELECT id, tabla, fila_id, operacion, usuario_ref, rfc, sesion_id, payload_json, updated_at, estado, intentos, ultimo_error
         FROM sync_cola WHERE usuario_ref = ? AND rfc = ? AND sesion_id = ? AND estado = 'pendiente' ORDER BY updated_at`
      ).all(usuarioRef, rfc, sesionId);
    },
    listSyncCola({ usuarioRef, rfc, sesionId }) {
      return db.prepare(
        `SELECT id, tabla, fila_id, operacion, usuario_ref, rfc, sesion_id, payload_json, updated_at, estado, intentos, ultimo_error
         FROM sync_cola WHERE usuario_ref = ? AND rfc = ? AND sesion_id = ? ORDER BY updated_at`
      ).all(usuarioRef, rfc, sesionId);
    },
    contarSyncPendientes({ usuarioRef, rfc, sesionId }) {
      const row = db.prepare(
        "SELECT COUNT(*) AS n FROM sync_cola WHERE usuario_ref = ? AND rfc = ? AND sesion_id = ? AND estado = 'pendiente'"
      ).get(usuarioRef, rfc, sesionId);
      return row ? row.n : 0;
    },
    // Una fila enviada sale de la cola: la cola es trabajo
    // pendiente, no un historial. Si el servidor la rechaza con
    // 409 (ya existe), también sale: subirla otra vez sería un
    // duplicado.
    marcarSyncEnviados(ids) {
      if (!ids || ids.length === 0) return 0;
      let borrados = 0;
      enTransaccion(db, () => {
        for (const id of ids) {
          const resultado = db.prepare('DELETE FROM sync_cola WHERE id = ?').run(id);
          borrados += resultado.changes || 0;
        }
      });
      return borrados;
    },
    marcarSyncIntento(id) {
      db.prepare("UPDATE sync_cola SET intentos = intentos + 1 WHERE id = ? AND estado = 'pendiente'").run(id);
    },
    marcarSyncError(id, mensaje) {
      db.prepare("UPDATE sync_cola SET estado = 'error', ultimo_error = ? WHERE id = ?").run(
        typeof mensaje === 'string' ? mensaje : 'Error al subir.',
        id
      );
    },
  };
}

export { SCHEMA_VERSION, CATALOG_MIGRATIONS, RFC_MIGRATIONS, applyMigrations, applyPragmas, openCatalog, openRfcDb };
