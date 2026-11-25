// Fase 2, Paso 2 — Reporte de parseo tras cada carga.
//
// En la vista de Pagos, tras procesar: un panel fijo con archivos
// leídos, complementos creados, operaciones, documentos, archivos con
// error (nombre y motivo) y archivos "no aplica" (sin complemento de
// pagos). El panel se alimenta del reporte del motor
// (`reporteParseoPagos`, sobre `pagosCarga`), no de conteos
// recalculados en la vista, y no muestra validaciones: solo lo que
// entró y lo que no, y por qué.
//
// Los XML de prueba se construyen aquí mismo como texto, sin
// fixtures externos salvo el ZIP del fixture del Paso 11, y los
// números esperados se leen de su hoja
// tests/fixtures/pagos-demo.esperado.json: este test no escribe
// ninguna cifra del video como valor esperado.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import {
  cargarZipPagos,
  procesarZipPagos,
  renderReporteParseoPagos,
  renderTablasHibridoWorkspace,
  reporteParseoPagos,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";

const ZIP_BYTES = readFileSync(new URL("./fixtures/pagos-demo.zip", import.meta.url));
const ESPERADO = JSON.parse(
  readFileSync(new URL("./fixtures/pagos-demo.esperado.json", import.meta.url), "utf8"),
);

// XML de pago realista anonimizado (igual forma que el del test del
// parser, Paso 4): un complemento con un pago de transferencia sin
// datos bancarios y un documento liquidado.
const XML_PAGO = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="P" Folio="101" Fecha="2026-01-15T10:30:00" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="64000">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMPRESA EJEMPLO SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="BBB010101BBB" Nombre="CLIENTE EJEMPLO SA DE CV" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="601" UsoCFDI="P01"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago" ValorUnitario="0" Importe="0" ObjetoImp="01"/>
  </cfdi:Conceptos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="A1B2C3D4-E5F6-4789-ABCD-EF0123456789" FechaTimbrado="2026-01-15T10:31:00" RfcProvCertif="AAA010101AAA" SelloCFD="abc" NoCertificadoSAT="123" SelloSAT="xyz"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="1500.00"/>
      <pago20:Pago FechaPago="2026-01-14T09:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="1500.00">
        <pago20:DoctoRelacionado IdDocumento="11111111-2222-3333-4444-555555555555" MonedaDR="MXN" NumParcialidad="1" ImpSaldoAnt="1500.00" ImpPagado="1500.00" ImpSaldoInsoluto="0.00" ObjetoImpDR="01"/>
      </pago20:Pago>
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

// CFDI de ingreso (sin complemento de pagos): parsea bien, pero
// "no aplica" — no es un error.
const XML_INGRESO = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Fecha="2026-01-10T08:00:00" Total="1160.00" TipoDeComprobante="I">
  <cfdi:Emisor Rfc="AAA010101AAA"/>
  <cfdi:Receptor Rfc="BBB010101BBB"/>
</cfdi:Comprobante>`;

// La sesión activa la crea el selector del Paso 5; hasta entonces los
// tests la fijan directamente con esta forma mínima (solo se comprueba
// que existe una sesión activa, no su contenido).
function conSesion() {
  tablasHibridoState.pagosSesion = { nombre: "Cobranza enero" };
}

// ZIP mixto del plan (buenos, uno corrupto, uno sin complemento):
// un pago bueno, uno truncado y un CFDI de ingreso.
async function zipMixto() {
  const zip = new JSZip();
  zip.file("bueno.xml", XML_PAGO);
  zip.file("malo.xml", XML_PAGO.slice(0, 120));
  zip.file("ingreso.xml", XML_INGRESO);
  return zip.generateAsync({ type: "uint8array" });
}

test("reporte: con el fixture, los conteos son los del motor y cada archivo cuadra una vez", async () => {
  const { modelo, errores, total } = await procesarZipPagos(ZIP_BYTES);
  const reporte = reporteParseoPagos({ modelo, errores, total });
  assert.equal(reporte.archivosLeidos, ESPERADO.complementos);
  assert.equal(reporte.complementos, ESPERADO.complementos);
  assert.equal(reporte.operaciones, ESPERADO.operaciones);
  assert.equal(reporte.documentos, ESPERADO.documentos);
  assert.deepEqual(reporte.conError, []);
  assert.deepEqual(reporte.noAplica, []);
  assert.equal(
    reporte.complementos + reporte.conError.length + reporte.noAplica.length,
    reporte.archivosLeidos,
    "cada archivo del ZIP está contabilizado exactamente una vez",
  );
  assert.equal(reporte.cuadra, true);
});

test("reporte: con un ZIP mixto, cada archivo está en entró, erró o no aplica", async () => {
  const { modelo, errores, total } = await procesarZipPagos(await zipMixto());
  const reporte = reporteParseoPagos({ modelo, errores, total });
  assert.equal(reporte.archivosLeidos, 3);
  assert.equal(reporte.complementos, 1);
  assert.equal(reporte.operaciones, 1);
  assert.equal(reporte.documentos, 1);
  assert.equal(reporte.conError.length, 1);
  assert.equal(reporte.conError[0].name, "malo.xml");
  assert.equal(reporte.conError[0].code, "XML_MAL_FORMADO");
  assert.equal(reporte.noAplica.length, 1);
  assert.deepEqual(reporte.noAplica[0], { name: "ingreso.xml", motivo: "sin-complemento" });
  assert.equal(reporte.contabilizados, 3);
  assert.equal(reporte.cuadra, true);
});

test("reporte: sin modelo, todo en cero y sin listas", () => {
  const reporte = reporteParseoPagos({ modelo: null, errores: [], total: 0 });
  assert.deepEqual(reporte, {
    archivosLeidos: 0,
    complementos: 0,
    operaciones: 0,
    documentos: 0,
    conError: [],
    noAplica: [],
    contabilizados: 0,
    cuadra: true,
  });
});

test("reporte: no trae validaciones, solo lo que entró y lo que no", async () => {
  const { modelo, errores, total } = await procesarZipPagos(await zipMixto());
  const reporte = reporteParseoPagos({ modelo, errores, total });
  assert.deepEqual(Object.keys(reporte).sort(), [
    "archivosLeidos",
    "complementos",
    "conError",
    "contabilizados",
    "cuadra",
    "documentos",
    "noAplica",
    "operaciones",
  ]);
  const html = renderReporteParseoPagos(reporte);
  assert.ok(!/valid/i.test(html), "el panel no muestra validaciones");
  assert.ok(!/V[1-8]\b/.test(html), "el panel no menciona V1–V8");
});

test("reporte: el panel muestra los conteos del fixture y las listas vacías", async () => {
  resetTablasHibridoWorkspace();
  try {
    conSesion();
    await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    const html = renderTablasHibridoWorkspace({});
    assert.ok(html.includes("data-th-pagos-reporte"), "tras la carga hay panel de reporte");
    assert.ok(html.includes("Reporte de parseo"), "el panel se llama Reporte de parseo");
    assert.ok(html.includes(`Archivos leídos: ${ESPERADO.complementos}`), "el panel dice los archivos leídos");
    assert.ok(html.includes(`Complementos creados: ${ESPERADO.complementos}`), "el panel dice los complementos");
    assert.ok(html.includes(`Operaciones: ${ESPERADO.operaciones}`), "el panel dice las operaciones");
    assert.ok(html.includes(`Documentos: ${ESPERADO.documentos}`), "el panel dice los documentos");
    assert.ok(html.includes("Archivos con error: ninguno."), "sin errores el panel lo dice");
    assert.ok(html.includes("Archivos sin complemento de pagos: ninguno."), "sin no aplica el panel lo dice");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("reporte: el panel muestra cada archivo con error y cada no aplica, con su motivo", async () => {
  resetTablasHibridoWorkspace();
  try {
    conSesion();
    await cargarZipPagos(await zipMixto(), { onUpdate: () => {} });
    const html = renderTablasHibridoWorkspace({});
    assert.ok(html.includes("data-th-pagos-reporte"), "tras la carga mixta hay panel de reporte");
    assert.ok(html.includes("Archivos leídos: 3"), "el panel dice los 3 archivos leídos");
    assert.ok(html.includes("Complementos creados: 1"), "el panel dice el complemento creado");
    assert.ok(html.includes("Archivos con error (1):"), "el panel cuenta el archivo con error");
    assert.ok(html.includes("malo.xml"), "el panel dice qué archivo erró");
    assert.ok(html.includes("Archivos sin complemento de pagos (1):"), "el panel cuenta el no aplica");
    assert.ok(html.includes("ingreso.xml"), "el panel dice qué archivo no aplica");
    assert.ok(html.includes("sin complemento de pagos"), "el panel dice por qué no aplica");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("reporte: sin carga no hay panel, y procesando tampoco", () => {
  resetTablasHibridoWorkspace();
  try {
    let html = renderTablasHibridoWorkspace({});
    assert.ok(!html.includes("data-th-pagos-reporte"), "sin carga no hay panel de reporte");
    conSesion();
    tablasHibridoState.pagosCarga = {
      estado: "procesando",
      procesados: 1,
      total: 3,
      modelo: null,
      errores: [],
      error: "",
    };
    html = renderTablasHibridoWorkspace({});
    assert.ok(!html.includes("data-th-pagos-reporte"), "procesando no hay panel de reporte");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("reporte: un fallo total del ZIP no deja panel, solo el error del Paso 1", async () => {
  resetTablasHibridoWorkspace();
  try {
    conSesion();
    await cargarZipPagos(new TextEncoder().encode("esto no es un zip"), { onUpdate: () => {} });
    assert.equal(tablasHibridoState.pagosCarga.estado, "error");
    const html = renderTablasHibridoWorkspace({});
    assert.ok(!html.includes("data-th-pagos-reporte"), "sin modelo no hay panel de reporte");
    assert.match(html, /ZIP/, "el error total del ZIP se sigue viendo");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
