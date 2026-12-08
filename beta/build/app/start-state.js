// ContaIA · Lógica pura de la capa de inicio del .exe (Fase 2).
//
// Sin Electron, sin SQLite y sin fs: solo reglas. Así se puede probar
// con `node --test` en cualquier máquina y la misma lógica la usan el
// proceso principal (local-db.js) y la pantalla de inicio (start.html).
//
// Reglas (definicion-capa-inicio-exe.md §3, §5 y §7; plan Fase 2):
//   - Contador -> RFC -> Sesión / Periodo -> Tablero.
//   - Nada se muestra sin sesión activa: sin sesión no hay números,
//     ni siquiera ceros inventados (la puerta de la fase).
//   - El PIN local solo separa perfiles en el mismo equipo; no es
//     login en la nube ni sustituye la FIEL.
//   - Licencia de Pruebas: RFCs 1 de 1, Usuarios 1 de 1. Al llegar al
//     límite no se deja crear y se ofrece Comprar.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import path from 'node:path';

// Patrón SAT del RFC, el mismo CHECK de la migración de Pagos
// (supabase/migrations/20261125120000_pagos.sql, empresas_rfc_formato):
// 12 caracteres persona moral (3 letras + 6 dígitos + 3 alfanuméricos)
// o 13 persona física (4 letras + 6 dígitos + 3 alfanuméricos).
// Letras: A-Z, Ñ y &.
const RFC_PATTERN = /^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$/;

// Límites de la licencia de Pruebas (pie de las capturas: RFCs 1 de 1,
// Usuarios 1 de 1). Cambian con la licencia; la Fase 3 los vuelve a
// validar en la capa (paso 3.4).
const LICENSE_LIMITS = {
  maxContadores: 1,
  maxRfcsPorContador: 1,
};

const MAX_NOMBRE_LEN = 80;

/** Normaliza un RFC (mayúsculas, sin espacios) o '' si no es texto. */
function normalizeRfc(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toUpperCase();
}

/** ¿Es un RFC válido según el patrón SAT (12 o 13 caracteres)? */
function isValidRfc(value) {
  return RFC_PATTERN.test(normalizeRfc(value));
}

/** Nombre de contador o de sesión válido: no vacío, hasta 80 caracteres. */
function isValidNombre(value) {
  return typeof value === 'string' && value.trim() !== '' && value.trim().length <= MAX_NOMBRE_LEN;
}

/** El PIN es opcional y, si se pone, son exactamente 4 dígitos. */
function isValidPin(pin) {
  return pin === null || pin === undefined || pin === '' || /^[0-9]{4}$/.test(pin);
}

/**
 * Hash de PIN con scrypt (salt aleatorio por contador).
 * Formato: `scrypt$<salt hex>$<hash hex>`. Nunca se guarda el PIN en claro.
 */
function hashPin(pin) {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 32);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

/** Verifica un PIN contra su hash; false si el hash está roto o el PIN no cuadra. */
function verifyPin(pin, storedHash) {
  try {
    if (typeof storedHash !== 'string') return false;
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    const actual = scryptSync(pin, salt, 32);
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** ¿Se puede crear otro contador con la licencia actual? */
function canCreateContador(existingCount) {
  if (existingCount >= LICENSE_LIMITS.maxContadores) {
    return { ok: false, code: 'limite-licencia', message: 'Licencia de Pruebas: 1 usuario de 1. Para crear otro contador, compra la licencia.' };
  }
  return { ok: true };
}

/** ¿Se puede crear otro RFC en este contador con la licencia actual? */
function canCreateRfc(existingCount) {
  if (existingCount >= LICENSE_LIMITS.maxRfcsPorContador) {
    return { ok: false, code: 'limite-licencia', message: 'Licencia de Pruebas: 1 RFC de 1. Para crear otro RFC, compra la licencia.' };
  }
  return { ok: true };
}

/** ¿Ya existe una sesión con ese nombre (sin distinguir mayúsculas) en la lista? */
function isSessionNameTaken(sesiones, nombre) {
  const wanted = nombre.trim().toLowerCase();
  return sesiones.some((s) => s.nombre.trim().toLowerCase() === wanted);
}

/**
 * Carpeta del contador dentro de la carpeta de datos: siempre el id
 * (uuid), nunca el nombre visible — el nombre puede llevar caracteres
 * no válidos en una ruta o repetirse entre contadores.
 */
function folderNameForContador(contadorId) {
  if (typeof contadorId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(contadorId)) {
    throw new Error('id de contador no válido para carpeta');
  }
  return contadorId;
}

/** Ruta de la base por RFC: <dataPath>/<contadorId>/<RFC>/contaia.db */
function rfcDbPath(dataPath, contadorId, rfc) {
  return path.join(dataPath, folderNameForContador(contadorId), normalizeRfc(rfc), 'contaia.db');
}

/** Ruta del catálogo (una sola vez, fuera de la DB por RFC). */
function catalogDbPath(dataPath) {
  return path.join(dataPath, 'contaia-catalogo.db');
}

/**
 * "Continuar donde quedaste": resuelve la sesión activa guardada solo
 * si el contador, el RFC y la sesión siguen existiendo. Si algo falta,
 * no hay nada que continuar (null) y se va al selector.
 */
function resolveResume({ contadores, sesionActiva }) {
  if (!sesionActiva) return null;
  const contador = contadores.find((c) => c.id === sesionActiva.contador_id);
  if (!contador) return null;
  const rfc = (contador.rfcs || []).find((r) => r.rfc === sesionActiva.rfc);
  if (!rfc) return null;
  const sesion = (rfc.sesiones || []).find((s) => s.id === sesionActiva.sesion_id);
  if (!sesion) return null;
  return { contador, rfc, sesion };
}

/**
 * Puerta de la fase: sin sesión activa no se devuelve ningún dato.
 * No ceros, no totales vacíos, no "0 registros": null, y la vista
 * muestra solo la capa de inicio.
 */
function gateSessionData(sesionActiva, datos) {
  if (!sesionActiva || !sesionActiva.sesion_id) return null;
  return datos;
}

export {
  RFC_PATTERN,
  LICENSE_LIMITS,
  MAX_NOMBRE_LEN,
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
};
