// Fase 2, Paso 9 — Columnas y orden de Registro.
//
// La vista Registro muestra una fila por operación del modelo, con
// las ocho columnas del plan en su orden: fecha de pago, forma de
// pago (clave SAT y nombre del catálogo c_FormaPago), moneda, monto,
// número de operación y datos bancarios (banco, cuenta ordenante y
// beneficiaria), vacíos sin error cuando el XML no los trae. No se
// agrupa ni se totaliza en esta vista: los totales son del Resumen
// (Fase 4). Orden por defecto: por fechaPago descendente (spec §9
// Vista 3). La tabla lee el modelo tal cual, sin renombrar campos;
// sin carga, la pestaña queda vacía con su motivo (reutilizando
// renderContenidoPestanaPagos, sin duplicar la lógica de vacío).
// Nunca se inventan filas.
//
// Los datos de prueba se construyen aquí mismo: los XML sintéticos
// como texto (mismo patrón del test del modelo) y el ZIP del fixture
// del Paso 11 con su hoja de números esperados
// tests/fixtures/pagos-demo.esperado.json. Este test no escribe
// ninguna cifra del video como valor esperado en el código de
// producción: los importes esperados se leen de la hoja o del modelo
// construido desde el fixture, y las sumas por forma de pago se
// calculan aquí (en el test, no en la vista) para comprobarlas.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  breadcrumbPagos,
  contenidoRejillaVentanaPagos,
  enmascararCuenta,
  filasRegistroPagos,
  nombreFormaPago,
  renderContenidoPestanaPagos,
  renderTablaRegistroPagos,
  resetTablasHibridoWorkspace,
} from "../src/tablas-hibrido/workspace.js";
import { extractXmlEntries } from "../src/tablas-hibrido/pagos/core/zip.js";
import { parsePagosLote } from "../src/tablas-hibrido/pagos/core/parser.js";
import { buildPagosModel } from "../src/tablas-hibrido/pagos/core/model.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"));

// Un XML de pago compacto pero realista: CFDI 4.0 + Complemento de
// Recepción de Pagos 2.0 + timbre. `pagos` es una lista de
// { forma, monto, fechaPago?, operacion?, banco? }: un atributo
// omitido no se emite, y el parser lo lee como null (nunca inventa
// un valor). banco: null (efectivo, sin datos bancarios) o "cheque"
// (solo NumOperacion) o "transferencia" (datos bancarios completos)
// o { nombre } para un banco con el nombre dado. Un pago en efectivo
// no trae datos bancarios.
function xmlPago(uuid, total, pagos) {
  const pagosXml = pagos
    .map((p) => {
      const fechaAttr = p.fechaPago === undefined ? "" : ` FechaPago="${p.fechaPago}"`;
      const operacionAttr = p.operacion == null ? "" : ` NumOperacion="${p.operacion}"`;
      let bancoAttrs = "";
      if (p.banco === "transferencia") {
        bancoAttrs = ` RfcEmisorCtaOrd="AAA010101AAA" NomBancoOrdExt="BANCO EJEMPLO" CtaOrdenante="1234567890" RfcEmisorCtaBen="BBB010101BBB" CtaBeneficiario="0987654321"`;
      } else if (p.banco && typeof p.banco === "object") {
        bancoAttrs = ` RfcEmisorCtaOrd="AAA010101AAA" NomBancoOrdExt="${p.banco.nombre}" CtaOrdenante="1234567890" RfcEmisorCtaBen="BBB010101BBB" CtaBeneficiario="0987654321"`;
      }
      const doctos = (p.doctos || [])
        .map(
          (d) =>
            `<pago20:DoctoRelacionado IdDocumento="${d.id}" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="${d.ant}" ImpPagado="${d.pagado}" ImpSaldoInsoluto="${d.insoluto}"/>`,
        )
        .join("");
      return `<pago20:Pago${fechaAttr} FormaDePagoP="${p.forma}" MonedaP="MXN" Monto="${p.monto}"${operacionAttr}${bancoAttrs}>${doctos}</pago20:Pago>`;
    })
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

function encabezados(html) {
  const head = html.split("<thead>")[1].split("</thead>")[0];
  return [...head.matchAll(/<th>(.*?)<\/th>/g)].map((m) => m[1]);
}

test("registro: el fixture da 11 filas, una por operación, con sus campos", async () => {
  const modelo = await modeloFixture();
  assert.equal(modelo.operaciones.length, 11);
  const filas = filasRegistroPagos(modelo);
  assert.equal(filas.length, 11, "una fila por operación, sin inventar ni perder ninguna");
  // Verificación campo a campo contra el modelo (que es el fixture):
  // cada fila es una operación tal cual, sin renombrar ni recalcular.
  const porId = new Map(modelo.operaciones.map((op) => [op.id, op]));
  for (const fila of filas) {
    const operacion = porId.get(fila.id);
    assert.ok(operacion, "la fila es una operación del modelo");
    assert.equal(fila.complementoId, operacion.complementoId);
    assert.deepEqual(fila.documentos, operacion.documentos, "la fila sabe qué documentos paga");
    assert.equal(fila.fechaPago, operacion.fechaPago);
    assert.equal(fila.formaPago, operacion.formaPago);
    assert.equal(fila.moneda, operacion.moneda);
    assert.equal(fila.monto, operacion.monto);
    assert.equal(fila.numOperacion, operacion.numOperacion);
    assert.equal(fila.nomBancoOrdExt, operacion.nomBancoOrdExt);
    assert.equal(fila.ctaOrdenante, operacion.ctaOrdenante);
    assert.equal(fila.ctaBeneficiario, operacion.ctaBeneficiario);
  }
});

test("registro: las columnas van en el orden del plan (exactamente 8 encabezados)", async () => {
  const modelo = await modeloFixture();
  const html = renderTablaRegistroPagos(filasRegistroPagos(modelo));
  assert.deepEqual(encabezados(html), [
    "Fecha de pago",
    "Forma de pago",
    "Moneda",
    "Monto",
    "Número de operación",
    "Banco",
    "Cuenta ordenante",
    "Cuenta beneficiaria",
  ]);
});

test("registro: el orden por defecto es por fechaPago descendente", async () => {
  const modelo = await modeloFixture();
  const filas = filasRegistroPagos(modelo);
  assert.equal(filas[0].fechaPago, "2026-01-14T10:00:00", "la operación más reciente va primero");
  assert.equal(filas[filas.length - 1].fechaPago, "2026-01-05T09:00:00", "la más antigua va al final");
  const fechas = filas.map((fila) => fila.fechaPago);
  const ordenadas = [...fechas].sort().reverse();
  assert.deepEqual(fechas, ordenadas);
});

test("registro: la forma de pago muestra su clave y su nombre del catálogo c_FormaPago", async () => {
  assert.equal(nombreFormaPago("01"), "Efectivo");
  assert.equal(nombreFormaPago("02"), "Cheque nominativo");
  assert.equal(nombreFormaPago("03"), "Transferencia electrónica de fondos");
  assert.equal(nombreFormaPago("77"), null, "una clave fuera del catálogo no tiene nombre inventado");
  assert.equal(nombreFormaPago(null), null);
  const modelo = await modeloFixture();
  const html = renderTablaRegistroPagos(filasRegistroPagos(modelo));
  assert.ok(html.includes("01 — Efectivo"), "efectivo con clave y nombre");
  assert.ok(html.includes("02 — Cheque nominativo"), "cheque con clave y nombre");
  assert.ok(html.includes("03 — Transferencia electrónica de fondos"), "transferencia con clave y nombre");
  // Una clave fuera del catálogo se muestra sola, sin nombre inventado.
  const xml = xmlPago("30000000-0000-4000-8000-000000000001", "100.00", [
    { fechaPago: "2026-01-14T09:00:00", forma: "77", monto: "100.00" },
  ]);
  const lote = parsePagosLote([{ name: "rara.xml", text: xml }]);
  const modeloRaro = buildPagosModel(lote);
  const htmlRaro = renderTablaRegistroPagos(filasRegistroPagos(modeloRaro));
  assert.ok(htmlRaro.includes(">77<"), "la clave desconocida se muestra sola");
  assert.ok(!htmlRaro.includes("77 —"), "sin nombre inventado para la clave desconocida");
});

test("registro: los montos por forma de pago suman a mano lo de la hoja de números esperados", async () => {
  const modelo = await modeloFixture();
  const filas = filasRegistroPagos(modelo);
  // Verificación inmediata del plan: 11 filas, con los montos por
  // forma de pago sumando a mano. La suma se hace aquí, en el test:
  // la vista no totaliza (eso es el Resumen, Fase 4).
  const sumas = {};
  for (const fila of filas) {
    sumas[fila.formaPago] = sumas[fila.formaPago] || { operaciones: 0, centavos: 0 };
    sumas[fila.formaPago].operaciones += 1;
    sumas[fila.formaPago].centavos += Math.round(fila.monto * 100);
  }
  for (const clave of ["01", "02", "03"]) {
    const esperado = ESPERADO.porFormaPago[clave];
    assert.equal(sumas[clave].operaciones, esperado.operaciones, `forma ${clave}: operaciones`);
    assert.equal(sumas[clave].centavos, Math.round(esperado.importe * 100), `forma ${clave}: importe`);
  }
  const html = renderTablaRegistroPagos(filas);
  assert.equal(filasTbody(html), 11, "la tabla tiene 11 filas y ninguna fila de totales");
  assert.ok(!html.includes("7703"), "la vista no inventa el total");
});

test("registro: los datos bancarios se muestran enmascarados y el efectivo queda vacío sin error", async () => {
  assert.equal(enmascararCuenta("1234567890"), "••••7890");
  assert.equal(enmascararCuenta("0987654321"), "••••4321");
  assert.equal(enmascararCuenta("1234"), "1234", "una cuenta de 4 dígitos ya son sus últimos 4");
  assert.equal(enmascararCuenta(null), null);
  assert.equal(enmascararCuenta(""), null);
  const modelo = await modeloFixture();
  const html = renderTablaRegistroPagos(filasRegistroPagos(modelo));
  assert.ok(html.includes("BANCO EJEMPLO"), "la transferencia muestra su banco");
  assert.ok(html.includes("••••7890"), "la cuenta ordenante muestra solo sus últimos 4 dígitos");
  assert.ok(html.includes("••••4321"), "la cuenta beneficiaria muestra solo sus últimos 4 dígitos");
  assert.ok(!html.includes("1234567890"), "la cuenta ordenante completa nunca se ve en pantalla");
  assert.ok(!html.includes("0987654321"), "la cuenta beneficiaria completa nunca se ve en pantalla");
  // El pago en efectivo no trae datos bancarios: queda vacío, sin error.
  const filas = filasRegistroPagos(modelo);
  const efectivo = filas.filter((fila) => fila.formaPago === "01");
  assert.equal(efectivo.length, 2);
  for (const fila of efectivo) {
    assert.equal(fila.nomBancoOrdExt, null);
    assert.equal(fila.ctaOrdenante, null);
    assert.equal(fila.ctaBeneficiario, null);
  }
  assert.ok(html.includes("<td>—</td>"), "los datos que faltan se muestran como «—»");
});

test("registro: los valores que faltan se muestran como «—»", async () => {
  const xml = xmlPago("30000000-0000-4000-8000-000000000002", "700.00", [
    // Sin NumOperacion, sin datos bancarios y sin fecha de pago.
    { forma: "01", monto: "400.00" },
    // Con número de operación pero sin fecha de pago: va al final.
    { forma: "01", monto: "300.00", operacion: "OP-9" },
  ]);
  const lote = parsePagosLote([{ name: "faltantes.xml", text: xml }]);
  const modelo = buildPagosModel(lote);
  const filas = filasRegistroPagos(modelo);
  assert.equal(filas.length, 2);
  assert.equal(filas[1].fechaPago, null, "la operación sin fecha va al final");
  const html = renderTablaRegistroPagos(filas);
  assert.ok(html.includes("<td>—</td>"), "fecha, operación y banco que faltan se muestran como «—»");
  assert.ok(html.includes("OP-9"), "el número de operación presente sí se ve");
});

test("registro: sin modelo no hay filas (la tabla sigue mostrando sus columnas con el cuerpo vacío)", () => {
  assert.deepEqual(filasRegistroPagos(null), []);
  assert.deepEqual(filasRegistroPagos({}), []);
  const html = renderTablaRegistroPagos(filasRegistroPagos(null));
  assert.deepEqual(encabezados(html), [
    "Fecha de pago",
    "Forma de pago",
    "Moneda",
    "Monto",
    "Número de operación",
    "Banco",
    "Cuenta ordenante",
    "Cuenta beneficiaria",
  ]);
  assert.equal(filasTbody(html), 0);
});

test("registro: con carga, Registro muestra su tabla y Detalle sigue mostrando la suya", async () => {
  const modelo = await modeloFixture();
  const carga = { estado: "lista", modelo };
  const registro = contenidoConVentana({ pestana: "registro", breadcrumb: breadcrumbCompleto(), carga });
  assert.ok(registro.includes(`data-th-pagos-registro`), "con carga, Registro muestra su tabla");
  assert.ok(!registro.includes("La tabla Registro se construye en el Paso 9."), "Registro ya no dice cuándo llega su tabla");
  assert.equal(filasTbody(registro), 11, "la tabla de Registro tiene sus 11 filas");
  const detalle = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga });
  assert.ok(detalle.includes(`data-th-pagos-detalle`), "Detalle sigue mostrando su tabla");
  assert.equal(filasTbody(detalle), 10, "la tabla de Detalle sigue con sus 10 filas");
});

test("registro: sin carga la pestaña queda vacía con su motivo, sin tabla", () => {
  const registro = renderContenidoPestanaPagos({ pestana: "registro", breadcrumb: breadcrumbCompleto(), carga: null });
  assert.ok(registro.includes("Sin carga todavía"), "Registro queda vacío sin carga");
  assert.ok(registro.includes("operaciones de pago"), "el motivo dice qué se vería en Registro");
  assert.ok(!registro.includes("data-th-pagos-registro"), "sin carga no hay tabla");
});

test("registro: con la jerarquía incompleta no hay tabla", () => {
  const sinUsuario = breadcrumbPagos({ usuario: null, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  const registro = renderContenidoPestanaPagos({ pestana: "registro", breadcrumb: sinUsuario, carga: { estado: "lista", modelo: { operaciones: [], complementos: [] } } });
  assert.ok(registro.includes("Falta identificar al usuario"), "el motivo es el del primer nivel que falta");
  assert.ok(!registro.includes("data-th-pagos-registro"), "con la jerarquía incompleta no hay tabla");
});

test("registro: los valores se escapan, nunca se inyectan como HTML", () => {
  // El modelo se construye a mano aquí (sin pasar por el XML): el
  // parser no decodifica entidades XML en los atributos (conducta
  // preexistente de la Fase 1, fuera de este paso), así que un "&"
  // en el XML llegaría al modelo como "&amp;"; lo que este paso
  // garantiza es que la vista escapa lo que el modelo trae.
  const modelo = {
    operaciones: [
      {
        id: 0,
        complementoId: 0,
        fechaPago: "2026-01-14T09:00:00",
        formaPago: "03",
        moneda: "MXN",
        monto: 490,
        numOperacion: null,
        nomBancoOrdExt: "BANCO A&B",
        ctaOrdenante: "1234567890",
        ctaBeneficiario: "0987654321",
        documentos: [],
      },
    ],
    complementos: [{ id: 0 }],
  };
  const html = renderTablaRegistroPagos(filasRegistroPagos(modelo));
  assert.ok(html.includes("BANCO A&amp;B"), "el nombre del banco llega escapado");
  assert.ok(!html.includes("BANCO A&B"), "el nombre del banco nunca se inyecta como HTML");
});
