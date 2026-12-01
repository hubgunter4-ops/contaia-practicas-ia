// Fase 2, Paso 10 — Salto de Registro a Detalle.
//
// Al seleccionar una operación en Registro, Detalle se filtra a los
// documentos de esa operación y el breadcrumb interno muestra
// "viendo documentos de esta operación" con un botón para quitar el
// filtro; al quitarlo, Detalle vuelve a mostrar todos sus
// documentos. El filtro usa los enlaces del modelo (operacionId),
// nunca folios de texto: dos facturas pueden compartir folio en
// series distintas y el salto sigue siendo exacto. No se crea
// ninguna vista nueva: es un filtro sobre la Detalle existente que
// se compone con el filtro rápido por estado (Paso 8). El salto
// apunta a los ids del modelo cargado, así que se limpia cuando el
// modelo se reemplaza (nueva carga, cambio de RFC o de sesión).
//
// Los datos de prueba se construyen aquí mismo: los XML sintéticos
// como texto (mismo patrón del test de Detalle) y el ZIP del fixture
// del Paso 11 con su hoja de números esperados
// tests/fixtures/pagos-demo.esperado.json. Este test no escribe
// ninguna cifra del video como valor esperado en el código de
// producción: los conteos esperados se leen de la hoja o del modelo
// construido desde el fixture.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bindTablasHibridoWorkspace,
  breadcrumbPagos,
  cambiarPestanaPagos,
  cambiarRfcPagos,
  cambiarSesionPagos,
  cargarZipPagos,
  contenidoRejillaVentanaPagos,
  crearSesionPagos,
  filasDetallePagos,
  filasRegistroPagos,
  filtrarFilasDetallePorOperacion,
  quitarSaltoPagos,
  renderContenidoPestanaPagos,
  renderSaltoPagos,
  renderTablaRegistroPagos,
  resetTablasHibridoWorkspace,
  saltarADetallePagos,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { forma, monto, doctos?: [{ id, serie?, folio?, parcialidad?,
// ant?, pagado?, insoluto? }] }: un atributo omitido no se emite, y
// el parser lo lee como null (nunca inventa un valor).
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map(
      (p) =>
        `<pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="${p.forma}" MonedaP="MXN" Monto="${p.monto}">` +
        (p.doctos || [])
          .map(
            (d) =>
              `<pago20:DoctoRelacionado IdDocumento="${d.id}"${d.serie ? ` Serie="${d.serie}"` : ""}${d.folio ? ` Folio="${d.folio}"` : ""} MonedaDR="MXN"${d.parcialidad != null ? ` NumParcialidad="${d.parcialidad}"` : ""}${d.ant != null ? ` ImpSaldoAnt="${d.ant}"` : ""}${d.pagado != null ? ` ImpPagado="${d.pagado}"` : ""}${d.insoluto != null ? ` ImpSaldoInsoluto="${d.insoluto}"` : ""}/>`,
          )
          .join("") +
        `</pago20:Pago>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Fecha="2026-01-15T10:30:00" Total="0" TipoDeComprobante="P">
  <cfdi:Emisor Rfc="AAA010101AAA"/>
  <cfdi:Receptor Rfc="BBB010101BBB"/>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${uuid}" FechaTimbrado="2026-01-15T10:31:00"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="${total}"/>
      ${pagosXml}
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

async function modeloFixture() {
  const extraidos = await extractXmlEntries(ZIP_BYTES);
  const lote = parsePagosLote(extraidos.files);
  return buildPagosModel(lote);
}

// Breadcrumb completo: los tres niveles con valores.
function breadcrumbCompleto() {
  return breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" });
}

function filasTbody(html) {
  const cuerpo = html.split("<tbody>")[1].split("</tbody>")[0];
  return (cuerpo.match(/<tr/g) || []).length;
}

// F2 — La tabla ya no va incrustada en la pestaña: vive en la
// ventana flotante. El ayudante dibuja la pestaña y la rejilla de
// la ventana, como las ve el usuario con la ventana abierta.
function contenidoConVentana(args) {
  return renderContenidoPestanaPagos(args) + contenidoRejillaVentanaPagos(args);
}

test("salto: en el fixture, la operación que paga dos facturas muestra exactamente esas dos en Detalle", async () => {
  // Verificación inmediata del plan: elegir la operación que paga
  // dos facturas y comprobar que Detalle muestra exactamente esas
  // dos.
  const modelo = await modeloFixture();
  const filas = filasDetallePagos(modelo);
  assert.equal(filas.length, 10, "el fixture tiene 10 documentos");
  const operacionDoble = modelo.operaciones.find((op) => op.documentos.length === 2);
  assert.ok(operacionDoble, "el fixture tiene una operación que paga dos facturas");
  const saltadas = filtrarFilasDetallePorOperacion(filas, operacionDoble.id);
  assert.equal(saltadas.length, 2, "el salto deja exactamente las dos facturas de esa operación");
  assert.deepEqual(
    saltadas.map((fila) => fila.id).sort((a, b) => a - b),
    [...operacionDoble.documentos].sort((a, b) => a - b),
    "son los documentos de esa operación, ni uno más ni uno menos",
  );
  assert.ok(saltadas.every((fila) => fila.operacionId === operacionDoble.id), "todas pertenecen a la operación elegida");
  const carga = { estado: "lista", modelo };
  const html = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga, operacion: operacionDoble.id });
  assert.equal(filasTbody(html), 2, "Detalle muestra exactamente esas dos filas");
});

test("salto: el filtro usa los enlaces del modelo, no el folio de texto", async () => {
  // El criterio de paso bueno del plan: el salto es exacto también
  // cuando dos facturas comparten folio en series distintas. Si el
  // salto cruzara por folio de texto, las dos facturas se mezclarían.
  const lote = parsePagosLote([
    {
      name: "serie-a.xml",
      text: xmlPago("88888888-8888-4888-8888-888888888888", "500.00", [
        {
          forma: "03",
          monto: "500.00",
          doctos: [
            { id: "A0000000-0000-4000-8000-000000000010", serie: "A", folio: "1001", parcialidad: "1", ant: "500.00", pagado: "500.00", insoluto: "0.00" },
          ],
        },
      ]),
    },
    {
      name: "serie-b.xml",
      text: xmlPago("99999999-9999-4999-8999-999999999999", "200.00", [
        {
          forma: "03",
          monto: "200.00",
          doctos: [
            { id: "B0000000-0000-4000-8000-000000000011", serie: "B", folio: "1001", parcialidad: "1", ant: "700.00", pagado: "200.00", insoluto: "500.00" },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  const filas = filasDetallePagos(modelo);
  assert.equal(filas.length, 2);
  assert.equal(filas[0].folio, "1001", "las dos facturas comparten folio");
  assert.equal(filas[1].folio, "1001", "las dos facturas comparten folio");
  assert.notEqual(filas[0].serie, filas[1].serie, "pero están en series distintas");
  const soloA = filtrarFilasDetallePorOperacion(filas, filas[0].operacionId);
  assert.equal(soloA.length, 1, "el salto a la primera operación deja solo su factura");
  assert.equal(soloA[0].serie, "A");
  const soloB = filtrarFilasDetallePorOperacion(filas, filas[1].operacionId);
  assert.equal(soloB.length, 1, "el salto a la segunda operación deja solo su factura");
  assert.equal(soloB[0].serie, "B");
});

test("salto: sin operación devuelve todas las filas en el mismo orden; una operación sin documentos deja Detalle vacía", async () => {
  const modelo = await modeloFixture();
  const filas = filasDetallePagos(modelo);
  assert.deepEqual(filtrarFilasDetallePorOperacion(filas, null), filas, "sin salto, todas las filas");
  assert.deepEqual(filtrarFilasDetallePorOperacion(filas, undefined), filas, "sin salto, todas las filas");
  assert.deepEqual(filtrarFilasDetallePorOperacion(filas), filas, "sin argumento, todas las filas");
  assert.deepEqual(filtrarFilasDetallePorOperacion(null, 0), []);
  assert.deepEqual(filtrarFilasDetallePorOperacion([], 0), []);
  // Dos operaciones del fixture no pagan ningún documento: saltar a
  // una de ellas deja Detalle vacía, sin inventar filas.
  const sinDoctos = modelo.operaciones.find((op) => op.documentos.length === 0);
  assert.ok(sinDoctos, "el fixture tiene operaciones sin documentos");
  assert.deepEqual(filtrarFilasDetallePorOperacion(filas, sinDoctos.id), [], "una operación sin documentos no muestra filas");
  assert.deepEqual(filtrarFilasDetallePorOperacion(filas, 99), [], "una operación que no existe no muestra filas");
});

test("salto: saltarADetallePagos cambia la pestaña a Detalle y guarda la operación", () => {
  resetTablasHibridoWorkspace();
  try {
    assert.equal(tablasHibridoState.pagosOperacionDetalle, null, "el salto nace sin operación");
    cambiarPestanaPagos("registro");
    assert.equal(tablasHibridoState.pagosPestana, "registro");
    assert.equal(saltarADetallePagos(8), true, "saltar a una operación cambia algo");
    assert.equal(tablasHibridoState.pagosOperacionDetalle, 8);
    assert.equal(tablasHibridoState.pagosPestana, "detalle", "el salto cambia la pestaña a Detalle");
    assert.equal(saltarADetallePagos(8), false, "la misma operación con Detalle ya activa no cambia nada");
    assert.equal(saltarADetallePagos(3), true, "otra operación sí cambia el salto");
    assert.equal(tablasHibridoState.pagosOperacionDetalle, 3);
    assert.equal(saltarADetallePagos("3"), false, "un id de texto no es una operación del modelo");
    assert.equal(saltarADetallePagos(1.5), false, "un id no entero no es una operación del modelo");
    assert.equal(saltarADetallePagos(NaN), false, "NaN no es una operación del modelo");
    assert.equal(saltarADetallePagos(null), false, "null no es una operación del modelo");
    assert.equal(tablasHibridoState.pagosOperacionDetalle, 3, "tras los inválidos sigue la operación elegida");
  } finally {
    resetTablasHibridoWorkspace();
  }
  assert.equal(tablasHibridoState.pagosOperacionDetalle, null, "al restablecer no hay salto");
  assert.equal(tablasHibridoState.pagosPestana, "detalle", "al restablecer la pestaña vuelve a Detalle");
});

test("salto: quitarSaltoPagos devuelve Detalle a todos sus documentos", async () => {
  resetTablasHibridoWorkspace();
  try {
    saltarADetallePagos(8);
    assert.equal(tablasHibridoState.pagosOperacionDetalle, 8);
    assert.equal(quitarSaltoPagos(), true, "quitar el salto cambia algo");
    assert.equal(tablasHibridoState.pagosOperacionDetalle, null);
    assert.equal(tablasHibridoState.pagosPestana, "detalle", "quitar el salto no cambia de pestaña");
    assert.equal(quitarSaltoPagos(), false, "sin salto activo no hay nada que quitar");
  } finally {
    resetTablasHibridoWorkspace();
  }
  const modelo = await modeloFixture();
  const carga = { estado: "lista", modelo };
  const html = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga, operacion: null });
  assert.equal(filasTbody(html), 10, "sin salto, Detalle vuelve a mostrar sus 10 filas");
  assert.ok(!html.includes("data-th-pagos-salto-activo"), "sin salto no hay breadcrumb interno");
});

test("salto: con salto activo Detalle muestra el breadcrumb interno con su botón para quitarlo", async () => {
  const modelo = await modeloFixture();
  const carga = { estado: "lista", modelo };
  const operacionDoble = modelo.operaciones.find((op) => op.documentos.length === 2);
  const html = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga, operacion: operacionDoble.id });
  assert.ok(html.includes("data-th-pagos-salto-activo"), "con salto, Detalle muestra el breadcrumb interno");
  assert.ok(html.includes("viendo documentos de esta operación"), "el breadcrumb interno dice qué se está viendo");
  assert.ok(html.includes("data-th-pagos-quitar-salto"), "el breadcrumb interno trae el botón para quitar el filtro");
  assert.ok(html.includes("Quitar filtro"), "el botón dice qué hace");
  assert.equal(filasTbody(html), 2, "con salto, la tabla muestra solo los documentos de esa operación");
  assert.equal(renderSaltoPagos(null), "", "sin salto el breadcrumb interno no dibuja nada");
  assert.ok(renderSaltoPagos(operacionDoble.id).includes("viendo documentos de esta operación"));
});

test("salto: el salto se compone con el filtro rápido por estado", async () => {
  // Una operación con dos documentos, uno liquidado y uno con
  // saldo: con el salto activo, la barra del filtro cuenta solo los
  // documentos de esa operación y el filtro por estado se aplica
  // sobre ellos, sin recalcular nada.
  const lote = parsePagosLote([
    {
      name: "dos-estados.xml",
      text: xmlPago("AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA", "600.00", [
        {
          forma: "03",
          monto: "600.00",
          doctos: [
            { id: "A0000000-0000-4000-8000-000000000012", serie: "A", folio: "1", parcialidad: "1", ant: "400.00", pagado: "400.00", insoluto: "0.00" },
            { id: "A0000000-0000-4000-8000-000000000013", serie: "A", folio: "2", parcialidad: "1", ant: "300.00", pagado: "200.00", insoluto: "100.00" },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  const carga = { estado: "lista", modelo };
  const operacionId = modelo.operaciones[0].id;
  const todas = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga, operacion: operacionId, filtro: "todas" });
  assert.equal(filasTbody(todas), 2, "con el salto y sin filtro de estado, las dos facturas");
  assert.ok(todas.includes("Todas (2)"), "la barra cuenta solo los documentos del salto");
  assert.ok(todas.includes("Liquidadas (1)"), "uno liquidado dentro del salto");
  assert.ok(todas.includes("Con saldo (1)"), "uno con saldo dentro del salto");
  const liquidadas = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga, operacion: operacionId, filtro: "liquidadas" });
  assert.equal(filasTbody(liquidadas), 1, "el salto y el filtro liquidadas dejan solo la factura liquidada");
  const conSaldo = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga, operacion: operacionId, filtro: "con saldo" });
  assert.equal(filasTbody(conSaldo), 1, "el salto y el filtro con saldo dejan solo la factura con saldo");
});

test("salto: sin carga o con la jerarquía incompleta no hay salto ni tabla", async () => {
  const modelo = await modeloFixture();
  const operacionDoble = modelo.operaciones.find((op) => op.documentos.length === 2);
  const sinCarga = renderContenidoPestanaPagos({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga: null, operacion: operacionDoble.id });
  assert.ok(sinCarga.includes("Sin carga todavía"), "sin carga Detalle queda vacía con su motivo");
  assert.ok(!sinCarga.includes("data-th-pagos-salto-activo"), "sin carga no hay breadcrumb interno");
  assert.ok(!sinCarga.includes("data-th-pagos-detalle"), "sin carga no hay tabla");
  const sinSesion = breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: null });
  const incompleta = renderContenidoPestanaPagos({ pestana: "detalle", breadcrumb: sinSesion, carga: { estado: "lista", modelo }, operacion: operacionDoble.id });
  assert.ok(incompleta.includes("Falta elegir o crear una sesión"), "el motivo es el del primer nivel que falta");
  assert.ok(!incompleta.includes("data-th-pagos-salto-activo"), "con la jerarquía incompleta no hay breadcrumb interno");
  assert.ok(!incompleta.includes("data-th-pagos-detalle"), "con la jerarquía incompleta no hay tabla");
});

test("salto: Registro muestra el botón de salto en el número de operación", async () => {
  const modelo = await modeloFixture();
  const html = renderTablaRegistroPagos(filasRegistroPagos(modelo));
  assert.equal((html.match(/data-th-pagos-salto="/g) || []).length, 11, "cada operación tiene su botón de salto");
  assert.ok(html.includes(`data-th-pagos-salto="8"`), "la operación que paga dos facturas tiene su botón");
  assert.ok(html.includes(">OP-2026-009<"), "el botón muestra el número de operación");
  // Las dos operaciones en efectivo no traen NumOperacion: el botón
  // dice "Ver documentos" y la operación se puede elegir igual (el
  // salto usa su id interno, no el número visible).
  assert.ok(html.includes(`data-th-pagos-salto="0"`), "la primera operación en efectivo tiene su botón");
  assert.ok(html.includes(`data-th-pagos-salto="1"`), "la segunda operación en efectivo tiene su botón");
  assert.equal((html.match(/>Ver documentos</g) || []).length, 2, "las dos operaciones sin número dicen qué hace su botón");
  // Las ocho columnas siguen siendo ocho: el botón vive dentro de
  // la columna de número de operación, no es una columna nueva.
  const head = html.split("<thead>")[1].split("</thead>")[0];
  assert.equal((head.match(/<th>/g) || []).length, 8, "Registro sigue con sus ocho columnas");
});

test("salto: cambiar de RFC, de sesión o crear sesión limpia el salto", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.clientId = "AAA010101AAA";
    // Cambiar de RFC limpia el salto con las tablas del RFC anterior.
    saltarADetallePagos(8);
    assert.equal(cambiarRfcPagos("BBB010101BBB"), true);
    assert.equal(tablasHibridoState.pagosOperacionDetalle, null, "al cambiar de RFC no hay salto");
    assert.equal(cambiarRfcPagos("BBB010101BBB"), false, "el mismo RFC no cambia nada");
    // Cambiar de sesión limpia el salto con la carga de la sesión
    // anterior: dos sesiones no comparten ni una fila.
    tablasHibridoState.clientId = "AAA010101AAA";
    crearSesionPagos("Cobranza enero");
    crearSesionPagos("Cobranza febrero");
    saltarADetallePagos(8);
    assert.equal(cambiarSesionPagos("sesion-1"), true);
    assert.equal(tablasHibridoState.pagosOperacionDetalle, null, "al cambiar de sesión no hay salto");
    // Crear una sesión nueva también limpia el salto.
    saltarADetallePagos(8);
    assert.equal(crearSesionPagos("Cobranza marzo").ok, true);
    assert.equal(tablasHibridoState.pagosOperacionDetalle, null, "al crear sesión no hay salto");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("salto: una carga nueva limpia el salto del modelo anterior", async () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosSesion = { nombre: "Cobranza enero" };
    saltarADetallePagos(8);
    assert.equal(tablasHibridoState.pagosOperacionDetalle, 8);
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.ok(modelo, "la carga nueva deja su modelo");
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
    assert.equal(tablasHibridoState.pagosOperacionDetalle, null, "la carga nueva limpia el salto: sus ids son de otro modelo");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

// El bind se prueba con un host falso mínimo: registra los listeners
// y dispara el click con un objetivo falso. Node no tiene Element,
// así que el test lo define de forma temporal y lo restaura.
function hostFalso() {
  const listeners = {};
  return {
    listeners,
    querySelector: () => null,
    addEventListener: (type, handler) => {
      (listeners[type] ||= []).push(handler);
    },
    removeEventListener: () => {},
  };
}

function conElemento(fn) {
  const ElementPrevio = globalThis.Element;
  globalThis.Element = class Element {};
  try {
    return fn();
  } finally {
    if (ElementPrevio === undefined) delete globalThis.Element;
    else globalThis.Element = ElementPrevio;
  }
}

function objetivoSalto(id) {
  const boton = {
    disabled: false,
    getAttribute: (nombre) => (nombre === "data-th-pagos-salto" ? String(id) : null),
  };
  class Objetivo extends globalThis.Element {
    closest(sel) {
      return sel === "[data-th-pagos-salto]" ? boton : null;
    }
  }
  return new Objetivo();
}

function objetivoQuitarSalto() {
  const boton = {
    disabled: false,
    getAttribute: () => null,
  };
  class Objetivo extends globalThis.Element {
    closest(sel) {
      return sel === "[data-th-pagos-quitar-salto]" ? boton : null;
    }
  }
  return new Objetivo();
}

test("salto: el clic en una operación salta a Detalle y repinta; el clic en Quitar filtro quita el salto", () => {
  resetTablasHibridoWorkspace();
  try {
    cambiarPestanaPagos("registro");
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoSalto(8) });
    });
    assert.equal(tablasHibridoState.pagosOperacionDetalle, 8);
    assert.equal(tablasHibridoState.pagosPestana, "detalle", "el clic salta a la pestaña Detalle");
    assert.equal(avisos, 1, "el salto repinta una vez");
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoSalto(8) });
    });
    assert.equal(avisos, 1, "clicar la misma operación con Detalle ya activa no repinta");
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoQuitarSalto() });
    });
    assert.equal(tablasHibridoState.pagosOperacionDetalle, null, "Quitar filtro quita el salto");
    assert.equal(tablasHibridoState.pagosPestana, "detalle", "quitar el salto no cambia de pestaña");
    assert.equal(avisos, 2, "quitar el salto repinta una vez");
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoQuitarSalto() });
    });
    assert.equal(avisos, 2, "quitar sin salto activo no repinta");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
