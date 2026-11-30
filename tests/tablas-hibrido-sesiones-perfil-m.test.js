// Reparación M — M3: la copia sin remotaId atestiguada bajo otro RFC no se ofrece
// En vivo v124 (2026-11-29): bajo AAA el desplegable seguia ofreciendo "Prueba
// Paso 8" y "Prueba Aislamiento". Causa: pickPagosSesion borraba el remotaId en
// cada guardado del borrador, asi que la purga de L2 (solo suelta locales CON
// remotaId ausente de la lista remota) no podia delatar las copias historicas
// escritas sin remotaId. El fix conserva el remotaId en el borrador y anade la
// senal de la homonima: una local sin remotaId cuyo nombre el servidor atestigua
// bajo otro RFC se esconde en el desplegable y se suelta en la fusion (solo con
// fetch exitoso). Nada se borra.
//
import test from "node:test";
import assert from "node:assert/strict";
import { pickPagosDraftState, saveTablasHibridoSession, loadTablasHibridoSession } from "../src/tablas-hibrido/session-persistence.js";
import { fusionarSesionesPagosRemotas } from "../src/tablas-hibrido/pagos-borrador-remoto.js";
import { resetTablasHibridoWorkspace, tablasHibridoState, listarSesionesPagos } from "../src/tablas-hibrido/workspace.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
const USUARIO = { id: "00000000-0000-0000-0000-000000000001", email: "hubgunter4@gmail.com" };
const TOKEN = "token-de-prueba";
const REMOTA_PASO8 = "11111111-1111-4111-8111-111111111111";
const REMOTA_AISLAMIENTO = "22222222-2222-4222-8222-222222222222";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

// --- M3a. El borrador conserva el remotaId ---

test("recarga M: el borrador conserva el remotaId de cada sesion", () => {
  const picked = pickPagosDraftState({
    sesion: { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_PASO8 },
    sesiones: {
      [PERFIL_X.id]: [
        { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_PASO8 },
        { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_AISLAMIENTO },
      ],
    },
    pestana: "detalle", filtro: "todas", operacionDetalle: null,
    validacionesActivas: {},
    carga: { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" },
  });
  assert.equal(picked.sesion.remotaId, REMOTA_PASO8, "la sesion activa conserva su remotaId en el borrador");
  assert.equal(picked.sesiones[PERFIL_X.id][0].remotaId, REMOTA_PASO8, "la lista conserva el remotaId de Prueba Paso 8");
  assert.equal(picked.sesiones[PERFIL_X.id][1].remotaId, REMOTA_AISLAMIENTO, "la lista conserva el remotaId de Prueba Aislamiento");
  const storage = fakeStorage();
  saveTablasHibridoSession(storage, {
    template: "pagos", columns: [], period: "2026", clientId: PERFIL_X.id, pagos: picked,
  });
  const restaurado = loadTablasHibridoSession(storage);
  assert.equal(
    restaurado.pagos.sesiones[PERFIL_X.id][0].remotaId,
    REMOTA_PASO8,
    "tras guardar y restaurar el borrador, el remotaId sigue ahi",
  );
});

// --- M3b. Contaminación SIN remotaId bajo AAA: el desplegable debe
// esconderla cuando el mismo nombre está atestiguado por el servidor
// bajo otro RFC (la entrada de XAXX lleva remotaId). La copia bajo
// AAA no lleva remotaId (la escribió la fusión pre-K2 y el borrador
// lo tira en cada guardado), así que ni el filtro K (rfc ===
// clientId, sellado como AAA) ni la purga L2 (solo con remotaId)
// la delatan. Nada se borra del servidor: solo se deja de ofrecer. ---

test("recarga M: bajo AAA el desplegable esconde la copia sin remotaId atestiguada bajo XAXX", async () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.clientId = PERFIL_A.id;
    tablasHibridoState.pagosSesiones = {
      [PERFIL_X.id]: [
        { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_PASO8 },
        { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_AISLAMIENTO },
      ],
      [PERFIL_A.id]: [
        { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_A.id, tipo: "sesion" },
        { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_A.id, tipo: "sesion" },
      ],
    };
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      [],
      "bajo AAA no debe ofrecerse ninguna sesion: las dos son copias sin remotaId de sesiones atestiguadas bajo XAXX",
    );
    // Control: bajo XAXX las propias siguen ofreciéndose (y Q, solo remota).
    tablasHibridoState.clientId = PERFIL_X.id;
    tablasHibridoState.pagosSesiones[PERFIL_X.id].push(
      { id: "33333333-3333-4333-8333-333333333333", nombre: "Q", rfc: PERFIL_X.id, tipo: "sesion", remotaId: "33333333-3333-4333-8333-333333333333" },
    );
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      ["Prueba Paso 8", "Prueba Aislamiento", "Q"],
      "bajo XAXX las sesiones propias y Q siguen ofreciéndose",
    );
    // Control: una local legítima sin remotaId y sin homónima
    // atestiguada se conserva.
    tablasHibridoState.clientId = PERFIL_A.id;
    tablasHibridoState.pagosSesiones[PERFIL_A.id] = [
      { id: "sesion-9", nombre: "Cobranza enero", rfc: PERFIL_A.id, tipo: "sesion" },
    ];
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      ["Cobranza enero"],
      "una local legitima sin remotaId y sin homonima atestiguada se conserva",
    );
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- M3c. La fusión debe soltar la copia sin remotaId cuando el
// mapa atestigua el mismo nombre bajo otro RFC (el 4º argumento es
// el mapa completo; sin él la fusión pura no puede ver otros RFC).
// La purga solo corre con fetch exitoso (el call site no fusiona si
// !remotas.ok), así que un fallo de red no borra nada. ---

test("recarga M: la fusion suelta la copia sin remotaId atestiguada bajo otro RFC", () => {
  const mapa = {
    [PERFIL_X.id]: [
      { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_PASO8 },
      { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_AISLAMIENTO },
    ],
    [PERFIL_A.id]: [
      { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_A.id, tipo: "sesion" },
      { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_A.id, tipo: "sesion" },
      { id: "sesion-9", nombre: "Cobranza enero", rfc: PERFIL_A.id, tipo: "sesion" },
    ],
  };
  const fusionadas = fusionarSesionesPagosRemotas(mapa[PERFIL_A.id], [], PERFIL_A.id, mapa);
  assert.deepEqual(
    fusionadas.map((s) => s.nombre),
    ["Cobranza enero"],
    "la fusion bajo AAA suelta las copias atestiguadas bajo XAXX y conserva la local legitima",
  );
  // Control: sin mapa (llamada vieja de 3 argumentos) la fusión no
  // puede atestiguar y conserva por diseño (no rompe a quien no pasa
  // el mapa).
  const sinMapa = fusionarSesionesPagosRemotas(mapa[PERFIL_A.id], [], PERFIL_A.id);
  assert.deepEqual(
    sinMapa.map((s) => s.nombre),
    ["Prueba Paso 8", "Prueba Aislamiento", "Cobranza enero"],
    "sin mapa la fusion conserva las locales sin remotaId, como antes",
  );
});
