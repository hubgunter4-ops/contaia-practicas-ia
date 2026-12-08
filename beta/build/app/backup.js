// ContaIA · Respaldo diario local de la base por RFC (Fase 2, paso 2.6).
//
// Copia contaia.db a contaia.db.<fecha>.bak en la misma carpeta del
// RFC, una vez al día como mucho, con rotación de los últimos 7 días.
// Nunca borra la base ni los datos: solo los .bak viejos. Puro fs,
// sin SQLite y sin Electron, así se prueba en cualquier máquina.

import fs from 'node:fs';
import path from 'node:path';

const BACKUP_KEEP_DAYS = 7;
const BACKUP_PREFIX = 'contaia.db.';
const BACKUP_SUFFIX = '.bak';

/** Fecha local YYYY-MM-DD (la del equipo, no UTC). */
function backupDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function backupFileName(date = new Date()) {
  return `${BACKUP_PREFIX}${backupDateString(date)}${BACKUP_SUFFIX}`;
}

/** ¿Es un archivo de respaldo diario de contaia.db? */
function isBackupFile(name) {
  return (
    name.startsWith(BACKUP_PREFIX) &&
    name.endsWith(BACKUP_SUFFIX) &&
    /^\d{4}-\d{2}-\d{2}$/.test(name.slice(BACKUP_PREFIX.length, -BACKUP_SUFFIX.length))
  );
}

/** Fecha del respaldo (YYYY-MM-DD) o null si el nombre no es un .bak diario. */
function backupDateOf(name) {
  if (!isBackupFile(name)) return null;
  return name.slice(BACKUP_PREFIX.length, -BACKUP_SUFFIX.length);
}

/**
 * Crea el respaldo del día si aún no existe. Si la base no existe,
 * no hay nada que respaldar. Devuelve { created, path, reason }.
 */
function createDailyBackup(rfcDir, now = new Date()) {
  const dbPath = path.join(rfcDir, 'contaia.db');
  if (!fs.existsSync(dbPath)) {
    return { created: false, path: null, reason: 'sin-base' };
  }
  const target = path.join(rfcDir, backupFileName(now));
  if (fs.existsSync(target)) {
    return { created: false, path: target, reason: 'ya-existe-hoy' };
  }
  fs.copyFileSync(dbPath, target);
  return { created: true, path: target, reason: null };
}

/**
 * Borra los respaldos más viejos y deja solo los últimos `keep`
 * (7 por defecto). Devuelve la lista de archivos borrados.
 */
function pruneBackups(rfcDir, keep = BACKUP_KEEP_DAYS) {
  if (!fs.existsSync(rfcDir)) return [];
  const backups = fs
    .readdirSync(rfcDir)
    .filter(isBackupFile)
    .sort((a, b) => backupDateOf(b).localeCompare(backupDateOf(a)));
  const toDelete = backups.slice(keep);
  for (const name of toDelete) {
    fs.unlinkSync(path.join(rfcDir, name));
  }
  return toDelete;
}

export {
  BACKUP_KEEP_DAYS,
  BACKUP_PREFIX,
  BACKUP_SUFFIX,
  backupDateString,
  backupFileName,
  isBackupFile,
  backupDateOf,
  createDailyBackup,
  pruneBackups,
};
