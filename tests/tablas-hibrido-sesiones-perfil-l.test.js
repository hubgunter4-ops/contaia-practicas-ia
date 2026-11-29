// Reparación L — Sesiones por perfil con v122: el desplegable bajo
// AAA010101AAA seguía ofreciendo "Prueba Paso 8" y "Prueba
// Aislamiento" (de XAXX010101000) aunque debía ofrecer ninguna.
//
// La fusión de K2 resolvía el RFC solo por clientId y
// listarSesionesPagos filtraba por pertenencia, pero el filtro
// confía en el sello `rfc` de cada entrada, y la contaminación
// histórica llevaba el sello del destino: la fusión pre-K2 escribió
// sesiones de XAXX bajo la clave AAA y las selló con
// rfc = clientId de AAA. El filtro (rfc === clientId) las dejaba
// pasar y la limpieza de la fusión también las conservaba (su rfc
// era el clientId). Solo la lista remota del RFC (autoridad del
// servidor) las delata: sus remotaId no están en la lista de AAA
// (vacía).
//
// Por eso "Q" sí era exclusiva de XAXX: Q es solo remota (nunca se
// creó por la isla) y entra al mapa únicamente por la fusión del RFC
// al que pertenece; la lista contaminada bajo AAA se escribió antes
// de que Q existiera en el servidor (o sin que una fusión
// contaminante la trajera), así que Q nunca se selló bajo AAA.
//
// Fix: la fusión suelta las locales cuyo remotaId no está en la lista
// remota de ESTE RFC. Sin remotaId se conserva (local sin migrar, el
// servidor no puede atestiguarla). La purga solo corre con fetch
// exitoso (el call site no fusiona si !remotas.ok), así que un fallo
// de red no borra nada.

import test from "node:test";
import assert from "node:assert/strict";
import { resetTablasHibridoWorkspace, tablasHibridoState, listarSesionesPagos } from "../src/tablas-hibrido/workspace.js";
import { fusionarSesionesPagosRemotas } from "../src/tablas-hibrido/pagos-borrador-remoto.js";

const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
// Ids remotos del servidor (UUID): las dos sesiones de XAXX y Q.
const R_PASO8 = "11111111-1111-4111-8111-111111111111";
const R_AISLAMIENTO = "22222222-2222-4222-8222-222222222222";
const R_Q = "33333333-3333-4333-8333-333333333333";

function limpiar() {
  resetTablasHibridoWorkspace();
}

// --- R-L2a. Contaminación histórica bajo AAA: la fusión la suelta ---

test("sesiones L: la fusión suelta las sesiones cuyo remotaId no está en la lista remota del RFC", () => {
  // Mapa contaminado bajo AAA: las dos sesiones de XAXX selladas con
  // el clientId de AAA por la fusión pre-K2.
  const localesAAA = [
    { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_A.id, tipo: "sesion", remotaId: R_PASO8 },
    { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_A.id, tipo: "sesion", remotaId: R_AISLAMIENTO },
  ];
  const fusionadas = fusionarSesionesPagosRemotas(localesAAA, [], PERFIL_A.id);
  assert.deepEqual(fusionadas, [], "bajo AAA (sin sesiones remotas) la contaminación debe desaparecer");
  assert.deepEqual(localesAAA.map((s) => s.nombre), ["Prueba Paso 8", "Prueba Aislamiento"], "no muta la lista local");
  limpiar();
  tablasHibridoState.clientId = PERFIL_A.id;
  // El mapa que guarda la isla tras la fusión (la fusión corre en el
  // montaje y al cambiar de perfil) ya no las tiene: el desplegable
  // lee ese mapa y no debe ofrecer sesiones de XAXX.
  tablasHibridoState.pagosSesiones = { [PERFIL_A.id]: [...fusionadas] };
  assert.deepEqual(
    listarSesionesPagos().map((sesion) => sesion.nombre),
    [],
    "el desplegable bajo AAA no debe ofrecer sesiones de XAXX",
  );
  limpiar();
});

// --- R-L2b. Control: bajo XAXX la fusión conserva y añade Q ---

test("sesiones L: bajo XAXX la fusión conserva las locales y añade la remota Q", () => {
  const localesX = [
    { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: R_PASO8 },
    { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_X.id, tipo: "sesion", remotaId: R_AISLAMIENTO },
  ];
  const remotasX = [
    { id: R_PASO8, nombre: "Prueba Paso 8", tipo: "sesion", rfc: RFC_X },
    { id: R_AISLAMIENTO, nombre: "Prueba Aislamiento", tipo: "sesion", rfc: RFC_X },
    { id: R_Q, nombre: "Q", tipo: "sesion", rfc: RFC_X },
  ];
  const fusionadas = fusionarSesionesPagosRemotas(localesX, remotasX, PERFIL_X.id);
  assert.deepEqual(
    fusionadas.map((sesion) => sesion.nombre),
    ["Prueba Paso 8", "Prueba Aislamiento", "Q"],
    "bajo XAXX deben estar las tres sesiones",
  );
  limpiar();
  tablasHibridoState.clientId = PERFIL_X.id;
  tablasHibridoState.pagosSesiones = { [PERFIL_X.id]: [...fusionadas] };
  assert.deepEqual(
    listarSesionesPagos().map((sesion) => sesion.nombre),
    ["Prueba Paso 8", "Prueba Aislamiento", "Q"],
  );
  limpiar();
});

// --- Salvaguarda: una local sin remotaId no se suelta ---

test("sesiones L: la fusión conserva la local sin remotaId aunque la lista remota esté vacía", () => {
  const locales = [
    { id: "sesion-9", nombre: "Local pendiente", rfc: PERFIL_A.id, tipo: "sesion" },
  ];
  const fusionadas = fusionarSesionesPagosRemotas(locales, [], PERFIL_A.id);
  assert.deepEqual(
    fusionadas.map((sesion) => sesion.nombre),
    ["Local pendiente"],
    "una local sin migrar no puede atestiguarla el servidor y se conserva",
  );
});
