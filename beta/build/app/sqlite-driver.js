// ContaIA · Driver SQLite de producción del .exe (Fase 2).
//
// better-sqlite3 es el motor que marca la definición (§5) para
// Electron. Es una dependencia nativa: NO se añade al package.json
// del repo (igual que electron en la Fase 1, para no engordar el
// `npm install` de los despliegues de Vercel ni romper el build web).
// En la máquina Windows del primer build hay que instalarla con:
//   npm install -D better-sqlite3
// (y electron con `npm install -D electron`, como ya avisó la Fase 1).
//
// La importación es dinámica y solo ocurre cuando se abre una base:
// importar este módulo nunca carga el driver, así que el proceso
// principal puede arrancar y mostrar el error con instrucciones si
// la dependencia falta.

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/**
 * Abre una base SQLite con better-sqlite3. El objeto devuelto cumple
 * la interfaz que pide local-db.js: exec(sql), prepare(sql) ->
 * { run, get, all } y close(). Lanza un error claro si la
 * dependencia no está instalada.
 */
async function openBetterSqliteDb(dbPath) {
  let Database;
  try {
    Database = require('better-sqlite3');
  } catch {
    throw new Error(
      'better-sqlite3 no está instalado. En la máquina Windows del build, ejecuta: npm install -D better-sqlite3'
    );
  }
  return new Database(dbPath);
}

export { openBetterSqliteDb };
