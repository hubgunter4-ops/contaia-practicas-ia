import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

test("Bloque 49: la hoja principal lleva versión en la fuente como respaldo", () => {
  // /src/styles.css se sirve con max-age=14400 (4 h). Sin versión en la URL,
  // quien visitó el sitio recientemente sigue viendo el CSS viejo hasta 4 h,
  // como pasó con el arreglo de contraste del Bloque 48: el CSS nuevo estaba
  // en producción pero el navegador cargaba la copia vieja sin la regla.
  // Desde el Bloque 51 la versión canónica la pone el build en dist/
  // (ASSET_VERSION); la fuente conserva su ?v= como respaldo por si
  // public/ se sirviera sin pasar por el build. El valor canónico en dist/
  // se verifica en tests/block51-asset-version.test.js.
  const match = index.match(/href="\/src\/styles\.css\?v=(\d+)"/);
  assert.ok(match, "styles.css debe llevar ?v=N en public/index.html");
  assert.ok(Number(match[1]) >= 48, "la versión de respaldo debe ser al menos la del Bloque 48");
  // La versión debe apuntar al archivo que trae el arreglo del Bloque 48.
  assert.match(styles, /\.public-tool-feature \.public-secondary-cta \{[^}]*color:\s*#123b43/i);
});
