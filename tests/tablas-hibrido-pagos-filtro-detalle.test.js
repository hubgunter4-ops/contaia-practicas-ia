// Fase 2, Paso 8 — Filtro rápido por estado.
//
// Sobre Detalle, dos filtros ("liquidadas" y "con saldo") que
// filtran por el estado ya derivado del modelo (Fase 1, Paso 9),
// sin recalcular nada en la vista; "todas" quita el filtro. Los dos
// filtros suman el total de filas y ninguno deja filas del otro
// estado, y los conteos cuadran con el reporte de parseo. Un
// documento sin estado derivado (insoluto ausente en el XML) solo
// aparece en "todas". Sin carga, la pestaña queda vacía con su
// motivo, sin filtro ni tabla.
//
// Los datos de prueba se construyen aquí mismo: los XML sintéticos
// como texto (mismo patrón del test de Detalle) y el ZIP del fixture
// del Paso 11 con su hoja de números esperados
// tests/fixtures/pagos-demo.esperado.json. Este test no escribe
// ninguna cifra del video como valor esperado en el código de
// producción: los conteos esperados se leen de la hoja.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bindTablasHibridoWorkspace,
  breadcrumbPagos,
  cambiarFiltroDetallePagos,
  conteosFiltroDetallePagos,
  contenidoRejillaVentanaPagos,
  filtrarFilasDetallePagos,
  filasDetallePagos,
  renderContenidoPestanaPagos,
  renderFiltroDetallePagos,
  reporteParseoPagos,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"));

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { forma, monto, doctos?: [{ id, serie?, folio?, parcialidad?,
// ant?, pagado?, insoluto? }] }: un atributo omitido no se emite, y
// el parser lo lee como null (nunca inventa un valor). Un pago en
// efectivo no trae datos bancarios.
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

test("filtro: los dos filtros suman el total de filas y ninguno deja filas del otro estado", async () => {
  const modelo = await modeloFixture();
  const filas = filasDetallePagos(modelo);
  assert.equal(filas.length, 10, "el fixture tiene 10 documentos");
  const liquidadas = filtrarFilasDetallePagos(filas, "liquidadas");
  const conSaldo = filtrarFilasDetallePagos(filas, "con saldo");
  assert.equal(liquidadas.length, ESPERADO.estados.liquidado, "7 liquidadas según la hoja de números esperados");
  assert.equal(conSaldo.length, ESPERADO.estados.conSaldo, "3 con saldo según la hoja de números esperados");
  assert.equal(liquidadas.length + conSaldo.length, filas.length, "los dos filtros suman el total de filas");
  assert.ok(liquidadas.every((fila) => fila.estado === "liquidado"), "el filtro liquidadas no deja ninguna fila con saldo");
  assert.ok(conSaldo.every((fila) => fila.estado === "con saldo"), "el filtro con saldo no deja ninguna fila liquidada");
  // La unión de los dos filtros es exactamente la tabla completa.
  const ids = new Set([...liquidadas, ...conSaldo].map((fila) => fila.id));
  assert.equal(ids.size, 10, "ninguna fila se pierde ni se duplica al filtrar");
  assert.deepEqual([...ids].sort((a, b) => a - b), filas.map((fila) => fila.id).sort((a, b) => a - b));
});

test("filtro: todas devuelve las 10 filas en el mismo orden; un valor inválido también", async () => {
  const modelo = await modeloFixture();
  const filas = filasDetallePagos(modelo);
  assert.deepEqual(filtrarFilasDetallePagos(filas, "todas"), filas, "todas quita el filtro sin reordenar");
  assert.deepEqual(filtrarFilasDetallePagos(filas, "otro"), filas, "un filtro inválido no esconde filas");
  assert.deepEqual(filtrarFilasDetallePagos(filas), filas, "sin filtro, todas");
  assert.deepEqual(filtrarFilasDetallePagos(null, "liquidadas"), []);
  assert.deepEqual(filtrarFilasDetallePagos([], "con saldo"), []);
});

test("filtro: los conteos cuadran con el reporte de parseo y con la hoja", async () => {
  const modelo = await modeloFixture();
  const filas = filasDetallePagos(modelo);
  const conteos = conteosFiltroDetallePagos(filas);
  assert.deepEqual(conteos, {
    todas: ESPERADO.documentos,
    liquidadas: ESPERADO.estados.liquidado,
    conSaldo: ESPERADO.estados.conSaldo,
  });
  // Criterio de paso bueno del plan: los conteos de los filtros
  // cuadran con el reporte de parseo (documentos: 10).
  const reporte = reporteParseoPagos({ modelo, errores: [], total: 15 });
  assert.equal(reporte.documentos, 10);
  assert.equal(conteos.todas, reporte.documentos, "el total del filtro es el número de documentos del reporte");
  assert.equal(conteos.liquidadas + conteos.conSaldo, reporte.documentos, "los dos filtros suman los documentos del reporte");
  assert.deepEqual(conteosFiltroDetallePagos(null), { todas: 0, liquidadas: 0, conSaldo: 0 });
});

test("filtro: una fila sin estado derivado solo aparece en todas", async () => {
  const lote = parsePagosLote([
    {
      name: "sin-estado.xml",
      text: xmlPago("66666666-6666-4666-8666-666666666666", "100.00", [
        {
          forma: "01",
          monto: "100.00",
          doctos: [
            // Sin ImpSaldoInsoluto: el estado queda en null.
            { id: "A0000000-0000-4000-8000-000000000007", serie: "A", folio: "1", parcialidad: "1", ant: "100.00", pagado: "100.00" },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  const filas = filasDetallePagos(modelo);
  assert.equal(filas.length, 1);
  assert.equal(filas[0].estado, null);
  assert.deepEqual(conteosFiltroDetallePagos(filas), { todas: 1, liquidadas: 0, conSaldo: 0 });
  assert.equal(filtrarFilasDetallePagos(filas, "liquidadas").length, 0, "sin estado no se la inventa liquidada");
  assert.equal(filtrarFilasDetallePagos(filas, "con saldo").length, 0, "sin estado no se la inventa con saldo");
  assert.equal(filtrarFilasDetallePagos(filas, "todas").length, 1, "en todas sí aparece");
});

test("filtro: la barra muestra los tres botones en orden, con su conteo y la activa marcada", async () => {
  const modelo = await modeloFixture();
  const filas = filasDetallePagos(modelo);
  const html = renderFiltroDetallePagos(filas, "todas");
  const orden = ["Todas (10)", "Liquidadas (7)", "Con saldo (3)"];
  let ultimo = -1;
  for (const etiqueta of orden) {
    const posicion = html.indexOf(etiqueta);
    assert.ok(posicion > ultimo, `el botón ${etiqueta} está en su sitio, en orden`);
    ultimo = posicion;
  }
  assert.equal((html.match(/data-th-pagos-filtro-detalle/g) || []).length, 3, "ni un filtro más: el plan no pide otros");
  assert.ok(html.includes(`data-th-pagos-filtro-detalle="todas" aria-pressed="true"`), "todas nace activa");
  assert.ok(html.includes(`class="th-pagos-filtro-detalle is-activa" data-th-pagos-filtro-detalle="todas"`), "la activa lleva is-activa");
  assert.ok(html.includes(`data-th-pagos-filtro-detalle="liquidadas" aria-pressed="false"`), "las demás van sin pulsar");
  const htmlLiquidadas = renderFiltroDetallePagos(filas, "liquidadas");
  assert.ok(htmlLiquidadas.includes(`data-th-pagos-filtro-detalle="liquidadas" aria-pressed="true"`), "con liquidadas, esa es la activa");
  assert.ok(htmlLiquidadas.includes(`data-th-pagos-filtro-detalle="todas" aria-pressed="false"`), "todas deja de ser la activa");
  assert.ok(renderFiltroDetallePagos(filas, "otro").includes(`data-th-pagos-filtro-detalle="todas" aria-pressed="true"`), "un filtro inválido dibuja todas como activa");
  assert.ok(renderFiltroDetallePagos(null).includes("Todas (0)"), "sin filas los conteos son cero");
});

test("filtro: cambiarFiltroDetallePagos solo acepta los tres valores", () => {
  resetTablasHibridoWorkspace();
  try {
    assert.equal(tablasHibridoState.pagosFiltroDetalle, "todas", "el filtro nace en todas");
    assert.equal(cambiarFiltroDetallePagos("liquidadas"), true);
    assert.equal(tablasHibridoState.pagosFiltroDetalle, "liquidadas");
    assert.equal(cambiarFiltroDetallePagos("liquidadas"), false, "el mismo filtro no cambia nada");
    assert.equal(cambiarFiltroDetallePagos("con saldo"), true);
    assert.equal(cambiarFiltroDetallePagos("liquidado"), false, "'liquidado' es el estado del modelo, no la clave del filtro");
    assert.equal(cambiarFiltroDetallePagos("otro"), false, "un valor inválido no cambia nada");
    assert.equal(tablasHibridoState.pagosFiltroDetalle, "con saldo", "tras los inválidos sigue en con saldo");
    assert.equal(cambiarFiltroDetallePagos("todas"), true, "todas quita el filtro");
  } finally {
    resetTablasHibridoWorkspace();
  }
  assert.equal(tablasHibridoState.pagosFiltroDetalle, "todas", "al restablecer vuelve a todas");
});

test("filtro: con carga, Detalle muestra la barra y solo las filas del estado elegido", async () => {
  const modelo = await modeloFixture();
  const carga = { estado: "lista", modelo };
  const liquidadas = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga, filtro: "liquidadas" });
  assert.ok(liquidadas.includes("data-th-pagos-filtros-detalle"), "con carga, Detalle muestra la barra del filtro");
  assert.ok(liquidadas.includes("Liquidadas (7)"), "la barra muestra sus conteos");
  assert.equal(filasTbody(liquidadas), 7, "con liquidadas la tabla muestra 7 filas");
  assert.ok(liquidadas.includes("liquidado"), "las filas son liquidadas");
  assert.ok(!liquidadas.includes(">con saldo<"), "ninguna fila con saldo se cuela en el filtro liquidadas");
  const conSaldo = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga, filtro: "con saldo" });
  assert.equal(filasTbody(conSaldo), 3, "con saldo la tabla muestra 3 filas");
  assert.ok(!conSaldo.includes(">liquidado<"), "ninguna fila liquidada se cuela en el filtro con saldo");
  const todas = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga, filtro: "todas" });
  assert.equal(filasTbody(todas), 10, "al quitar el filtro vuelven las 10 filas");
  const porDefecto = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga });
  assert.equal(filasTbody(porDefecto), 10, "sin filtro, Detalle muestra todas");
  const registro = contenidoConVentana({ pestana: "registro", breadcrumb: breadcrumbCompleto(), carga, filtro: "liquidadas" });
  assert.ok(!registro.includes("data-th-pagos-filtros-detalle"), "el filtro es solo de Detalle: Registro no lo lleva");
  // Fase 2, Paso 9 — Registro ya no dice cuándo llega su tabla:
  // la muestra, con sus 11 filas, sin el filtro de Detalle.
  assert.ok(registro.includes(`data-th-pagos-registro`), "con carga, Registro muestra su tabla");
  assert.equal(filasTbody(registro), 11);
  assert.ok(!registro.includes("La tabla Registro se construye en el Paso 9."), "Registro ya no dice cuándo llega su tabla");
});

test("filtro: el filtro sigue el estado derivado, nunca lo recalcula", async () => {
  // El caso del Paso 6 de la Fase 1: Ant 1000, Pagado 400, Insoluto
  // 999 en el XML (no 600). El modelo lo deriva como "con saldo" y
  // el filtro lo sigue: aparece en "con saldo", nunca en
  // "liquidadas", aunque Ant - Pagado no sea 999.
  const lote = parsePagosLote([
    {
      name: "uno.xml",
      text: xmlPago("77777777-7777-4777-8777-777777777777", "400.00", [
        {
          forma: "03",
          monto: "400.00",
          doctos: [
            { id: "A0000000-0000-4000-8000-000000000008", serie: "A", folio: "9", parcialidad: "1", ant: "1000.00", pagado: "400.00", insoluto: "999.00" },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  const filas = filasDetallePagos(modelo);
  assert.equal(filas[0].estado, "con saldo", "el estado es el derivado del modelo");
  assert.equal(filtrarFilasDetallePagos(filas, "con saldo").length, 1);
  assert.equal(filtrarFilasDetallePagos(filas, "liquidadas").length, 0, "el filtro no recalcula el estado con otro criterio");
});

test("filtro: sin carga la pestaña queda vacía con su motivo, sin filtro ni tabla", () => {
  const detalle = renderContenidoPestanaPagos({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga: { estado: "vacia", modelo: null }, filtro: "liquidadas" });
  assert.ok(detalle.includes("Sin carga todavía"), "sin carga Detalle queda vacía con su motivo");
  assert.ok(!detalle.includes("data-th-pagos-filtros-detalle"), "sin carga no hay barra de filtro");
  assert.ok(!detalle.includes("data-th-pagos-detalle"), "sin carga no hay tabla");
});

test("filtro: con la jerarquía incompleta no hay filtro ni tabla", async () => {
  const modelo = await modeloFixture();
  const carga = { estado: "lista", modelo };
  const breadcrumb = breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: null });
  const html = renderContenidoPestanaPagos({ pestana: "detalle", breadcrumb, carga, filtro: "liquidadas" });
  assert.ok(html.includes("Falta elegir o crear una sesión"), "el contenido muestra el motivo del breadcrumb");
  assert.ok(!html.includes("data-th-pagos-filtros-detalle"), "con la jerarquía incompleta no hay barra de filtro");
  assert.ok(!html.includes("data-th-pagos-detalle"), "con la jerarquía incompleta no hay tabla");
  resetTablasHibridoWorkspace();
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

function objetivoFiltro(clave) {
  const boton = {
    disabled: false,
    getAttribute: (nombre) => (nombre === "data-th-pagos-filtro-detalle" ? clave : null),
  };
  class Objetivo extends globalThis.Element {
    closest(sel) {
      return sel === "[data-th-pagos-filtro-detalle]" ? boton : null;
    }
  }
  return new Objetivo();
}

test("filtro: el clic en Liquidadas cambia el filtro y repinta una vez", () => {
  resetTablasHibridoWorkspace();
  try {
    const host = hostFalso();
    let avisos = 0;
    bindTablasHibridoWorkspace(host, { onUpdate: () => { avisos += 1; } });
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoFiltro("liquidadas") });
    });
    assert.equal(tablasHibridoState.pagosFiltroDetalle, "liquidadas");
    assert.equal(avisos, 1, "el cambio repinta una vez");
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoFiltro("liquidadas") });
    });
    assert.equal(avisos, 1, "clicar el filtro ya activo no repinta");
    conElemento(() => {
      host.listeners.click[0]({ target: objetivoFiltro("todas") });
    });
    assert.equal(tablasHibridoState.pagosFiltroDetalle, "todas");
    assert.equal(avisos, 2, "quitar el filtro repinta una vez");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
