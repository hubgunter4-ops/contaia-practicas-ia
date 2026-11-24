// Generador del fixture de aceptación (Fase 1, Paso 11).
//
// Reconstruye tests/fixtures/pagos-demo.zip con 15 XML sintéticos de
// Complemento de Recepción de Pagos 2.0 que reproducen los KPIs del
// video de Genspark: 15 complementos, 11 operaciones, 10 documentos
// (10 CFDI relacionados), total $7,703.45 MXN, y por forma de pago
// 01 Efectivo $1,283.45 (2 ops), 02 Cheque nominativo $2,500.00 (1 op)
// y 03 Transferencia electrónica $3,920.00 (8 ops).
//
// No se dispone de los XML originales del ZIP del video (spec §7:
// "Si el ZIP original no está disponible, reconstruir una fixture
// equivalente con 15 XML que produzca los mismos KPIs y documentar la
// sustitución"). Los XML son sintéticos pero realistas (RFC
// genéricos AAA010101AAA / BBB010101BBB, UUID inventados) y ejercen
// la forma del caso: un comprobante con dos pagos, un pago que
// liquida dos facturas, pagos sin documentos y comprobantes sin pagos.
//
// Los números esperados NO viven aquí: están en
// pagos-demo.esperado.json, que es la hoja contra la que el test
// comprueba el modelo. Este script solo define los XML.
//
// Uso: node tests/fixtures/generar-pagos-demo.mjs
// (desde la raíz del repo; regenera pagos-demo.zip).

import { writeFileSync } from "node:fs";
import JSZip from "jszip";

// Fecha fija para que el ZIP generado sea determinista.
const FECHA_ZIP = new Date("2026-01-15T12:00:00Z");

// Un DoctoRelacionado: saldo anterior, pagado e insoluto tal como
// vienen en el XML (el insoluto NO se recalcula: la V1 lo comprueba
// en la Fase 2). serie/folio son opcionales.
function docto({ id, serie = null, folio = null, parcialidad = 1, saldoAnt, pagado, insoluto }) {
  const serieFolio =
    serie === null ? "" : ` Serie="${serie}" Folio="${folio}"`;
  return `<pago20:DoctoRelacionado IdDocumento="${id}"${serieFolio} MonedaDR="MXN" NumParcialidad="${parcialidad}" ImpSaldoAnt="${saldoAnt}" ImpPagado="${pagado}" ImpSaldoInsoluto="${insoluto}" ObjetoImpDR="01"/>`;
}

// Un subnodo Pago. banco: null (efectivo, sin datos bancarios) o
// "cheque" (solo NumOperacion) o "transferencia" (datos bancarios
// completos). documentos: lista de DoctoRelacionado (puede ser []).
function pago({ fechaPago, forma, monto, operacion = null, banco = null, documentos = [] }) {
  const operacionAttr = operacion === null ? "" : ` NumOperacion="${operacion}"`;
  const bancoAttrs =
    banco === "transferencia"
      ? ` RfcEmisorCtaOrd="AAA010101AAA" NomBancoOrdExt="BANCO EJEMPLO" CtaOrdenante="1234567890" RfcEmisorCtaBen="BBB010101BBB" CtaBeneficiario="0987654321"`
      : "";
  const doctos = documentos.map((d) => `        ${docto(d)}`).join("\n");
  const cuerpo = doctos === "" ? "" : `\n${doctos}\n      `;
  return `      <pago20:Pago FechaPago="${fechaPago}" FormaDePagoP="${forma}" MonedaP="MXN" Monto="${monto}"${operacionAttr}${bancoAttrs}>${cuerpo}</pago20:Pago>`;
}

// Un complemento completo (CFDI 4.0 + Pagos 2.0 + timbre).
// total: MontoTotalPagos del nodo Totales (suma de sus pagos; 0.00
// cuando el comprobante no trae pagos). uuid: UUID del timbre.
function complemento({ numero, uuid, fecha, total, pagosXml }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="P" Folio="${100 + numero}" Fecha="${fecha}" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="64000">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMPRESA EJEMPLO SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="BBB010101BBB" Nombre="CLIENTE EJEMPLO SA DE CV" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="601" UsoCFDI="P01"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago" ValorUnitario="0" Importe="0" ObjetoImp="01"/>
  </cfdi:Conceptos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${uuid}" FechaTimbrado="${fecha}" RfcProvCertif="AAA010101AAA" SelloCFD="abc" NoCertificadoSAT="123" SelloSAT="xyz"/>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="${total}"/>
${pagosXml}
    </pago20:Pagos>
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

// UUID inventados, uno por comprobante y uno por documento.
const uuidComprobante = (n) =>
  `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const uuidDocumento = (n) =>
  `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// Los 15 complementos del fixture. 11 pagos en total:
// 01 Efectivo $683.45 + $600.00; 02 Cheque $2,500.00;
// 03 Transferencia 8 x $490.00. Total: $7,703.45.
const COMPLEMENTOS = [
  {
    numero: 1,
    total: "683.45",
    pagos: [
      pago({
        fechaPago: "2026-01-05T09:00:00",
        forma: "01",
        monto: "683.45",
        documentos: [
          {
            id: uuidDocumento(1),
            serie: "A",
            folio: "1001",
            saldoAnt: "683.45",
            pagado: "683.45",
            insoluto: "0.00",
          },
        ],
      }),
    ],
  },
  {
    numero: 2,
    total: "600.00",
    pagos: [
      pago({
        fechaPago: "2026-01-06T09:00:00",
        forma: "01",
        monto: "600.00",
        documentos: [
          {
            id: uuidDocumento(2),
            serie: "A",
            folio: "1002",
            parcialidad: 2,
            saldoAnt: "750.00",
            pagado: "600.00",
            insoluto: "150.00",
          },
        ],
      }),
    ],
  },
  {
    numero: 3,
    total: "2500.00",
    pagos: [
      pago({
        fechaPago: "2026-01-07T09:00:00",
        forma: "02",
        monto: "2500.00",
        operacion: "CH-2026-001",
        banco: "cheque",
        documentos: [
          {
            id: uuidDocumento(3),
            serie: "B",
            folio: "2001",
            saldoAnt: "2500.00",
            pagado: "2500.00",
            insoluto: "0.00",
          },
        ],
      }),
    ],
  },
  {
    numero: 4,
    total: "490.00",
    pagos: [
      pago({
        fechaPago: "2026-01-08T09:00:00",
        forma: "03",
        monto: "490.00",
        operacion: "OP-2026-004",
        banco: "transferencia",
        documentos: [
          {
            id: uuidDocumento(4),
            serie: "A",
            folio: "1003",
            saldoAnt: "490.00",
            pagado: "490.00",
            insoluto: "0.00",
          },
        ],
      }),
    ],
  },
  {
    numero: 5,
    total: "490.00",
    pagos: [
      pago({
        fechaPago: "2026-01-09T09:00:00",
        forma: "03",
        monto: "490.00",
        operacion: "OP-2026-005",
        banco: "transferencia",
        documentos: [
          {
            id: uuidDocumento(5),
            serie: "A",
            folio: "1004",
            saldoAnt: "590.00",
            pagado: "490.00",
            insoluto: "100.00",
          },
        ],
      }),
    ],
  },
  {
    numero: 6,
    total: "490.00",
    pagos: [
      pago({
        fechaPago: "2026-01-10T09:00:00",
        forma: "03",
        monto: "490.00",
        operacion: "OP-2026-006",
        banco: "transferencia",
        documentos: [
          {
            id: uuidDocumento(6),
            saldoAnt: "490.00",
            pagado: "490.00",
            insoluto: "0.00",
          },
        ],
      }),
    ],
  },
  {
    numero: 7,
    total: "490.00",
    pagos: [
      pago({
        fechaPago: "2026-01-11T09:00:00",
        forma: "03",
        monto: "490.00",
        operacion: "OP-2026-007",
        banco: "transferencia",
        documentos: [
          {
            id: uuidDocumento(7),
            serie: "C",
            folio: "3001",
            saldoAnt: "490.00",
            pagado: "490.00",
            insoluto: "0.00",
          },
        ],
      }),
    ],
  },
  {
    numero: 8,
    total: "490.00",
    pagos: [
      pago({
        fechaPago: "2026-01-12T09:00:00",
        forma: "03",
        monto: "490.00",
        operacion: "OP-2026-008",
        banco: "transferencia",
        documentos: [
          {
            id: uuidDocumento(8),
            serie: "A",
            folio: "1005",
            saldoAnt: "740.50",
            pagado: "490.00",
            insoluto: "250.50",
          },
        ],
      }),
    ],
  },
  {
    // Un pago que liquida dos facturas: su Monto (490.00) es la suma
    // de los dos ImpPagado (300.00 + 190.00).
    numero: 9,
    total: "490.00",
    pagos: [
      pago({
        fechaPago: "2026-01-13T09:00:00",
        forma: "03",
        monto: "490.00",
        operacion: "OP-2026-009",
        banco: "transferencia",
        documentos: [
          {
            id: uuidDocumento(9),
            serie: "A",
            folio: "1006",
            saldoAnt: "300.00",
            pagado: "300.00",
            insoluto: "0.00",
          },
          {
            id: uuidDocumento(10),
            serie: "A",
            folio: "1007",
            saldoAnt: "190.00",
            pagado: "190.00",
            insoluto: "0.00",
          },
        ],
      }),
    ],
  },
  {
    // Comprobante multi-pago: dos pagos sin documentos.
    numero: 10,
    total: "980.00",
    pagos: [
      pago({
        fechaPago: "2026-01-14T09:00:00",
        forma: "03",
        monto: "490.00",
        operacion: "OP-2026-010A",
        banco: "transferencia",
      }),
      pago({
        fechaPago: "2026-01-14T10:00:00",
        forma: "03",
        monto: "490.00",
        operacion: "OP-2026-010B",
        banco: "transferencia",
      }),
    ],
  },
  // Comprobantes sin pagos: MontoTotalPagos 0.00, siguen siendo
  // complementos de pago válidos y cuentan en los 15.
  { numero: 11, total: "0.00", pagos: [] },
  { numero: 12, total: "0.00", pagos: [] },
  { numero: 13, total: "0.00", pagos: [] },
  { numero: 14, total: "0.00", pagos: [] },
  { numero: 15, total: "0.00", pagos: [] },
];

const zip = new JSZip();
for (const { numero, total, pagos } of COMPLEMENTOS) {
  const nombre = `pago-${String(numero).padStart(2, "0")}.xml`;
  const xml = complemento({
    numero,
    uuid: uuidComprobante(numero),
    fecha: `2026-01-15T10:${String(numero).padStart(2, "0")}:00`,
    total,
    pagosXml: pagos.join("\n"),
  });
  zip.file(nombre, xml, { date: FECHA_ZIP });
}

const bytes = await zip.generateAsync({ type: "uint8array", compression: "STORE" });
const salida = new URL("./pagos-demo.zip", import.meta.url);
writeFileSync(salida, bytes);
console.log(
  `pagos-demo.zip: ${COMPLEMENTOS.length} XML, ` +
    `${COMPLEMENTOS.flatMap((c) => c.pagos).length} pagos, ` +
    `escrito en ${salida.pathname}`,
);
