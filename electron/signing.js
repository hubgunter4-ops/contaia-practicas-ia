// ContaIA Escritorio · Bloque 62: firma de código para Windows.
//
// Decide cómo se firma el instalador a partir de variables de entorno
// (secretos de GitHub en CI, nunca hardcodeados). Módulo puro para
// poder probarlo en Node sin certificado.
//
// Modos (en orden de preferencia):
// - "azure": Microsoft Trusted Signing (firma en la nube de Microsoft,
//   ~9,99 USD/mes por cuenta). electron-builder 26 lo soporta de forma
//   nativa con win.azureSignOptions { endpoint, codeSigningAccountName,
//   certificateProfileName } y las credenciales de Azure Identity por
//   variables (AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET).
//   El workflow instala el módulo PowerShell TrustedSigning y pasa la
//   configuración con --config.
// - "file": certificado .pfx clásico (OV o EV) con WIN_CSC_LINK (o
//   CSC_LINK) y CSC_KEY_PASSWORD; electron-builder lo lee de forma
//   nativa. El workflow decodifica el secreto WIN_CERT_PFX_B64 a un
//   archivo temporal.
// - "none": sin firma; el instalador se construye igual, pero Windows
//   SmartScreen mostrará la advertencia de editor desconocido.
//
// Límite honesto (verificado en 2026, BLOCK62.md): desde 2024, ni OV
// ni EV saltan SmartScreen de inmediato; ambas construyen reputación
// con las descargas. EV ya no compra confianza instantánea.

export const AZURE_SIGNING_ENV = Object.freeze({
  endpoint: "AZURE_TRUSTED_SIGNING_ENDPOINT",
  accountName: "AZURE_TRUSTED_SIGNING_ACCOUNT",
  profileName: "AZURE_TRUSTED_SIGNING_PROFILE",
  tenantId: "AZURE_TENANT_ID",
  clientId: "AZURE_CLIENT_ID",
  clientSecret: "AZURE_CLIENT_SECRET",
});

export const FILE_SIGNING_ENV = Object.freeze({
  certificateLink: "WIN_CSC_LINK",
  certificateLinkAlt: "CSC_LINK",
  password: "CSC_KEY_PASSWORD",
});

function envValue(env, name) {
  const value = env?.[name];
  return typeof value === "string" ? value.trim() : "";
}

export function resolveWindowsSigning(env = process.env, { exists = () => false } = {}) {
  const azureEndpoint = envValue(env, AZURE_SIGNING_ENV.endpoint);
  const azureAccount = envValue(env, AZURE_SIGNING_ENV.accountName);
  const azureProfile = envValue(env, AZURE_SIGNING_ENV.profileName);
  const azureTenant = envValue(env, AZURE_SIGNING_ENV.tenantId);
  const azureClient = envValue(env, AZURE_SIGNING_ENV.clientId);
  const azureSecret = envValue(env, AZURE_SIGNING_ENV.clientSecret);
  const azureConfigured = [azureEndpoint, azureAccount, azureProfile, azureTenant, azureClient, azureSecret].every(Boolean);
  const azurePartial = [azureEndpoint, azureAccount, azureProfile, azureTenant, azureClient, azureSecret].some(Boolean);
  if (azureConfigured) {
    return {
      mode: "azure",
      endpoint: azureEndpoint,
      codeSigningAccountName: azureAccount,
      certificateProfileName: azureProfile,
      publisherName: "ContaIA",
    };
  }

  const certificateLink = envValue(env, FILE_SIGNING_ENV.certificateLink) || envValue(env, FILE_SIGNING_ENV.certificateLinkAlt);
  const certificatePassword = envValue(env, FILE_SIGNING_ENV.password);
  if (certificateLink || certificatePassword) {
    if (!certificateLink) {
      return { mode: "none", reason: "Falta WIN_CSC_LINK (ruta al certificado .pfx)." };
    }
    if (!certificatePassword) {
      return { mode: "none", reason: "Falta CSC_KEY_PASSWORD (contraseña del certificado .pfx)." };
    }
    let existsOnDisk = false;
    try {
      existsOnDisk = exists(certificateLink);
    } catch {
      existsOnDisk = false;
    }
    if (!existsOnDisk) {
      return { mode: "none", reason: `El certificado de WIN_CSC_LINK no existe: ${certificateLink}.` };
    }
    return { mode: "file", certificateLink, hasPassword: true };
  }
  if (azurePartial) {
    return { mode: "none", reason: "La firma de Azure Trusted Signing está incompleta: faltan variables AZURE_TRUSTED_SIGNING_* o credenciales de Azure." };
  }
  return { mode: "none", reason: "Sin certificado configurado: el instalador de Windows se construye sin firmar." };
}

// Fragmento de configuración de electron-builder para el modo Azure
// (se pasa al empaquetado con --config). El modo "file" no necesita
// fragmento: electron-builder lee WIN_CSC_LINK/CSC_KEY_PASSWORD.
export function windowsSigningConfigFragment(signing) {
  if (!signing || signing.mode !== "azure") return null;
  return {
    win: {
      azureSignOptions: {
        endpoint: signing.endpoint,
        codeSigningAccountName: signing.codeSigningAccountName,
        certificateProfileName: signing.certificateProfileName,
        publisherName: signing.publisherName,
        fileDigest: "SHA256",
        timestampDigest: "SHA256",
      },
    },
  };
}
