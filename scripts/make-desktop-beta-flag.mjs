// ContaIA Escritorio · Beta: enciende/apaga la bandera beta.
//
// Uso:
//   node scripts/make-desktop-beta-flag.mjs            # enciende (beta: true)
//   node scripts/make-desktop-beta-flag.mjs --off      # apaga (beta: false)
//   node scripts/make-desktop-beta-flag.mjs --assert-off  # falla si está encendida
//
// Escribe electron/beta.json (commiteado en false). Solo lo invocan
// el empaquetado beta (pack:beta / dist:beta, que lo apagan al
// terminar) y el workflow de CI para tags beta. El build de release
// nunca lo enciende: en CI, el paso de release verifica con
// --assert-off que esté apagada; si quedó encendida por un
// empaquetado beta interrumpido, el build falla en vez de empaquetar
// una beta por accidente. Para apagarla a mano: el mismo script con
// --off. CONTAIA_BETA_FLAG_PATH permite apuntar a otro archivo
// (tests).

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BETA_FLAG_OFF, BETA_FLAG_ON } from "../electron/beta.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const flagPath = process.env.CONTAIA_BETA_FLAG_PATH || path.join(repoRoot, "electron", "beta.json");
const mode = process.argv[2] || "";

if (mode === "--assert-off") {
  let on = false;
  try {
    on = JSON.parse(readFileSync(flagPath, "utf8"))?.beta === true;
  } catch {
    on = false;
  }
  if (on) {
    console.error(`[contaia-desktop] La bandera beta está encendida en ${flagPath}: un build de release no puede empaquetar una beta. Apágala con: node scripts/make-desktop-beta-flag.mjs --off`);
    process.exit(1);
  }
  console.log("[contaia-desktop] Bandera beta apagada (build de release).");
} else if (mode === "--off") {
  writeFileSync(flagPath, BETA_FLAG_OFF, "utf8");
  console.log("[contaia-desktop] Bandera beta apagada.");
} else if (mode === "") {
  writeFileSync(flagPath, BETA_FLAG_ON, "utf8");
  console.log("[contaia-desktop] Bandera beta encendida (solo compilación beta).");
} else {
  console.error("Uso: node scripts/make-desktop-beta-flag.mjs [--off | --assert-off]");
  process.exit(2);
}
