// Fase 6, Paso 6 — Migración de borradores de Pagos al servidor.
//
// El borrador local de Pagos se sube a su sesión vía PUT
// /api/pagos/borrador cuando el usuario abre el Creador, y el cambio
// de cliente dispara el mismo autoguardado antes de limpiar el
// estado del RFC anterior. Los borradores de plantillas retiradas no
// se migran (no tienen destino) y no se borran del borrador local:
// su pérdida no estaba avisada. Un borrador de Pagos sin sesión
// elegida espera; nunca se inventa una sesión por defecto. La
// migración es de un solo uso por contenido: si el borrador no
// cambió, la segunda apertura no vuelve a llamar a la ruta.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mountIsland } from "../src/tablas-hibrido/island.js";
import {
  TEMPLATES,
  avisoBorradorRetirado,
} from "../src/tablas-hibrido/table.js";
import {
  crearSesionPagos,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import {
  TABLAS_HIBRIDO_SESSION_KEY,
  loadTablasHibridoSession,
  saveTablasHibridoSession,
} from "../src/tablas-hibrido/session-persistence.js";
import {
  PAGOS_BORRADOR_PENDIENTE_KEY,
  PAGOS_MIGRACION_KEY,
  guardarBorradorPagosAntesDeCambiarRfc,
  migrarBorradorPagos,
  __test as remotoTest,
} from "../src/tablas-hibrido/pagos-borrador-remoto.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const RFC = "AAA010101AAA";
const RFC2 = "BBB020202BBB";
const TOKEN = "token-de-prueba";

// sessionStorage falso.
function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

function fakeHost() {
  const handlers = {};
  return {
    handlers,
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { handlers[type] = handler; },
    removeEventListener: () => {},
  };
}

class FakeElement {
  constructor(kind, value) {
    this.kind = kind;
    this.value = value;
    this.disabled = false;
  }
  getAttribute(name) {
    if (name === "data-th-tpl") return this.value;
    if (name === "data-th-pagos-pestana") return this.value;
    if (name === "data-th-pagos-filtro-detalle") return this.value;
    if (name === "data-th-pagos-salto") return this.value;
    return null;
  }
  closest(selector) {
    if (selector === "[data-th-tpl]" && this.kind === "tpl") return this;
    if (selector === "[data-th-pagos-pestana]" && this.kind === "pestana") return this;
    if (selector === "[data-th-pagos-filtro-detalle]" && this.kind === "filtro") return this;
    if (selector === "[data-th-pagos-salto]" && this.kind === "salto") return this;
    return null;
  }
}

class FakeInput {
  constructor() {
    this.files = [ZIP_BYTES];
    this.value = "pagos-demo.zip";
  }
  matches(selector) {
    return selector === "[data-th-pagos-archivo]";
  }
}

// Selector falso de RFC (change de [data-th-pagos-rfc]).
class FakeSelect {
  constructor(value) {
    this.value = value;
  }
  matches(selector) {
    return selector === "[data-th-pagos-rfc]";
  }
}

function dispatchClick(host, element) {
  globalThis.Element = FakeElement;
  try {
    host.handlers.click({ target: element });
  } finally {
    delete globalThis.Element;
  }
}

function dispatchChange(host, target, ElementClass) {
  globalThis.Element = ElementClass;
  try {
    host.handlers.change({ target });
  } finally {
    delete globalThis.Element;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function esperarLlamada(servidor, metodo, ruta, timeoutMs = 5000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (servidor.llamadas.some((llamada) => llamada.method === metodo && llamada.ruta === ruta)) return true;
    await sleep(10);
  }
  throw new Error(`no llegó ${metodo} ${ruta} en ${timeoutMs} ms: ${JSON.stringify(servidor.llamadas.map((l) => `${l.method} ${l.ruta}`))}`);
}

async function esperarCondicion(condicion, mensaje, timeoutMs = 5000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    if (condicion()) return;
    await sleep(10);
  }
  throw new Error(mensaje);
}

// Servidor falso de /api/pagos/* con las reglas de jerarquía del
// servidor real: Bearer obligatorio, la empresa debe existir para
// listar o crear sesiones y para el borrador, la sesión debe
// existir para el borrador, nombre de sesión único por RFC (sin
// distinguir caja) y tope de 256 KB en el PUT.
class FakePagosServer {
  constructor() {
    this.empresas = new Map();
    this.sesiones = new Map();
    this.borradores = new Map();
    this.llamadas = [];
    this.fallaPut = false;
    this.nextId = 1;
  }

  respuesta(status, payload) {
    return { ok: status >= 200 && status < 300, status, json: async () => payload };
  }

  async fetch(url, options = {}) {
    const method = options.method || "GET";
    const [ruta, query] = String(url).split("?");
    this.llamadas.push({ method, ruta, query: query || "", cuerpo: options.body ? JSON.parse(options.body) : undefined });
    const auth = options.headers?.Authorization || "";
    if (auth !== `Bearer ${TOKEN}`) return this.respuesta(401, { error: "Falta identificar al usuario." });
    if (ruta === "/api/pagos/empresas" && method === "GET") {
      return this.respuesta(200, { data: [...this.empresas.values()] });
    }
    if (ruta === "/api/pagos/empresas" && method === "POST") {
      const cuerpo = JSON.parse(options.body);
      if (!/^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$/.test(String(cuerpo.rfc || "").trim().toUpperCase())) {
        return this.respuesta(400, { error: "El RFC no tiene un formato válido." });
      }
      const rfc = cuerpo.rfc.trim().toUpperCase();
      if (this.empresas.has(rfc)) return this.respuesta(409, { error: "La empresa ya existe." });
      const empresa = { id: `empresa-${this.nextId}`, rfc, razon_social: cuerpo.razon_social ?? null };
      this.nextId += 1;
      this.empresas.set(rfc, empresa);
      return this.respuesta(201, { data: empresa });
    }
    if (ruta === "/api/pagos/sesiones" && method === "GET") {
      const rfc = new URLSearchParams(query || "").get("rfc");
      if (!rfc) return this.respuesta(400, { error: "El RFC es obligatorio." });
      if (!this.empresas.has(rfc.trim().toUpperCase())) {
        return this.respuesta(400, { error: "El RFC no existe para este usuario." });
      }
      const lista = [...this.sesiones.values()].filter((sesion) => sesion.rfc === rfc.trim().toUpperCase());
      return this.respuesta(200, { data: lista });
    }
    if (ruta === "/api/pagos/sesiones" && method === "POST") {
      const cuerpo = JSON.parse(options.body);
      const rfc = String(cuerpo.rfc || "").trim().toUpperCase();
      if (!this.empresas.has(rfc)) return this.respuesta(400, { error: "El RFC no existe para este usuario." });
      const nombre = String(cuerpo.nombre || "").trim();
      if (!nombre) return this.respuesta(400, { error: "Escribe un nombre para la sesión." });
      const duplicada = [...this.sesiones.values()].some(
        (sesion) => sesion.rfc === rfc && sesion.nombre.trim().toLowerCase() === nombre.toLowerCase(),
      );
      if (duplicada) return this.respuesta(409, { error: "Ya existe una sesión con ese nombre para este RFC." });
      const sesion = { id: `uuid-sesion-${this.nextId}`, rfc, nombre, tipo: cuerpo.tipo === "clasificacion" ? "clasificacion" : "sesion" };
      this.nextId += 1;
      this.sesiones.set(sesion.id, sesion);
      return this.respuesta(201, { data: sesion });
    }
    if (ruta === "/api/pagos/borrador" && method === "PUT") {
      if (this.fallaPut) return this.respuesta(500, { error: "Error interno." });
      if (new TextEncoder().encode(options.body || "").length > 256 * 1024) {
        return this.respuesta(413, { error: "El cuerpo supera el tope." });
      }
      const cuerpo = JSON.parse(options.body);
      const rfc = String(cuerpo.rfc || "").trim().toUpperCase();
      if (!this.empresas.has(rfc)) return this.respuesta(400, { error: "El RFC no existe para este usuario." });
      const sesion = this.sesiones.get(cuerpo.sesion_id);
      if (!sesion || sesion.rfc !== rfc) {
        return this.respuesta(400, { error: "La sesión no existe para este usuario y RFC." });
      }
      if (!cuerpo.estado || typeof cuerpo.estado !== "object" || Array.isArray(cuerpo.estado)) {
        return this.respuesta(400, { error: "El borrador debe ser un objeto." });
      }
      this.borradores.set(`${rfc}|${cuerpo.sesion_id}`, cuerpo.estado);
      return this.respuesta(200, { data: { rfc, sesion_id: cuerpo.sesion_id, estado: cuerpo.estado } });
    }
    return this.respuesta(404, { error: "No existe." });
  }

  llamadasDe(metodo, ruta) {
    return this.llamadas.filter((llamada) => llamada.method === metodo && llamada.ruta === ruta);
  }

  borradorDe(rfc, sesionId) {
    return this.borradores.get(`${rfc}|${sesionId}`) || null;
  }
}

function estadoPagos({ sesion = null, sesiones = {}, carga = null } = {}) {
  return {
    sesion,
    sesiones,
    pestana: "detalle",
    filtro: "todas",
    operacionDetalle: null,
    validacionesActivas: undefined,
    carga: carga || { estado: "vacia", procesados: 0, total: 0, modelo: null, errores: [], error: "" },
  };
}

function sesionLocal({ id = "sesion-1", nombre = "Cobranza enero", tipo = "sesion", rfc = RFC } = {}) {
  return { id, nombre, tipo, rfc };
}

function sembrarBorrador(storage, { template = "vacia", columns = [], pagos = null, clientId = RFC } = {}) {
  const ok = saveTablasHibridoSession(storage, { template, columns, period: "all", clientId, pagos });
  assert.equal(ok, true, "el borrador sembrado debe guardarse");
  return loadTablasHibridoSession(storage);
}

function modeloPequeno() {
  return {
    complementos: [{ uuid: "u1", folio: "A-1" }],
    operaciones: [{ id: 1 }],
    documentos: [{ uuid: "u1" }],
  };
}

async function mount(host, storage, servidor, perfil = RFC, extras = {}) {
  resetTablasHibridoWorkspace();
  return mountIsland({
    host,
    islandId: "hibrido",
    session: { storage },
    capabilities: {
      getFiscalProfiles: () => [{ id: perfil, name: "Empresa Demo SA de CV", rfc: perfil }],
      getSelectedProfileId: () => perfil,
      getAccessToken: async () => TOKEN,
      fetchPagos: (url, options) => servidor.fetch(url, options),
      ...extras,
    },
  });
}

async function esperarCargaLista(timeoutMs = 5000) {
  const inicio = Date.now();
  while (tablasHibridoState.pagosCarga.estado !== "lista") {
    if (Date.now() - inicio > timeoutMs) {
      throw new Error(`la carga no llegó a lista: ${tablasHibridoState.pagosCarga.estado}`);
    }
    await sleep(20);
  }
}

async function montarConModelo(host, storage, servidor) {
  const instance = await mount(host, storage, servidor);
  assert.equal(tablasHibridoState.clientId, RFC);
  const creada = crearSesionPagos("Cobranza enero");
  assert.equal(creada.ok, true);
  dispatchChange(host, new FakeInput(), FakeInput);
  await esperarCargaLista();
  assert.equal(tablasHibridoState.pagosCarga.modelo.complementos.length, 15);
  return instance;
}

// --- Migración al abrir el Creador ---

test("Fase 6 Paso 6: un borrador de Pagos con sesión migra a su sesión remota (crea empresa y sesión)", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  const sesion = sesionLocal();
  sembrarBorrador(storage, {
    pagos: estadoPagos({
      sesion,
      sesiones: { [RFC]: [sesion] },
      carga: { estado: "lista", procesados: 1, total: 1, modelo: modeloPequeno(), errores: [], error: "" },
    }),
  });
  const resultado = await migrarBorradorPagos({
    storage,
    fetchImpl: (url, options) => servidor.fetch(url, options),
    getAccessToken: async () => TOKEN,
    profiles: [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }],
    clientId: RFC,
  });
  assert.equal(resultado.resultado, "migrada");
  assert.match(resultado.sesionRemotaId, /^uuid-sesion-/);
  assert.equal(servidor.llamadasDe("POST", "/api/pagos/empresas").length, 1);
  assert.equal(servidor.llamadasDe("POST", "/api/pagos/sesiones").length, 1);
  const put = servidor.llamadasDe("PUT", "/api/pagos/borrador");
  assert.equal(put.length, 1);
  assert.equal(put[0].cuerpo.rfc, RFC);
  assert.equal(put[0].cuerpo.sesion_id, resultado.sesionRemotaId);
  assert.equal(put[0].cuerpo.estado.sesion.nombre, "Cobranza enero");
  assert.equal(put[0].cuerpo.estado.sesion.remotaId, resultado.sesionRemotaId);
  assert.equal(put[0].cuerpo.estado.carga.modelo.complementos.length, 1);
  assert.equal(servidor.borradorDe(RFC, resultado.sesionRemotaId).sesion.nombre, "Cobranza enero");
  // El registro de migración queda escrito: no se reintenta.
  const registro = remotoTest.leerRegistroMigracionPagos(storage);
  assert.equal(registro.rfc, RFC);
  assert.equal(registro.sesionLocalId, "sesion-1");
  assert.equal(registro.sesionRemotaId, resultado.sesionRemotaId);
  // El borrador local sigue intacto: la migración solo añade la
  // copia remota, no vacía sessionStorage.
  const local = loadTablasHibridoSession(storage);
  assert.equal(local.pagos.sesion.nombre, "Cobranza enero");
  assert.equal(local.pagos.carga.modelo.complementos.length, 1);
});

test("Fase 6 Paso 6: la segunda apertura no re-sube el mismo borrador", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  sembrarBorrador(storage, {
    pagos: estadoPagos({ sesion: sesionLocal(), sesiones: { [RFC]: [sesionLocal()] } }),
  });
  const fetchImpl = (url, options) => servidor.fetch(url, options);
  const getAccessToken = async () => TOKEN;
  const profiles = [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }];
  const primero = await migrarBorradorPagos({ storage, fetchImpl, getAccessToken, profiles, clientId: RFC });
  assert.equal(primero.resultado, "migrada");
  assert.equal(servidor.llamadasDe("PUT", "/api/pagos/borrador").length, 1);
  const segundo = await migrarBorradorPagos({ storage, fetchImpl, getAccessToken, profiles, clientId: RFC });
  assert.equal(segundo.resultado, "ya-migrada");
  assert.equal(servidor.llamadasDe("PUT", "/api/pagos/borrador").length, 1, "sin cambios, no se re-sube");
  // Si el borrador cambia (otro filtro), sí se vuelve a subir.
  const draft = loadTablasHibridoSession(storage);
  draft.pagos.filtro = "con saldo";
  saveTablasHibridoSession(storage, draft);
  const tercero = await migrarBorradorPagos({ storage, fetchImpl, getAccessToken, profiles, clientId: RFC });
  assert.equal(tercero.resultado, "migrada");
  assert.equal(servidor.llamadasDe("PUT", "/api/pagos/borrador").length, 2);
  assert.equal(servidor.borradorDe(RFC, tercero.sesionRemotaId).filtro, "con saldo");
});

test("Fase 6 Paso 6: reutiliza la sesión remota del mismo nombre sin crear otra", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  servidor.empresas.set(RFC, { id: "empresa-1", rfc: RFC, razon_social: "Empresa Demo SA de CV" });
  servidor.sesiones.set("uuid-existente", { id: "uuid-existente", rfc: RFC, nombre: "COBRANZA ENERO", tipo: "sesion" });
  sembrarBorrador(storage, {
    pagos: estadoPagos({ sesion: sesionLocal(), sesiones: { [RFC]: [sesionLocal()] } }),
  });
  const resultado = await migrarBorradorPagos({
    storage,
    fetchImpl: (url, options) => servidor.fetch(url, options),
    getAccessToken: async () => TOKEN,
    profiles: [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }],
    clientId: RFC,
  });
  assert.equal(resultado.resultado, "migrada");
  assert.equal(resultado.sesionRemotaId, "uuid-existente");
  assert.equal(servidor.llamadasDe("POST", "/api/pagos/empresas").length, 0);
  assert.equal(servidor.llamadasDe("POST", "/api/pagos/sesiones").length, 0);
  assert.equal(servidor.llamadasDe("PUT", "/api/pagos/borrador").length, 1);
});

test("Fase 6 Paso 6: los borradores de plantillas retiradas no llaman a ninguna ruta", async () => {
  const getAccessToken = async () => TOKEN;
  const profiles = [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }];
  for (const template of ["cfdi", "conciliacion", "polizas", "libro", "vacia"]) {
    const storage = fakeStorage();
    const servidor = new FakePagosServer();
    // Con pagos nulo (borrador solo de plantilla) y con estado de
    // Pagos pero sin sesión activa: en ningún caso hay destino.
    sembrarBorrador(storage, { template, columns: ["fecha", "total"], pagos: null });
    const sinPagos = await migrarBorradorPagos({ storage, fetchImpl: (u, o) => servidor.fetch(u, o), getAccessToken, profiles, clientId: RFC });
    assert.equal(sinPagos.resultado, "sin-pagos", template);
    assert.equal(servidor.llamadas.length, 0, template);
    const storage2 = fakeStorage();
    const servidor2 = new FakePagosServer();
    sembrarBorrador(storage2, {
      template,
      pagos: estadoPagos({ sesion: null, sesiones: { [RFC]: [sesionLocal()] } }),
    });
    const esperando = await migrarBorradorPagos({ storage: storage2, fetchImpl: (u, o) => servidor2.fetch(u, o), getAccessToken, profiles, clientId: RFC });
    assert.equal(esperando.resultado, "esperando-sesion", template);
    assert.equal(servidor2.llamadas.length, 0, template);
  }
});

test("Fase 6 Paso 6: un borrador de Pagos sin sesión espera y migra cuando se elige", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  const fetchImpl = (url, options) => servidor.fetch(url, options);
  const getAccessToken = async () => TOKEN;
  const profiles = [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }];
  sembrarBorrador(storage, {
    pagos: estadoPagos({ sesion: null, sesiones: { [RFC]: [sesionLocal()] } }),
  });
  const esperando = await migrarBorradorPagos({ storage, fetchImpl, getAccessToken, profiles, clientId: RFC });
  assert.equal(esperando.resultado, "esperando-sesion");
  assert.equal(servidor.llamadas.length, 0, "sin sesión no hay destino ni llamada");
  assert.equal(remotoTest.leerRegistroMigracionPagos(storage), null, "la espera no se marca hecha");
  // El usuario elige su sesión: el borrador local la trae activa y
  // la migración del próximo arranque la sube a esa sesión.
  const draft = loadTablasHibridoSession(storage);
  draft.pagos.sesion = sesionLocal();
  saveTablasHibridoSession(storage, draft);
  const migrada = await migrarBorradorPagos({ storage, fetchImpl, getAccessToken, profiles, clientId: RFC });
  assert.equal(migrada.resultado, "migrada");
  assert.equal(servidor.llamadasDe("PUT", "/api/pagos/borrador").length, 1);
});

test("Fase 6 Paso 6: sin token no se llama a la ruta y sin RFC válido tampoco", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  sembrarBorrador(storage, {
    pagos: estadoPagos({ sesion: sesionLocal(), sesiones: { [RFC]: [sesionLocal()] } }),
  });
  const sinAcceso = await migrarBorradorPagos({
    storage,
    fetchImpl: (url, options) => servidor.fetch(url, options),
    getAccessToken: async () => "",
    profiles: [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }],
    clientId: RFC,
  });
  assert.equal(sinAcceso.resultado, "sin-acceso");
  assert.equal(servidor.llamadas.length, 0);
  // Sesión con un rfc que no es RFC y sin perfil que lo resuelva:
  // no hay destino, no se inventa sesión ni RFC.
  const storage2 = fakeStorage();
  const servidor2 = new FakePagosServer();
  sembrarBorrador(storage2, {
    pagos: estadoPagos({
      sesion: sesionLocal({ rfc: "perfil-uuid" }),
      sesiones: { "perfil-uuid": [sesionLocal({ rfc: "perfil-uuid" })] },
    }),
    clientId: "perfil-uuid",
  });
  const sinRfc = await migrarBorradorPagos({
    storage: storage2,
    fetchImpl: (url, options) => servidor2.fetch(url, options),
    getAccessToken: async () => TOKEN,
    profiles: [],
    clientId: "perfil-uuid",
  });
  assert.equal(sinRfc.resultado, "sin-rfc");
  assert.equal(servidor2.llamadas.length, 0);
  // Con el perfil que aporta el RFC, el mismo borrador sí migra.
  const conPerfil = await migrarBorradorPagos({
    storage: storage2,
    fetchImpl: (url, options) => servidor2.fetch(url, options),
    getAccessToken: async () => TOKEN,
    profiles: [{ id: "perfil-uuid", name: "Empresa Demo SA de CV", rfc: RFC }],
    clientId: "perfil-uuid",
  });
  assert.equal(conPerfil.resultado, "migrada");
  assert.equal(servidor2.llamadasDe("PUT", "/api/pagos/borrador")[0].cuerpo.rfc, RFC);
});

test("Fase 6 Paso 6: un PUT fallido deja el borrador local intacto y el reintento sube", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  servidor.fallaPut = true;
  sembrarBorrador(storage, {
    pagos: estadoPagos({ sesion: sesionLocal(), sesiones: { [RFC]: [sesionLocal()] } }),
  });
  const fetchImpl = (url, options) => servidor.fetch(url, options);
  const getAccessToken = async () => TOKEN;
  const profiles = [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }];
  const fallida = await migrarBorradorPagos({ storage, fetchImpl, getAccessToken, profiles, clientId: RFC });
  assert.equal(fallida.resultado, "fallida");
  assert.equal(remotoTest.leerRegistroMigracionPagos(storage), null, "el fallo no se marca hecho");
  assert.equal(loadTablasHibridoSession(storage).pagos.sesion.nombre, "Cobranza enero");
  servidor.fallaPut = false;
  const reintento = await migrarBorradorPagos({ storage, fetchImpl, getAccessToken, profiles, clientId: RFC });
  assert.equal(reintento.resultado, "migrada");
  assert.equal(servidor.borradorDe(RFC, reintento.sesionRemotaId).sesion.nombre, "Cobranza enero");
});

test("Fase 6 Paso 6: un modelo que no cabe en el PUT se sube sin el modelo", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  const modeloGrande = {
    complementos: [{ uuid: "x".repeat(300_000) }],
    operaciones: [],
    documentos: [],
  };
  sembrarBorrador(storage, {
    pagos: estadoPagos({
      sesion: sesionLocal(),
      sesiones: { [RFC]: [sesionLocal()] },
      carga: { estado: "lista", procesados: 1, total: 1, modelo: modeloGrande, errores: [], error: "" },
    }),
  });
  const resultado = await migrarBorradorPagos({
    storage,
    fetchImpl: (url, options) => servidor.fetch(url, options),
    getAccessToken: async () => TOKEN,
    profiles: [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }],
    clientId: RFC,
  });
  assert.equal(resultado.resultado, "migrada");
  const subido = servidor.borradorDe(RFC, resultado.sesionRemotaId);
  assert.equal(subido.sesion.nombre, "Cobranza enero");
  assert.equal(subido.carga.estado, "vacia", "la sesión se conserva sin el modelo");
  assert.equal(subido.carga.modelo, null);
  assert.equal(subido.operacionDetalle, null);
});

test("Fase 6 Paso 6: un estado que ni sin modelo cabe no se sube", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  // 50 RFC con 50 sesiones de nombre largo: el estado supera los
  // 256 KB aunque se quite el modelo.
  const sesiones = {};
  for (let i = 0; i < 50; i += 1) {
    const rfc = `AAA${String(100000 + i)}AAA`;
    sesiones[rfc] = Array.from({ length: 50 }, (_, j) => ({
      id: `sesion-${j + 1}`,
      nombre: `Sesión ${j + 1} `.padEnd(200, "x"),
      tipo: "sesion",
      rfc,
    }));
  }
  sembrarBorrador(storage, {
    pagos: estadoPagos({ sesion: sesionLocal(), sesiones }),
  });
  const resultado = await migrarBorradorPagos({
    storage,
    fetchImpl: (url, options) => servidor.fetch(url, options),
    getAccessToken: async () => TOKEN,
    profiles: [{ id: RFC, name: "Empresa Demo SA de CV", rfc: RFC }],
    clientId: RFC,
  });
  assert.equal(resultado.resultado, "demasiado-grande");
  assert.equal(servidor.llamadasDe("PUT", "/api/pagos/borrador").length, 0);
  assert.equal(remotoTest.leerRegistroMigracionPagos(storage), null);
});

// --- Autoguardado al cambiar de cliente (isla) ---

test("Fase 6 Paso 6: cambiar de cliente sube el borrador de la sesión anterior antes de limpiarla", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  const host = fakeHost();
  const instance = await montarConModelo(host, storage, servidor);
  assert.equal(tablasHibridoState.pagosSesion.nombre, "Cobranza enero");
  dispatchChange(host, new FakeSelect(RFC2), FakeSelect);
  await esperarLlamada(servidor, "PUT", "/api/pagos/borrador");
  const put = servidor.llamadasDe("PUT", "/api/pagos/borrador");
  assert.equal(put.length, 1);
  assert.equal(put[0].cuerpo.rfc, RFC, "el PUT va al RFC anterior, no al nuevo");
  assert.equal(put[0].cuerpo.estado.sesion.nombre, "Cobranza enero");
  assert.equal(put[0].cuerpo.estado.carga.modelo.complementos.length, 15, "el modelo del fixture se sube íntegro");
  assert.equal(put[0].cuerpo.estado.carga.modelo.operaciones.length, 11);
  // El cambio ya se aplicó: el estado nuevo está limpio.
  assert.equal(tablasHibridoState.clientId, RFC2);
  assert.equal(tablasHibridoState.pagosSesion, null);
  assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
  // El pendiente se quitó al subir con éxito.
  assert.equal(storage.getItem(PAGOS_BORRADOR_PENDIENTE_KEY), null);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 6: cambiar de cliente sin sesión activa no sube ni crea nada", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  const host = fakeHost();
  const instance = await mount(host, storage, servidor);
  assert.equal(tablasHibridoState.pagosSesion, null);
  dispatchChange(host, new FakeSelect(RFC2), FakeSelect);
  await sleep(100);
  // Reparación C — La isla sí lee la lista de sesiones remotas del
  // RFC (GET /sesiones) para mostrarla en el selector; lo que no
  // hace sin sesión activa es subir (PUT) ni crear nada (POST).
  assert.equal(servidor.llamadasDe("PUT", "/api/pagos/borrador").length, 0);
  assert.equal(servidor.llamadasDe("POST", "/api/pagos/sesiones").length, 0);
  assert.equal(servidor.llamadasDe("POST", "/api/pagos/empresas").length, 0);
  assert.ok(servidor.llamadas.every((llamada) => llamada.method === "GET" && llamada.ruta === "/api/pagos/sesiones"));
  assert.equal(tablasHibridoState.clientId, RFC2);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 6: cambiar de cliente con PUT fallido deja el pendiente y la migración lo reintenta", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  servidor.fallaPut = true;
  const host = fakeHost();
  const instance = await montarConModelo(host, storage, servidor);
  dispatchChange(host, new FakeSelect(RFC2), FakeSelect);
  await esperarCondicion(
    () => storage.getItem(PAGOS_BORRADOR_PENDIENTE_KEY) !== null,
    "el pendiente debe quedar escrito antes del PUT",
  );
  await sleep(100);
  assert.equal(servidor.llamadasDe("PUT", "/api/pagos/borrador").length, 1);
  const pendiente = remotoTest.leerBorradorPendientePagos(storage);
  assert.equal(pendiente.rfc, RFC);
  assert.equal(pendiente.sesion.nombre, "Cobranza enero");
  assert.equal(pendiente.estado.carga.modelo.complementos.length, 15);
  assert.equal(tablasHibridoState.clientId, RFC2, "el cambio de cliente no se bloquea por el fallo");
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
  // Próximo arranque: la migración reintenta el pendiente (el
  // borrador local ya trae la sesión nueva vacía, así que el
  // pendiente es el único que migra).
  servidor.fallaPut = false;
  const host2 = fakeHost();
  const second = await mount(host2, storage, servidor, RFC2);
  await esperarCondicion(
    () => storage.getItem(PAGOS_BORRADOR_PENDIENTE_KEY) === null,
    "la migración debe consumir el pendiente",
  );
  const puts = servidor.llamadasDe("PUT", "/api/pagos/borrador");
  assert.equal(puts.length, 2, "el segundo PUT es el reintento del pendiente");
  assert.equal(puts[1].cuerpo.rfc, RFC);
  assert.equal(puts[1].cuerpo.estado.carga.modelo.complementos.length, 15);
  assert.deepEqual(await second.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 6: al abrir el Creador, el borrador de Pagos sembrado migra en segundo plano", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  sembrarBorrador(storage, {
    pagos: estadoPagos({
      sesion: sesionLocal(),
      sesiones: { [RFC]: [sesionLocal()] },
      carga: { estado: "lista", procesados: 1, total: 1, modelo: modeloPequeno(), errores: [], error: "" },
    }),
  });
  const host = fakeHost();
  const instance = await mount(host, storage, servidor);
  await esperarLlamada(servidor, "PUT", "/api/pagos/borrador");
  const put = servidor.llamadasDe("PUT", "/api/pagos/borrador");
  assert.equal(put.length, 1);
  assert.equal(put[0].cuerpo.estado.sesion.nombre, "Cobranza enero");
  assert.equal(put[0].cuerpo.estado.carga.modelo.complementos.length, 1);
  assert.equal(remotoTest.leerRegistroMigracionPagos(storage).sesionLocalId, "sesion-1");
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 6: abrir el Creador con borrador de plantilla retirada no sube nada", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  sembrarBorrador(storage, { template: "cfdi", columns: ["fecha", "total"], pagos: null });
  const host = fakeHost();
  const instance = await mount(host, storage, servidor);
  await sleep(100);
  // Reparación C — La isla sí lee la lista de sesiones remotas del
  // RFC (GET /sesiones) para mostrarla en el selector; el borrador
  // retirado no se migra: ni PUT ni POST.
  assert.equal(servidor.llamadasDe("PUT", "/api/pagos/borrador").length, 0);
  assert.equal(servidor.llamadasDe("POST", "/api/pagos/sesiones").length, 0);
  assert.equal(servidor.llamadasDe("POST", "/api/pagos/empresas").length, 0);
  assert.ok(servidor.llamadas.every((llamada) => llamada.method === "GET" && llamada.ruta === "/api/pagos/sesiones"));
  // Y el borrador local sigue ahí: la migración no borra nada.
  assert.equal(loadTablasHibridoSession(storage).template, "cfdi");
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

// --- Aviso de borrador retirado ---
//
// El aviso de la Fase 5 anuncia el retiro de las plantillas pero no
// dice que las tablas guardadas con ellas se pierdan, y "el aviso del
// Paso 8" del plan no existe. El aviso se muestra al abrir el Creador
// con un borrador retirado con columnas, en el momento en que la tabla
// todavía está delante del usuario y se puede exportar: con filas, la
// exportación existe; sin filas, el aviso dice dónde volver a cargar
// los datos de origen en vez de prometer una exportación que el botón
// no puede cumplir (la exportación exige filas cargadas y el borrador
// solo guarda plantilla y columnas).

test("Fase 6 Paso 6: avisoBorradorRetirado dice el texto exacto por plantilla y por filas", () => {
  assert.equal(
    avisoBorradorRetirado("cfdi", true),
    "Esta tabla (CFDI) es de una plantilla retirada y dejará de verse. Expórtala a Excel (.xlsx) o CSV antes de cerrar la pestaña.",
  );
  assert.equal(
    avisoBorradorRetirado("cfdi", false),
    "Esta tabla (CFDI) es de una plantilla retirada y dejará de verse. La hoja está vacía porque no hay datos de origen cargados: vuelve a cargar los datos en CFDI 4.0 y la tabla volverá a verse para exportarla a Excel o CSV antes de cerrar la pestaña.",
  );
  assert.equal(
    avisoBorradorRetirado("conciliacion", false),
    "Esta tabla (Conciliación) es de una plantilla retirada y dejará de verse. La hoja está vacía porque no hay datos de origen cargados: vuelve a cargar los datos en Conciliación bancaria y la tabla volverá a verse para exportarla a Excel o CSV antes de cerrar la pestaña.",
  );
  assert.equal(
    avisoBorradorRetirado("polizas", false),
    "Esta tabla (Pólizas) es de una plantilla retirada y dejará de verse. La hoja está vacía porque no hay datos de origen cargados: vuelve a cargar los datos en Pólizas sugeridas y la tabla volverá a verse para exportarla a Excel o CSV antes de cerrar la pestaña.",
  );
  assert.equal(
    avisoBorradorRetirado("libro", false),
    "Esta tabla (Libro diario) es de una plantilla retirada y dejará de verse. La hoja está vacía porque no hay datos de origen cargados: vuelve a cargar los datos en Libro diario y la tabla volverá a verse para exportarla a Excel o CSV antes de cerrar la pestaña.",
  );
  // "vacia" nunca tiene filas: su variante no promete exportación.
  assert.equal(
    avisoBorradorRetirado("vacia", false),
    "Esta tabla (En blanco) es de una plantilla retirada y dejará de verse. No tiene filas que exportar.",
  );
  assert.equal(avisoBorradorRetirado("vacia", true), avisoBorradorRetirado("vacia", false));
  assert.equal(avisoBorradorRetirado("inexistente", true), "");
  assert.equal(avisoBorradorRetirado("", false), "");
});

const ANALISIS_CFDI = {
  facturas: [
    { fecha: "2026-11-03", rfcEmisor: "AAA010101AAA", rfcReceptor: "BBB020202BBB", uuid: "UUID-1", subtotal: 100, iva16: 16, total: 116 },
  ],
  conceptos: [],
};

test("Fase 6 Paso 6: borrador retirado con filas muestra el aviso con la exportación", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  sembrarBorrador(storage, { template: "cfdi", columns: [...TEMPLATES.cfdi], pagos: null });
  const host = fakeHost();
  const instance = await mount(host, storage, servidor, RFC, { getAnalysis: () => ANALISIS_CFDI });
  assert.equal(host.innerHTML.includes("th-aviso-borrador"), true);
  assert.equal(
    host.innerHTML.includes("Esta tabla (CFDI) es de una plantilla retirada y dejará de verse. Expórtala a Excel (.xlsx) o CSV antes de cerrar la pestaña."),
    true,
  );
  // El aviso de Libro sigue al lado: los dos avisos conviven.
  assert.equal(host.innerHTML.includes("th-aviso-libro"), true);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 6: borrador retirado sin filas dice dónde recargar los datos de origen", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  sembrarBorrador(storage, { template: "cfdi", columns: [...TEMPLATES.cfdi], pagos: null });
  const host = fakeHost();
  const instance = await mount(host, storage, servidor);
  assert.equal(host.innerHTML.includes("th-aviso-borrador"), true);
  assert.equal(
    host.innerHTML.includes("Esta tabla (CFDI) es de una plantilla retirada y dejará de verse. La hoja está vacía porque no hay datos de origen cargados: vuelve a cargar los datos en CFDI 4.0 y la tabla volverá a verse para exportarla a Excel o CSV antes de cerrar la pestaña."),
    true,
  );
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 6: el aviso no se muestra para un borrador de Pagos ni para el Creador vacío", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  const sesion = sesionLocal();
  sembrarBorrador(storage, {
    template: "vacia",
    columns: [],
    pagos: estadoPagos({ sesion, sesiones: { [RFC]: [sesion] } }),
  });
  const host = fakeHost();
  const instance = await mount(host, storage, servidor);
  assert.equal(host.innerHTML.includes("th-aviso-borrador"), false);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
  // Creador vacío: sin borrador, estado inicial "vacia" sin columnas.
  const storageVacio = fakeStorage();
  const hostVacio = fakeHost();
  const instanceVacio = await mount(hostVacio, storageVacio, servidor);
  assert.equal(hostVacio.innerHTML.includes("th-aviso-borrador"), false);
  assert.deepEqual(await instanceVacio.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
  // "vacia" sin columnas tampoco tiene nada que perder.
  const storageBlanco = fakeStorage();
  sembrarBorrador(storageBlanco, { template: "vacia", columns: [], pagos: null });
  const hostBlanco = fakeHost();
  const instanceBlanco = await mount(hostBlanco, storageBlanco, servidor);
  assert.equal(hostBlanco.innerHTML.includes("th-aviso-borrador"), false);
  assert.deepEqual(await instanceBlanco.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 6: el aviso reaparece al reabrir con el mismo borrador retirado", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  sembrarBorrador(storage, { template: "polizas", columns: [...TEMPLATES.polizas], pagos: null });
  const host = fakeHost();
  const instance = await mount(host, storage, servidor);
  assert.equal(host.innerHTML.includes("Pólizas sugeridas"), true);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
  const host2 = fakeHost();
  const instance2 = await mount(host2, storage, servidor);
  assert.equal(host2.innerHTML.includes("th-aviso-borrador"), true);
  assert.equal(
    host2.innerHTML.includes("vuelve a cargar los datos en Pólizas sugeridas"),
    true,
  );
  assert.deepEqual(await instance2.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});

test("Fase 6 Paso 6: un borrador En blanco con columnas avisa sin prometer exportación", async () => {
  const storage = fakeStorage();
  const servidor = new FakePagosServer();
  sembrarBorrador(storage, { template: "vacia", columns: ["fecha", "total"], pagos: null });
  const host = fakeHost();
  const instance = await mount(host, storage, servidor);
  assert.equal(host.innerHTML.includes("th-aviso-borrador"), true);
  assert.equal(
    host.innerHTML.includes("Esta tabla (En blanco) es de una plantilla retirada y dejará de verse. No tiene filas que exportar."),
    true,
  );
  assert.equal(host.innerHTML.includes("Expórtala a Excel"), false);
  assert.deepEqual(await instance.destroy("navigation"), []);
  resetTablasHibridoWorkspace();
});
