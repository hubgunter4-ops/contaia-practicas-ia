// Reparación O — O2: el resolver no depende del orden de la lista y
// la purga / el desplegable juzgan por el id remoto EFECTIVO.
//
// O2a: resolverRfcPagos era un solo `find` con
// `profile.id === clientId || profile.id === sesion.rfc`: cuando el
// clientId vivo (AAA) y el RFC de la sesión (XAXX) discrepaban,
// ganaba el primero de la lista. La migración leía el borrador
// GUARDADO (sesión XAXX + fixture) pero resolvía el RFC con el
// clientId VIVO en la ventana de 600 ms tras un cambio de RFC:
// creaba «Prueba Paso 8» bajo AAA y le subía el fixture de XAXX
// por PUT. El fix resuelve la sesión primero y el vivo solo es
// respaldo.
//
// O2b: la purga L2 solo miraba el CAMPO remotaId y la homónima solo
// atestiguaba nombres con id remoto bajo otro RFC: cuando el mapa no
// traía ids remotos bajo XAXX (S2: entradas XAXX sin remotaId y sin
// «Q» local; S4: sin clave XAXX en el mapa) la atestiguación quedaba
// vacía y las copias sobrevivían tanto al desplegable como a la
// fusión. El fix juzga la purga por el id remoto EFECTIVO
// (idRemotoSesion: campo remotaId o id con forma UUID) y el
// desplegable con la caché de la última lista remota vista por
// clientId. Los ids locales son `sesion-N`, nunca UUID, así que un
// id con forma UUID solo pudo venir del servidor. Nada se borra.
//
import test from "node:test";
import assert from "node:assert/strict";
import {
  estadoPagosPerteneceAlRfc,
  fusionarSesionesPagosRemotas,
  idsRemotosVistosPorCliente,
  limpiarCacheListasRemotasPagos,
  registrarListaRemotaPagos,
  resolverRfcPagos,
} from "../src/tablas-hibrido/pagos-borrador-remoto.js";
import { resetTablasHibridoWorkspace, tablasHibridoState, listarSesionesPagos } from "../src/tablas-hibrido/workspace.js";

const RFC_X = "XAXX010101000";
const RFC_A = "AAA010101AAA";
const PERFIL_X = { id: "perfil-xaxx", legal_name: "Empresa Prueba Paso 8", rfc: RFC_X, tax_regime: "601", active: true };
const PERFIL_A = { id: "perfil-aaa", legal_name: "Empresa Prueba Aislamiento", rfc: RFC_A, tax_regime: "601", active: true };
const REMOTA_PASO8 = "11111111-1111-4111-8111-111111111111";
const REMOTA_AISLAMIENTO = "22222222-2222-4222-8222-222222222222";
const REMOTA_AAA_PASO8 = "44444444-4444-4444-8444-444444444444";
const SESION_X = { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_PASO8 };

// --- O2a. El RFC de la sesión manda, gane quien gane en la lista. ---

test("recarga O: resolverRfcPagos resuelve el RFC de la sesion aunque el vivo vaya primero en la lista", () => {
  assert.equal(
    resolverRfcPagos({ sesion: SESION_X, clientId: PERFIL_A.id, profiles: [PERFIL_X, PERFIL_A] }),
    RFC_X,
    "con [XAXX, AAA] la sesion XAXX resuelve XAXX",
  );
  assert.equal(
    resolverRfcPagos({ sesion: SESION_X, clientId: PERFIL_A.id, profiles: [PERFIL_A, PERFIL_X] }),
    RFC_X,
    "con [AAA, XAXX] la sesion XAXX sigue resolviendo XAXX: el orden de la lista no manda",
  );
});

test("recarga O: resolverRfcPagos sin sesion sigue resolviendo el vivo, y el RFC en texto sigue mandando", () => {
  assert.equal(
    resolverRfcPagos({ sesion: null, clientId: PERFIL_A.id, profiles: [PERFIL_A, PERFIL_X] }),
    RFC_A,
    "sin sesion el clientId vivo resuelve como antes",
  );
  assert.equal(
    resolverRfcPagos({ sesion: { rfc: "xaxx010101000" }, clientId: PERFIL_A.id, profiles: [PERFIL_A, PERFIL_X] }),
    RFC_X,
    "el RFC valido en texto de la sesion sigue mandando sobre el vivo",
  );
});

// --- O2b S2. Mapa con XAXX sin remotaId: la fusión suelta las copias
// con id UUID aunque no haya atestiguación por nombre. ---

test("recarga O: la fusion suelta las copias con id UUID aunque XAXX no traiga remotaId (S2)", () => {
  const mapa = {
    [PERFIL_X.id]: [
      { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion" },
      { id: "sesion-2", nombre: "Prueba Aislamiento", rfc: PERFIL_X.id, tipo: "sesion" },
    ],
    [PERFIL_A.id]: [
      { id: REMOTA_PASO8, nombre: "Prueba Paso 8", rfc: PERFIL_A.id, tipo: "sesion" },
      { id: REMOTA_AISLAMIENTO, nombre: "Prueba Aislamiento", rfc: PERFIL_A.id, tipo: "sesion" },
      { id: "sesion-9", nombre: "Cobranza enero", rfc: PERFIL_A.id, tipo: "sesion" },
    ],
  };
  assert.deepEqual(
    fusionarSesionesPagosRemotas(mapa[PERFIL_A.id], [], PERFIL_A.id, mapa).map((s) => s.nombre),
    ["Cobranza enero"],
    "la purga por id efectivo suelta las copias con id UUID no atestiguadas en la lista remota de AAA",
  );
  // Sin mapa también: la purga corre sobre la lista remota, no sobre el mapa.
  assert.deepEqual(
    fusionarSesionesPagosRemotas(mapa[PERFIL_A.id], [], PERFIL_A.id).map((s) => s.nombre),
    ["Cobranza enero"],
    "sin mapa la purga por id efectivo sigue soltando las copias con id UUID",
  );
});

// --- O2b S4. Sin clave XAXX en el mapa: mismo hueco, misma purga. ---

test("recarga O: la fusion suelta las copias con id UUID sin clave XAXX en el mapa (S4)", () => {
  const mapa = {
    [PERFIL_A.id]: [
      { id: REMOTA_PASO8, nombre: "Prueba Paso 8", rfc: PERFIL_A.id, tipo: "sesion" },
      { id: "sesion-9", nombre: "Cobranza enero", rfc: PERFIL_A.id, tipo: "sesion" },
    ],
  };
  assert.deepEqual(
    fusionarSesionesPagosRemotas(mapa[PERFIL_A.id], [], PERFIL_A.id, mapa).map((s) => s.nombre),
    ["Cobranza enero"],
    "sin clave XAXX la purga por id efectivo sigue delatando la copia",
  );
});

// --- O2b S3. Copias AAA CON campo remotaId: la fusión ya las soltaba;
// el desplegable las esconde solo con la caché remota. ---

test("recarga O: el desplegable esconde la copia con remotaId cuando la cache remota no la atestigua (S3)", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosSesiones = {
      [PERFIL_X.id]: [
        { id: "sesion-1", nombre: "Prueba Paso 8", rfc: PERFIL_X.id, tipo: "sesion", remotaId: REMOTA_PASO8 },
      ],
      [PERFIL_A.id]: [
        { id: REMOTA_PASO8, nombre: "Prueba Paso 8", rfc: PERFIL_A.id, tipo: "sesion", remotaId: REMOTA_PASO8 },
        { id: "sesion-9", nombre: "Cobranza enero", rfc: PERFIL_A.id, tipo: "sesion" },
      ],
    };
    tablasHibridoState.clientId = PERFIL_A.id;
    // Sin caché registrada, el desplegable no puede juzgar por id
    // efectivo: la copia se ofrece (el hueco de S3 antes de la
    // primera lectura remota).
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      ["Prueba Paso 8", "Cobranza enero"],
      "sin cache remota el desplegable conserva la copia con remotaId",
    );
    // La restauración registra la lista remota de AAA (vacía): la
    // copia con id efectivo no atestiguado se esconde.
    registrarListaRemotaPagos(PERFIL_A.id, []);
    assert.deepEqual(
      idsRemotosVistosPorCliente(PERFIL_A.id) ? [...idsRemotosVistosPorCliente(PERFIL_A.id)] : null,
      [],
      "la cache guarda la lista remota vista para AAA",
    );
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      ["Cobranza enero"],
      "con la cache remota de AAA la copia con id efectivo no atestiguado se esconde del desplegable",
    );
    // Control: una sesión atestiguada en la lista remota de AAA sí
    // se ofrece, y la local sin id efectivo se conserva.
    registrarListaRemotaPagos(PERFIL_A.id, [{ id: REMOTA_AAA_PASO8, nombre: "Prueba Paso 8" }]);
    tablasHibridoState.pagosSesiones[PERFIL_A.id][0].remotaId = REMOTA_AAA_PASO8;
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      ["Prueba Paso 8", "Cobranza enero"],
      "con la sesion atestiguada en la lista remota de AAA se ofrece, y la local sin id efectivo se conserva",
    );
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- S5. Control: una local legítima sin id efectivo se conserva
// en la fusión y en el desplegable, con y sin caché. ---

test("recarga O: la local legitima sin id efectivo se conserva en fusion y desplegable (S5)", () => {
  const locales = [
    { id: "sesion-9", nombre: "Cobranza enero", rfc: PERFIL_A.id, tipo: "sesion" },
  ];
  assert.deepEqual(
    fusionarSesionesPagosRemotas(locales, [], PERFIL_A.id).map((s) => s.nombre),
    ["Cobranza enero"],
    "la fusion conserva la local sin migrar aunque la lista remota este vacia",
  );
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosSesiones = { [PERFIL_A.id]: [...locales] };
    tablasHibridoState.clientId = PERFIL_A.id;
    registrarListaRemotaPagos(PERFIL_A.id, []);
    assert.deepEqual(
      listarSesionesPagos().map((s) => s.nombre),
      ["Cobranza enero"],
      "el desplegable conserva la local sin id efectivo aunque la cache remota este vacia",
    );
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// --- Guarda al aplicar un borrador descargado: el estado cuya sesión
// resuelve a otro RFC que el pedido no se aplica. ---

test("recarga O: estadoPagosPerteneceAlRfc rechaza el borrador de otro RFC y acepta el propio", () => {
  const estadoX = { sesion: SESION_X };
  assert.equal(
    estadoPagosPerteneceAlRfc({ estado: estadoX, rfc: RFC_A, clientId: PERFIL_A.id, profiles: [PERFIL_A, PERFIL_X] }),
    false,
    "el borrador guardado bajo XAXX no pertenece al RFC AAA pedido",
  );
  assert.equal(
    estadoPagosPerteneceAlRfc({ estado: estadoX, rfc: RFC_X, clientId: PERFIL_X.id, profiles: [PERFIL_A, PERFIL_X] }),
    true,
    "el borrador guardado bajo XAXX pertenece al RFC XAXX pedido",
  );
  // Sin resolver no se puede probar el desajuste: se aplica como antes.
  assert.equal(
    estadoPagosPerteneceAlRfc({ estado: { sesion: { id: "sesion-9", nombre: "Cobranza enero" } }, rfc: RFC_A, clientId: PERFIL_A.id, profiles: [PERFIL_A, PERFIL_X] }),
    true,
    "el borrador viejo sin rfc en la sesion se aplica: el vivo resuelve al pedido",
  );
  assert.equal(
    estadoPagosPerteneceAlRfc({ estado: null, rfc: RFC_A, clientId: PERFIL_A.id, profiles: [PERFIL_A, PERFIL_X] }),
    true,
    "sin estado no se puede probar el desajuste",
  );
});

// --- La caché se limpia con el reset del espacio de trabajo. ---

test("recarga O: resetTablasHibridoWorkspace limpia la cache de listas remotas", () => {
  registrarListaRemotaPagos(PERFIL_A.id, []);
  assert.notEqual(idsRemotosVistosPorCliente(PERFIL_A.id), null, "la cache registra la lista");
  resetTablasHibridoWorkspace();
  assert.equal(idsRemotosVistosPorCliente(PERFIL_A.id), null, "el reset limpia la cache");
  limpiarCacheListasRemotasPagos();
});
