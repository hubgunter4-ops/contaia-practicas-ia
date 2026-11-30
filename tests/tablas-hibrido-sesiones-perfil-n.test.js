// Reparación N — N2: la copia con id UUID y sin remotaId no se ofrece bajo AAA
// En vivo v127 (2026-11-29): bajo AAA010101AAA el desplegable seguía
// ofreciendo «Prueba Aislamiento» y «Prueba Paso 8» pese a visitar XAXX
// con la sesión activa antes (la cura progresiva de M3 no se cumplió).
// Causa: la copia histórica lleva el UUID del servidor como id local —
// la fusión pre-K2 empujaba la entrada remota con id = remotaId y el
// borrador pre-M3 borraba el campo remotaId pero conservaba el id —
// así que la homónima de M3 la saltaba (idRemotoSesion toma un id con
// forma de UUID como id remoto) y la purga L2 también (solo mira el
// campo remotaId): caía en el hueco entre las dos definiciones de
// «tiene id remoto». El fix juzga la homónima por el CAMPO remotaId,
// igual que L2: sin campo, la entrada se esconde si el servidor
// atestigua su nombre bajo otro RFC; con campo se juzga por su propio
// id en la purga. El borrador NO inventa un remotaId a partir del id:
// un id UUID sin campo sigue juzgándose por la homónima. Nada se borra.
//
import test from "node:test";
import assert from "node:assert/strict";
import { pickPagosDraftState } from "../src/tablas-hibrido/session-persistence.js";
import { fusionarSesionesPagosRemotas } from "../src/tablas-hibrido/pagos-borrador-remoto.js";
import { resetTablasHibridoWorkspace, tablasHibridoState, listarSesionesPagos } from "../src/tablas-hibrido/workspace.js";

const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
const REMOTA_PASO8 = "11111111-1111-4111-8111-111111111111";
const REMOTA_AISLAMIENTO = "22222222-2222-4222-8222-222222222222";
const REMOTA_Q = "33333333-3333-4333-8333-333333333333";

// El mapa tal como lo deja el borrador tras la contaminación pre-K2 y
// los guardados pre-M3: bajo XAXX las propias CON remotaId (la fusión
// por nombre las re-estampó al visitar XAXX); bajo AAA las copias con
// el id remoto como id local, SIN campo remotaId y selladas con rfc=AAA.
function mapaContaminado() {
  return {
    [PERFIL_X.id]: [
      { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_PASO8 },
      { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_AISLAMIENTO },
    ],
    [PERFIL_A.id]: [
      { id: REMOTA_PASO8, nombre: "Prueba Paso 8", rfc: PERFIL_A.id, tipo: "sesion" },
      { id: REMOTA_AISLAMIENTO, nombre: "Prueba Aislamiento", rfc: PERFIL_A.id, tipo: "sesion" },
    ],
  };
}

// --- N2a. El desplegable bajo AAA esconde las copias con id UUID. ---

test("recarga N: bajo AAA el desplegable esconde la copia con id UUID atestiguada bajo XAXX", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosSesiones = mapaContaminado();
    tablasHibridoState.clientId = PERFIL_A.id;
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      [],
      "bajo AAA no debe ofrecerse ninguna sesion: las dos son copias con id UUID sin remotaId, atestiguadas bajo XAXX",
    );
    // Control: bajo XAXX las propias siguen ofreciéndose (y Q, solo remota).
    tablasHibridoState.clientId = PERFIL_X.id;
    tablasHibridoState.pagosSesiones[PERFIL_X.id].push(
      { id: REMOTA_Q, nombre: "Q", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_Q },
    );
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      ["Prueba Paso 8", "Prueba Aislamiento", "Q"],
      "bajo XAXX las sesiones propias y Q siguen ofreciéndose",
    );
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- N2b. La fusión suelta las copias con id UUID bajo AAA. ---

test("recarga N: la fusion suelta la copia con id UUID atestiguada bajo otro RFC", () => {
  const mapa = mapaContaminado();
  mapa[PERFIL_A.id].push({ id: "sesion-9", nombre: "Cobranza enero", rfc: PERFIL_A.id, tipo: "sesion" });
  const fusionadas = fusionarSesionesPagosRemotas(mapa[PERFIL_A.id], [], PERFIL_A.id, mapa);
  assert.deepEqual(
    fusionadas.map((s) => s.nombre),
    ["Cobranza enero"],
    "la fusion bajo AAA suelta las copias con id UUID atestiguadas bajo XAXX y conserva la local legitima",
  );
  // Control (Reparación O, O2b): la purga ya no necesita el mapa para
  // las copias con id UUID — juzga por el id remoto EFECTIVO (campo
  // remotaId o id con forma UUID) contra la lista remota del RFC, así
  // que con la lista vacía las suelta aunque no haya mapa. El
  // contrato de N2b («sin mapa se conserva») cambia: sin mapa solo se
  // conservan las locales sin id efectivo (id `sesion-N`).
  const sinMapa = fusionarSesionesPagosRemotas(mapa[PERFIL_A.id], [], PERFIL_A.id);
  assert.deepEqual(
    sinMapa.map((s) => s.nombre),
    ["Cobranza enero"],
    "sin mapa la fusion suelta igual las copias con id UUID no atestiguadas en la lista remota y conserva la local legitima",
  );
});

// --- N2c. Sin homónima atestiguada, la entrada con id UUID se
// conserva: es una local sin migrar que el servidor no atestigua
// bajo otro RFC (y el borrador no le inventa un remotaId). ---

test("recarga N: sin homonima atestiguada la entrada con id UUID se conserva", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosSesiones = {
      [PERFIL_X.id]: [
        { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_PASO8 },
      ],
      [PERFIL_A.id]: [
        { id: REMOTA_AISLAMIENTO, nombre: "Prueba Aislamiento", rfc: PERFIL_A.id, tipo: "sesion" },
        { id: "sesion-9", nombre: "Cobranza enero", rfc: PERFIL_A.id, tipo: "sesion" },
      ],
    };
    tablasHibridoState.clientId = PERFIL_A.id;
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      ["Prueba Aislamiento", "Cobranza enero"],
      "sin homonima bajo XAXX, la entrada con id UUID se conserva como local sin migrar",
    );
    // El borrador no inventa un remotaId a partir del id: la entrada
    // sigue juzgándose por la homónima, no por la purga L2.
    const picked = pickPagosDraftState({
      sesion: { id: REMOTA_AISLAMIENTO, nombre: "Prueba Aislamiento", rfc: PERFIL_A.id, tipo: "sesion" },
      sesiones: tablasHibridoState.pagosSesiones,
      pestana: "detalle", filtro: "todas", operacionDetalle: null,
      validacionesActivas: {},
      carga: { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" },
    });
    assert.equal(
      picked.sesiones[PERFIL_A.id][0].remotaId,
      undefined,
      "el borrador no inventa remotaId desde un id UUID: sin campo, la homonima manda",
    );
    assert.equal(picked.sesiones[PERFIL_A.id][0].id, REMOTA_AISLAMIENTO, "el id UUID se conserva tal cual");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
