import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

test("Bloque 49: la hoja principal lleva versión para invalidar la caché tras un cambio", () => {
  // /src/styles.css se sirve con max-age=14400 (4 h). Sin versión en la URL,
  // quien visitó el sitio recientemente sigue viendo el CSS viejo hasta 4 h,
  // como pasó con el arreglo de contraste del Bloque 48: el CSS nuevo estaba
  // en producción pero el navegador cargaba la copia vieja sin la regla.
  // El HTML se sirve con max-age=0, así que la URL versionada llega en la
  // siguiente visita y es un fallo de caché en todos los niveles.
  const match = index.match(/href="\/src\/styles\.css\?v=(\d+)"/);
  assert.ok(match, "styles.css debe llevar ?v=N en public/index.html");
  assert.ok(Number(match[1]) >= 48, "la versión debe ser al menos la del Bloque 48");
  // La versión debe apuntar al archivo que trae el arreglo del Bloque 48.
  assert.match(styles, /\.public-tool-feature \.public-secondary-cta \{[^}]*color:\s*#123b43/i);
});
