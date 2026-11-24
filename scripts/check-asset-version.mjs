// Guarda de CI para ASSET_VERSION (P0-1 de la revisión de producción).
//
// El build versiona los assets servidos con `?v=<ASSET_VERSION>`
// (`scripts/build-site.js`). Si un PR cambia un módulo de `src/**/*.js`,
// una hoja de `src/**/*.css` o un bundle de `vendor/*` sin subir
// `ASSET_VERSION`, el navegador sigue pidiendo la URL vieja y el arreglo
// no llega: eso fue exactamente el "sigue igual" del PR #33, que cambió
// `src/tablas-hibrido/island.js` dejando la versión en 56.
//
// Uso en CI (ver `.github/workflows/tests.yml`, job `asset-version`):
//   node scripts/check-asset-version.mjs <base> <head>
//   - <base> y <head> son refs o SHAs; en CI son el base del PR y el head.
//   - Salida 0 cuando no hace falta subir la versión, 1 cuando sí y no se subió.
//   - Con `--changed-files <lista separada por comas>` se usa esa lista
//     en vez de `git diff`, para probar la lógica sin un repo.
//
// La función `needsBump` es pura y está cubierta por
// `tests/asset-version-guard.test.js`.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const ASSET_VERSION_PATH = "ASSET_VERSION";

// Rutas cuyo cambio exige subir ASSET_VERSION: todo lo que el build
// sirve versionado (ver `scripts/build-site.js`).
const ASSET_PATTERNS = [
  /^src\/.*\.(?:js|mjs|css)$/,
];

export function isAssetPath(path) {
  return ASSET_PATTERNS.some((pattern) => pattern.test(path));
}

export function needsBump(changedFiles) {
  const files = changedFiles.filter(Boolean);
  const assetChanged = files.some(isAssetPath);
  const versionChanged = files.includes(ASSET_VERSION_PATH);
  return assetChanged && !versionChanged;
}

export function changedFilesBetween(base, head) {
  const output = execFileSync("git", ["diff", "--name-only", `${base}...${head}`], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return output.split("\n").map((line) => line.trim()).filter(Boolean);
}

function parseArgs(argv) {
  const changedFlag = argv.indexOf("--changed-files");
  const changedFiles = changedFlag >= 0
    ? (argv[changedFlag + 1] || "").split(",").map((item) => item.trim())
    : null;
  const positional = argv.filter((arg, index) => {
    if (changedFlag >= 0 && (index === changedFlag || index === changedFlag + 1)) return false;
    return !arg.startsWith("--");
  });
  return { changedFiles, base: positional[0], head: positional[1] };
}

// Solo corre como CLI cuando se ejecuta directamente; al importarlo
// desde el test solo se usan las funciones puras de arriba.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { changedFiles, base, head } = parseArgs(process.argv.slice(2));
  const files = changedFiles ?? changedFilesBetween(base || "origin/main", head || "HEAD");

  if (needsBump(files)) {
    const assets = files.filter(isAssetPath);
    console.error("ASSET_VERSION no subió aunque cambió un asset servido:");
    for (const file of assets) console.error(`  - ${file}`);
    console.error("Sube el número de ASSET_VERSION en este mismo PR (ver scripts/build-site.js).");
    process.exit(1);
  }

  console.log("ASSET_VERSION: OK (sin cambio de asset servido, o la versión ya subió).");
}
