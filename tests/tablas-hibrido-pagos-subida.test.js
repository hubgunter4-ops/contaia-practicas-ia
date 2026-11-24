// Fase 2, Paso 1 — Botón único de subida con sus tres estados.
//
// El área de Pagos muestra un solo botón, "Subir ZIP de Pagos":
// sin sesión activa está deshabilitado con el motivo "Elige o crea
// una sesión primero"; con sesión está habilitado; procesando está
// deshabilitado con progreso por archivo. La subida entrega el
// archivo a zip.js y el resultado al motor (parsePagosLote +
// buildPagosModel), en cliente por ahora.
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
  estadoBotonSubidaPagos,
  procesarZipPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";
import { PagosZipError } from "../src/tablas-hibrido/pagos/core/zip.js";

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

// La sesión activa la crea el selector del Paso 5; hasta entonces los
// tests la fijan directamente con esta forma mínima (solo se comprueba
// que existe una sesión activa, no su contenido).
function conSesion() {
  tablasHibridoState.pagosSesion = { nombre: "Cobranza enero" };
}

test("subida: sin sesión activa el botón está deshabilitado con el motivo", () => {
  assert.deepEqual(estadoBotonSubidaPagos({ sesionActiva: null }), {
    habilitado: false,
    motivo: "Elige o crea una sesión primero",
    etiqueta: "Subir ZIP de Pagos",
  });
  assert.deepEqual(estadoBotonSubidaPagos({}), {
    habilitado: false,
    motivo: "Elige o crea una sesión primero",
    etiqueta: "Subir ZIP de Pagos",
  });
});

test("subida: con sesión activa el botón está habilitado y sin motivo", () => {
  assert.deepEqual(estadoBotonSubidaPagos({ sesionActiva: { nombre: "Cobranza enero" } }), {
    habilitado: true,
    motivo: "",
    etiqueta: "Subir ZIP de Pagos",
  });
});

test("subida: procesando, el botón está deshabilitado con el progreso por archivo", () => {
  assert.deepEqual(
    estadoBotonSubidaPagos({ sesionActiva: { nombre: "Cobranza enero" }, procesando: true, procesados: 3, total: 15 }),
    { habilitado: false, motivo: "Procesando archivo 3 de 15…", etiqueta: "Procesando…" },
  );
  assert.deepEqual(
    estadoBotonSubidaPagos({ sesionActiva: { nombre: "Cobranza enero" }, procesando: true }),
    { habilitado: false, motivo: "Procesando…", etiqueta: "Procesando…" },
  );
});

test("subida: procesar el fixture da el modelo 15/11/10 con progreso por archivo", async () => {
  const progreso = [];
  const { modelo, errores, total } = await procesarZipPagos(ZIP_BYTES, {
    onProgress: (avance) => progreso.push(avance),
  });
  assert.equal(total, ESPERADO.complementos);
  assert.equal(modelo.complementos.length, ESPERADO.complementos);
  assert.equal(modelo.operaciones.length, ESPERADO.operaciones);
  assert.equal(modelo.documentos.length, ESPERADO.documentos);
  assert.deepEqual(errores, []);
  assert.deepEqual(modelo.noAplica, []);
  assert.equal(progreso.length, ESPERADO.complementos);
  assert.deepEqual(progreso[0], { procesados: 1, total: ESPERADO.complementos });
  assert.deepEqual(progreso[progreso.length - 1], {
    procesados: ESPERADO.complementos,
    total: ESPERADO.complementos,
  });
});

test("subida: un archivo que no es ZIP rechaza con NOT_A_ZIP", async () => {
  await assert.rejects(
    procesarZipPagos(new TextEncoder().encode("esto no es un zip")),
    (error) => error instanceof PagosZipError && error.code === "NOT_A_ZIP",
  );
});

test("subida: un ZIP mixto da un resultado y un error localizado, con progreso", async () => {
  const zip = new JSZip();
  zip.file("bueno.xml", XML_PAGO);
  zip.file("malo.xml", XML_PAGO.slice(0, 120));
  const bytes = await zip.generateAsync({ type: "uint8array" });
  const progreso = [];
  const { modelo, resultados, errores, total } = await procesarZipPagos(bytes, {
    onProgress: (avance) => progreso.push(avance),
  });
  assert.equal(total, 2);
  assert.equal(resultados.length, 1);
  assert.equal(errores.length, 1);
  assert.equal(errores[0].name, "malo.xml");
  assert.equal(errores[0].code, "XML_MAL_FORMADO");
  assert.equal(modelo.complementos.length, 1);
  assert.equal(modelo.operaciones.length, 1);
  assert.equal(modelo.documentos.length, 1);
  assert.deepEqual(progreso, [
    { procesados: 1, total: 2 },
    { procesados: 2, total: 2 },
  ]);
});

test("subida: cargar sin sesión no hace nada y deja el estado vacío", async () => {
  resetTablasHibridoWorkspace();
  try {
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => {} });
    assert.equal(modelo, null);
    assert.equal(tablasHibridoState.pagosCarga.estado, "vacia");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("subida: cargar con sesión deja el modelo en el estado y avisa al repintar", async () => {
  resetTablasHibridoWorkspace();
  try {
    conSesion();
    let avisos = 0;
    const modelo = await cargarZipPagos(ZIP_BYTES, { onUpdate: () => { avisos += 1; } });
    assert.ok(modelo);
    assert.equal(modelo.complementos.length, ESPERADO.complementos);
    assert.equal(modelo.operaciones.length, ESPERADO.operaciones);
    assert.equal(modelo.documentos.length, ESPERADO.documentos);
    assert.equal(tablasHibridoState.pagosCarga.estado, "lista");
    assert.equal(tablasHibridoState.pagosCarga.total, ESPERADO.complementos);
    assert.equal(tablasHibridoState.pagosCarga.procesados, ESPERADO.complementos);
    assert.deepEqual(tablasHibridoState.pagosCarga.errores, []);
    assert.ok(avisos > 1, "el progreso debe avisar al repintar más de una vez");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("subida: cargar un archivo corrupto deja el estado en error con el mensaje", async () => {
  resetTablasHibridoWorkspace();
  try {
    conSesion();
    const modelo = await cargarZipPagos(new TextEncoder().encode("esto no es un zip"), {
      onUpdate: () => {},
    });
    assert.equal(modelo, null);
    assert.equal(tablasHibridoState.pagosCarga.estado, "error");
    assert.equal(tablasHibridoState.pagosCarga.modelo, null);
    assert.match(tablasHibridoState.pagosCarga.error, /ZIP/);
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("subida: el área de Pagos muestra un solo botón, deshabilitado sin sesión", () => {
  resetTablasHibridoWorkspace();
  try {
    const html = renderTablasHibridoWorkspace({});
    const botones = html.match(/data-th-pagos-subir/g) || [];
    assert.equal(botones.length, 1, "el área de Pagos tiene un solo botón de subida");
    assert.ok(html.includes("data-th-pagos-subir disabled"), "sin sesión el botón nace deshabilitado");
    assert.ok(html.includes("Elige o crea una sesión primero"), "sin sesión el botón dice por qué");
    assert.ok(html.includes("Subir ZIP de Pagos"), "el botón se llama Subir ZIP de Pagos");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("subida: con sesión el botón se habilita y el motivo desaparece", () => {
  resetTablasHibridoWorkspace();
  try {
    conSesion();
    const html = renderTablasHibridoWorkspace({});
    assert.ok(html.includes("data-th-pagos-subir"), "el botón existe");
    assert.ok(!html.includes("data-th-pagos-subir disabled"), "con sesión el botón no está deshabilitado");
    assert.ok(!html.includes("Elige o crea una sesión primero"), "con sesión no hay motivo");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("subida: procesando, el render muestra el botón deshabilitado con el progreso", () => {
  resetTablasHibridoWorkspace();
  try {
    conSesion();
    tablasHibridoState.pagosCarga = {
      estado: "procesando",
      procesados: 3,
      total: 15,
      modelo: null,
      errores: [],
      error: "",
    };
    const html = renderTablasHibridoWorkspace({});
    assert.ok(html.includes("data-th-pagos-subir disabled"), "procesando el botón está deshabilitado");
    assert.ok(html.includes("Procesando archivo 3 de 15…"), "procesando se ve el progreso por archivo");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
