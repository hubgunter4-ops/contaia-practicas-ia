// ContaIA Escritorio · Bloque 62: almacén local cifrado.
//
// Todo lo que la app guarda en disco y es sensible vive aquí: la
// llave de licencia y su caché de validación. El contenido se cifra
// con AES-256-GCM (node:crypto) y la llave de datos (32 bytes
// aleatorios) se guarda protegida por Electron safeStorage (DPAPI en
// Windows, Keychain en macOS, libsecret/kwallet en Linux): ni la
// llave de datos ni los datos quedan en texto plano en disco.
//
// Archivos (en userData, con permiso 0600):
// - secure-store.key: la llave de datos, cifrada con safeStorage.
// - secure-store.json: el contenido, cifrado con AES-256-GCM
//   ({ iv, tag, data } en base64).
//
// Si safeStorage no está disponible (Linux sin libsecret), el almacén
// queda no disponible: la licencia no se guarda y la app revalida en
// línea en cada arranque (electron/license.js). Nunca se cae a guardar
// secretos en texto plano.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const SECURE_STORE_KEY_FILE = "secure-store.key";
export const SECURE_STORE_DATA_FILE = "secure-store.json";

function writePrivate(filePath, contents) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, contents, { mode: 0o600 });
}

export function createSecureStore({ safeStorage, dir, logger = () => {} }) {
  const keyPath = path.join(dir, SECURE_STORE_KEY_FILE);
  const dataPath = path.join(dir, SECURE_STORE_DATA_FILE);

  function encryptionAvailable() {
    try {
      return safeStorage?.isEncryptionAvailable?.() === true;
    } catch {
      return false;
    }
  }

  function loadDataKey() {
    if (!encryptionAvailable()) return null;
    try {
      if (existsSync(keyPath)) {
        const decrypted = safeStorage.decryptString(readFileSync(keyPath));
        const key = Buffer.from(decrypted, "base64");
        if (key.length === 32) return key;
        logger("La llave del almacén seguro es inválida; se genera una nueva.");
      }
    } catch (error) {
      logger(`No se pudo leer la llave del almacén seguro: ${error?.message ?? error}`);
    }
    try {
      const key = randomBytes(32);
      const encrypted = safeStorage.encryptString(key.toString("base64"));
      if (!encrypted || encrypted.length === 0) return null;
      writePrivate(keyPath, encrypted);
      return key;
    } catch (error) {
      logger(`No se pudo guardar la llave del almacén seguro: ${error?.message ?? error}`);
      return null;
    }
  }

  function readAll() {
    const key = loadDataKey();
    if (!key) return null;
    let raw;
    try {
      raw = JSON.parse(readFileSync(dataPath, "utf8"));
    } catch {
      return {};
    }
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(raw.iv, "base64"));
      decipher.setAuthTag(Buffer.from(raw.tag, "base64"));
      const plain = Buffer.concat([decipher.update(Buffer.from(raw.data, "base64")), decipher.final()]);
      const parsed = JSON.parse(plain.toString("utf8"));
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) {
      logger(`El almacén seguro está corrupto o fue manipulado: ${error?.message ?? error}`);
      return {};
    }
  }

  function writeAll(values) {
    const key = loadDataKey();
    if (!key) return false;
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(values), "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    writePrivate(dataPath, JSON.stringify({
      iv: iv.toString("base64"),
      tag: tag.toString("base64"),
      data: encrypted.toString("base64"),
    }));
    return true;
  }

  return {
    isAvailable() {
      return encryptionAvailable();
    },
    get(name) {
      const all = readAll();
      if (all === null) return { ok: false, value: undefined };
      return { ok: true, value: all[name] };
    },
    set(name, value) {
      const all = readAll();
      if (all === null) return false;
      all[name] = value;
      return writeAll(all);
    },
    remove(name) {
      const all = readAll();
      if (all === null) return false;
      delete all[name];
      return writeAll(all);
    },
    clear() {
      return writeAll({});
    },
  };
}
