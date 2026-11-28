// Reparación H (Nora cita el UUID como RFC) — Paso 8, re-verificación
// con v112.
//
// En vivo Nora citaba el RFC como el UUID interno
// "9aea21fd-57ae-4400-a5db-11e8b3823deb" en lugar de XAXX010101000.
// Causa: `buildPagosContextForNora` (src/main.js) pasaba tal cual
// `sesion.rfc` al contexto, y el `rfc` guardado en una sesión de Pagos
// es el id del perfil fiscal (UUID), no el RFC — las sesiones se crean
// con `rfc: clientId`. El tutor local cita `pagosContext.sesion?.rfc`
// en cada respuesta, así que el UUID llegaba a la vista.
//
// El fix resuelve el RFC con `resolverRfcPagos` (el mismo que usa el
// borrador remoto para elegir el destino en el servidor): el RFC de la
// sesión cuando es válido y, si no, el del perfil. La vía remota ya
// era segura (`safeRfc` en src/tutor/server.js rechaza el UUID por los
// guiones); solo el camino local filtraba.
//
// Estos tests fijan la resolución (incluido el caso exacto en vivo) y
// el cableado en main.js.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolverRfcPagos } from "../src/tablas-hibrido/pagos-borrador-remoto.js";

const UUID_EN_VIVO = "9aea21fd-57ae-4400-a5db-11e8b3823deb";
const PERFIL_EN_VIVO = {
  id: UUID_EN_VIVO,
  rfc: "XAXX010101000",
  razonSocial: "Empresa Prueba Paso 8",
};

// ---------------------------------------------------------------------------
// resolverRfcPagos: el UUID de la sesión se resuelve al RFC del perfil
// ---------------------------------------------------------------------------

test("el caso en vivo: la sesión con el UUID del perfil resuelve a XAXX010101000", () => {
  const sesion = { rfc: UUID_EN_VIVO, nombre: "Prueba Paso 8" };
  assert.equal(
    resolverRfcPagos({ sesion, clientId: UUID_EN_VIVO, profiles: [PERFIL_EN_VIVO] }),
    "XAXX010101000",
  );
});

test("la sesión con un RFC válido lo devuelve tal cual (normalizado)", () => {
  assert.equal(
    resolverRfcPagos({ sesion: { rfc: "xaxx010101000" }, clientId: "", profiles: [] }),
    "XAXX010101000",
  );
  assert.equal(
    resolverRfcPagos({ sesion: { rfc: "  AAA010101AAA " }, clientId: "", profiles: [] }),
    "AAA010101AAA",
  );
});

test("la sesión con UUID resuelve por su propio id; sin sesión resuelve por el clientId", () => {
  const sesion = { rfc: UUID_EN_VIVO, nombre: "Prueba Paso 8" };
  const otroPerfil = { id: "11111111-2222-3333-4444-555555555555", rfc: "AAA010101AAA" };
  assert.equal(
    resolverRfcPagos({ sesion, clientId: otroPerfil.id, profiles: [PERFIL_EN_VIVO, otroPerfil] }),
    "XAXX010101000",
    "el id guardado en la sesión manda sobre el clientId",
  );
  assert.equal(
    resolverRfcPagos({ sesion: null, clientId: otroPerfil.id, profiles: [PERFIL_EN_VIVO, otroPerfil] }),
    "AAA010101AAA",
    "sin sesión, el perfil seleccionado da el RFC",
  );
});

test("sin perfil que resuelva el UUID no hay RFC (nunca el UUID)", () => {
  assert.equal(
    resolverRfcPagos({ sesion: { rfc: UUID_EN_VIVO }, clientId: "", profiles: [] }),
    "",
  );
  assert.equal(
    resolverRfcPagos({ sesion: { rfc: UUID_EN_VIVO }, clientId: UUID_EN_VIVO, profiles: [] }),
    "",
  );
  assert.equal(resolverRfcPagos({}), "");
  assert.equal(resolverRfcPagos({ sesion: null, clientId: "", profiles: [] }), "");
});

// ---------------------------------------------------------------------------
// Cableado: buildPagosContextForNora resuelve el RFC, no lo pasa en crudo
// ---------------------------------------------------------------------------

function cuerpoFuncion(mainJs, firma) {
  const start = mainJs.indexOf(firma);
  assert.notEqual(start, -1, `${firma} no existe en src/main.js`);
  const end = mainJs.indexOf("\nfunction ", start + 1);
  return mainJs.slice(start, end === -1 ? undefined : end);
}

test("cableado: main.js importa resolverRfcPagos del borrador remoto", () => {
  const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(
    mainJs,
    /import \{[^}]*resolverRfcPagos[^}]*\} from "\.\/tablas-hibrido\/pagos-borrador-remoto\.js";/,
  );
});

test("cableado: buildPagosContextForNora resuelve el RFC con el perfil seleccionado", () => {
  const mainJs = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const body = cuerpoFuncion(mainJs, "function buildPagosContextForNora(");
  assert.match(body, /resolverRfcPagos\(\{/);
  assert.match(body, /clientId: toolsWorkspace\.selectedProfileId/);
  assert.match(body, /profiles: toolsWorkspace\.profiles/);
  assert.doesNotMatch(
    body,
    /const rfc = typeof sesion\?\.rfc === "string" \? sesion\.rfc : "";/,
    "el RFC en crudo de la sesión ya no se pasa al contexto",
  );
});
