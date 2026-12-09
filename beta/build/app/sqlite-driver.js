// ContaIA · Driver SQLite de producción del .exe (Fase 2).
//
// better-sqlite3 es el motor que marca la definición (§5) para
// Electron. Es una dependencia nativa de PRODUCCIÓN (package.json,
// decisión 2026-12-09): `npm ci` la instala y electron-builder la
// empaqueta con el .exe (lista `files` + `asarUnpack` del .node en
// electron-builder.beta.yml). Es v13, N-API: el prebuild que trae el
// paquete carga bajo Node 24 y bajo Electron 45 sin rebuild
// (npmRebuild: false en la config, gypfile: false en el paquete).
// El navegador nunca importa este módulo, así que la dependencia no
// afecta al build web de Vercel (solo engorda el `npm ci` con el
// prebuild, sin compilar nada).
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
      'better-sqlite3 no está disponible en el paquete instalado. Reinstala el .exe desde la beta vigente: el driver viaja empaquetado con el instalador.'
    );
  }
  return new Database(dbPath);
}

export { openBetterSqliteDb };
