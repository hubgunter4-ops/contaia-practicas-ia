// ContaIA Escritorio · Bloque 63: puerta de firma para el paquete MSIX.
//
// Windows no instala un .msix sin firmar: el build MSIX debe fallar
// aquí —antes de empaquetar— si no hay firma configurada, y nunca
// producir un MSIX sin firmar en silencio. Reutiliza
// resolveWindowsSigning (Bloque 62): certificado .pfx por variables
// de entorno o Azure Artifact Signing. En CI se ejecuta después de
// los pasos que preparan la firma (ver desktop-release.yml).

import { resolveWindowsSigning } from "./signing.js";
import { existsSync } from "node:fs";

const signing = resolveWindowsSigning(process.env, { exists: existsSync });
// --quiet: solo el código de salida (para que el workflow decida sin
// ruido: en beta sin firma el paso se omite con su propio aviso).
const quiet = process.argv.includes("--quiet");
if (signing.mode === "none") {
  if (!quiet) {
    console.error(
      `[contaia-desktop] MSIX sin firma: ${signing.reason ?? "sin certificado configurado."} ` +
        "Configura WIN_CSC_LINK + CSC_KEY_PASSWORD o Azure Artifact Signing.",
    );
  }
  process.exit(1);
}
if (!quiet) console.log(`[contaia-desktop] Firma MSIX: modo ${signing.mode}.`);
