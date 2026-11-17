// ContaIA · Bloque 57: primer pintado sin texto plano y sin esconder la app.
// Cubre: boot.js marca JavaScript activo antes del primer pintado, la regla
// que oculta el texto estático solo aplica ANTES de montar (una versión sin
// el :not(.contaia-app-mounted) escondía también el <main id="contenido">
// de la app ya montada, porque comparte etiqueta e id con el respaldo
// estático) y render() marca la app como montada.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");

test("Bloque 57: boot.js se carga en <head> antes del primer pintado", () => {
  assert.match(index, /<script src="\/src\/boot\.js"><\/script>/, "falta el script de arranque en <head>");
  assert.ok(index.indexOf("/src/boot.js") < index.indexOf("</head>"), "boot.js debe estar dentro de <head>");
});

test("Bloque 57: la regla que oculta el texto estático solo aplica antes de montar", () => {
  // Sin el :not(.contaia-app-mounted), la regla escondería también el
  // contenido real de la app: renderView pinta su propio <main
  // id="contenido"> dentro de #app.
  assert.match(index, /html\.contaia-js:not\(\.contaia-app-mounted\) #app > header/, "la regla del header debe excluir la app montada");
  assert.match(index, /html\.contaia-js:not\(\.contaia-app-mounted\) #app > footer/, "la regla del footer debe excluir la app montada");
  assert.match(index, /html\.contaia-js:not\(\.contaia-app-mounted\) #app main > :not\(\.boot-skeleton\)/, "la regla del main debe excluir la app montada");
  assert.doesNotMatch(index, /html\.contaia-js #app > header,/, "la regla sin excluir la app montada escondería el contenido real");
});

test("Bloque 57: boot.js marca la clase y la retira si la app no monta", () => {
  assert.match(boot, /document\.documentElement\.classList\.add\("contaia-js"\)/, "boot.js debe añadir la clase contaia-js");
  assert.match(boot, /contaia-app-mounted/, "boot.js debe respetar la marca de app montada");
  assert.match(boot, /setTimeout\([\s\S]*?10000\)/, "boot.js debe retirar la clase a los 10 s si la app no monta");
});

test("Bloque 57: render() marca la app como montada al primer pintado", () => {
  assert.match(main, /document\.documentElement\.classList\.add\("contaia-app-mounted"\)/, "render() debe añadir la clase contaia-app-mounted");
});
