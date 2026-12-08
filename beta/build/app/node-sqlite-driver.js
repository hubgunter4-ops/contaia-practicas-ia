// ContaIA · Driver SQLite de pruebas / CI del .exe (Fase 2).
//
// node:sqlite (Node 24, DatabaseSync) cumple la misma interfaz que
// pide local-db.js — exec(sql), prepare(sql) -> { run, get, all } y
// close() — así los tests corren sin dependencias nativas. En
// producción el driver es better-sqlite3 (sqlite-driver.js); este
// archivo solo lo importan los tests, nunca el proceso principal.

import { DatabaseSync } from 'node:sqlite';

/** Abre una base SQLite con node:sqlite (Node 24). */
function openNodeSqliteDb(dbPath) {
  return new DatabaseSync(dbPath);
}

export { openNodeSqliteDb };
