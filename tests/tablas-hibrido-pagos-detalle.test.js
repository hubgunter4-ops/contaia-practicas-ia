// Fase 2, Paso 7 — Columnas y orden de Detalle.
//
// La vista Detalle muestra una fila por documento del modelo, con
// las siete columnas del plan en su orden: factura (IdDocumento,
// Serie-Folio), complemento que la paga (su UUID), parcialidad,
// saldo anterior, importe pagado, saldo insoluto (el del XML, nunca
// el recalculado: el recalculado es la validación V2, no una columna)
// y estado derivado (liquidado / con saldo). Orden por defecto: por
// complemento y parcialidad. La tabla lee el modelo tal cual, sin
// renombrar campos; sin carga, la pestaña queda vacía con su motivo
// (reutilizando renderContenidoPestanaPagos, sin duplicar la lógica
// de vacío). Nunca se inventan filas.
//
// Los datos de prueba se construyen aquí mismo: los XML sintéticos
// como texto (mismo patrón del test del modelo) y el ZIP del fixture
// del Paso 11 con su hoja de números esperados
// tests/fixtures/pagos-demo.esperado.json. Este test no escribe
// ninguna cifra del video como valor esperado en el código de
// producción: los importes esperados se leen del modelo construido
// desde el fixture o se definen en los XML sintéticos.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  breadcrumbPagos,
  contenidoRejillaVentanaPagos,
  filasDetallePagos,
  renderContenidoPestanaPagos,
  renderTablaDetallePagos,
  resetTablasHibridoWorkspace,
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

test("detalle: el fixture da 10 filas, una por documento, con sus importes y su estado", async () => {
  const modelo = await modeloFixture();
  assert.equal(modelo.documentos.length, 10);
  const filas = filasDetallePagos(modelo);
  assert.equal(filas.length, 10, "una fila por documento, sin inventar ni perder ninguna");
  // Verificación inmediata del plan: las 10 filas coinciden con los
  // 10 documentos del modelo (que es el fixture), importes incluidos.
  for (let i = 0; i < 10; i += 1) {
    const documento = modelo.documentos[i];
    const operacion = modelo.operaciones[documento.operacionId];
    const complemento = modelo.complementos[operacion.complementoId];
    const fila = filas[i];
    assert.equal(fila.idDocumento, documento.idDocumento);
    assert.equal(fila.serie, documento.serie);
    assert.equal(fila.folio, documento.folio);
    assert.equal(fila.complementoUuid, complemento.uuid, "la fila sabe qué complemento la paga");
    assert.equal(fila.numParcialidad, documento.numParcialidad);
    assert.equal(fila.impSaldoAnt, documento.impSaldoAnt);
    assert.equal(fila.impPagado, documento.impPagado);
    assert.equal(fila.impSaldoInsoluto, documento.impSaldoInsoluto, "el insoluto es el del XML");
    assert.equal(fila.estado, documento.estado);
  }
  // Los estados cuadran con la hoja de números esperados del fixture.
  const liquidados = filas.filter((fila) => fila.estado === "liquidado").length;
  const conSaldo = filas.filter((fila) => fila.estado === "con saldo").length;
  assert.equal(liquidados, ESPERADO.estados.liquidado);
  assert.equal(conSaldo, ESPERADO.estados.conSaldo);
});

test("detalle: las columnas van en el orden del plan", () => {
  const html = renderTablaDetallePagos([]);
  const orden = ["Factura", "Complemento", "Parcialidad", "Saldo anterior", "Importe pagado", "Saldo insoluto", "Estado"];
  let ultimo = -1;
  for (const etiqueta of orden) {
    const posicion = html.indexOf(`<th>${etiqueta}</th>`);
    assert.ok(posicion > ultimo, `la columna ${etiqueta} está en su sitio, en orden`);
    ultimo = posicion;
  }
  assert.equal((html.match(/<th>/g) || []).length, 7, "ni una columna más: el plan no pide la moneda ni el insoluto recalculado");
});

test("detalle: el orden por defecto es por complemento y parcialidad", async () => {
  const lote = parsePagosLote([
    {
      name: "primero.xml",
      text: xmlPago("11111111-1111-4111-8111-111111111111", "900.00", [
        {
          forma: "03",
          monto: "900.00",
          doctos: [
            { id: "A0000000-0000-4000-8000-000000000001", serie: "A", folio: "1", parcialidad: "2", ant: "500.00", pagado: "500.00", insoluto: "0.00" },
            { id: "A0000000-0000-4000-8000-000000000002", serie: "A", folio: "2", parcialidad: "1", ant: "400.00", pagado: "400.00", insoluto: "0.00" },
          ],
        },
      ]),
    },
    {
      name: "segundo.xml",
      text: xmlPago("22222222-2222-4222-8222-222222222222", "100.00", [
        {
          forma: "01",
          monto: "100.00",
          doctos: [
            { id: "A0000000-0000-4000-8000-000000000003", serie: "B", folio: "1", parcialidad: "1", ant: "100.00", pagado: "100.00", insoluto: "0.00" },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  const filas = filasDetallePagos(modelo);
  assert.deepEqual(
    filas.map((fila) => [fila.complementoUuid.slice(0, 8), fila.numParcialidad]),
    [["11111111", 1], ["11111111", 2], ["22222222", 1]],
    "primero el complemento, dentro de él la parcialidad; el XML traía la 2 antes que la 1",
  );
});

test("detalle: el insoluto que se muestra es el del XML, nunca el recalculado", async () => {
  // El caso del Paso 6 de la Fase 1: Ant 1000, Pagado 400, Insoluto
  // 999 en el XML (no 600). La vista es evidencia: muestra el 999.
  const lote = parsePagosLote([
    {
      name: "uno.xml",
      text: xmlPago("33333333-3333-4333-8333-333333333333", "400.00", [
        {
          forma: "03",
          monto: "400.00",
          doctos: [
            { id: "A0000000-0000-4000-8000-000000000004", serie: "A", folio: "9", parcialidad: "1", ant: "1000.00", pagado: "400.00", insoluto: "999.00" },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  const filas = filasDetallePagos(modelo);
  assert.equal(filas.length, 1);
  assert.equal(filas[0].impSaldoInsoluto, 999, "el insoluto es el del XML, no Ant - Pagado");
  assert.equal(filas[0].estado, "con saldo");
  const html = renderTablaDetallePagos(filas);
  assert.ok(html.includes("$999.00"), "la tabla muestra el insoluto del XML");
  assert.ok(!html.includes("$600.00"), "la tabla no muestra el insoluto recalculado");
});

test("detalle: los valores que faltan se muestran como —", async () => {
  const lote = parsePagosLote([
    {
      name: "sin-datos.xml",
      text: xmlPago("44444444-4444-4444-8444-444444444444", "100.00", [
        {
          forma: "01",
          monto: "100.00",
          doctos: [
            // Sin Serie/Folio, sin NumParcialidad y sin ImpSaldoInsoluto:
            // el parser los lee como null y el estado queda en null.
            { id: "A0000000-0000-4000-8000-000000000005", ant: "100.00", pagado: "100.00" },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  const filas = filasDetallePagos(modelo);
  assert.equal(filas.length, 1);
  assert.equal(filas[0].serie, null);
  assert.equal(filas[0].folio, null);
  assert.equal(filas[0].numParcialidad, null);
  assert.equal(filas[0].impSaldoInsoluto, null);
  assert.equal(filas[0].estado, null);
  const html = renderTablaDetallePagos(filas);
  assert.ok(html.includes("<td>A0000000-0000-4000-8000-000000000005</td>"), "sin serie ni folio, la factura es solo el UUID");
  assert.ok(!html.includes("()"), "sin serie ni folio no hay paréntesis vacíos");
  assert.ok(html.includes("<td>—</td>"), "la parcialidad, el insoluto y el estado que faltan se muestran como —");
});

test("detalle: la tabla del fixture muestra las 10 filas con sus importes", async () => {
  const modelo = await modeloFixture();
  const html = renderTablaDetallePagos(filasDetallePagos(modelo));
  assert.ok(html.includes(`data-th-pagos-detalle`), "la tabla existe");
  assert.equal(filasTbody(html), 10, "10 filas en el cuerpo, una por documento");
  assert.ok(html.includes("$683.45"), "el primer documento muestra su saldo anterior y su pagado");
  assert.ok(html.includes("$150.00"), "el documento con saldo muestra su insoluto de 150.00");
  assert.ok(html.includes("$250.50"), "el documento con saldo muestra su insoluto de 250.50");
  assert.ok(html.includes("$2,500.00"), "el cheque muestra sus importes");
  assert.ok(html.includes("liquidado"), "hay documentos liquidados");
  assert.ok(html.includes("con saldo"), "hay documentos con saldo");
  assert.ok(html.includes("A-1001"), "la serie y el folio se ven junto al UUID de la factura");
  assert.ok(!html.includes("7703"), "la tabla no inventa el total del fixture");
});

test("detalle: los valores se escapan, nunca se inyectan como HTML", async () => {
  const lote = parsePagosLote([
    {
      name: "escape.xml",
      text: xmlPago("55555555-5555-4555-8555-555555555555", "100.00", [
        {
          forma: "01",
          monto: "100.00",
          doctos: [
            { id: "A0000000-0000-4000-8000-000000000006", serie: "A&B", folio: "1", parcialidad: "1", ant: "100.00", pagado: "100.00", insoluto: "0.00" },
          ],
        },
      ]),
    },
  ]);
  const modelo = buildPagosModel(lote);
  const html = renderTablaDetallePagos(filasDetallePagos(modelo));
  assert.ok(html.includes("A&amp;B-1"), "la serie con & se escapa en la celda de la factura");
  assert.ok(!html.includes("A&B-1"), "el & sin escapar nunca llega al HTML");
});

test("detalle: sin modelo no hay filas", () => {
  assert.deepEqual(filasDetallePagos(null), []);
  assert.deepEqual(filasDetallePagos({}), []);
  assert.deepEqual(filasDetallePagos(), []);
  const html = renderTablaDetallePagos([]);
  assert.ok(html.includes("<th>Factura</th>"), "sin filas la tabla sigue mostrando sus columnas");
  assert.equal(filasTbody(html), 0, "sin filas el cuerpo está vacío");
  assert.equal(filasTbody(renderTablaDetallePagos(null)), 0);
});

test("detalle: con carga, la pestaña Detalle muestra la tabla y Registro muestra la suya", async () => {
  const modelo = await modeloFixture();
  const carga = { estado: "lista", modelo };
  const detalle = contenidoConVentana({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga });
  assert.ok(detalle.includes(`data-th-pagos-detalle`), "con carga, Detalle muestra su tabla");
  assert.equal(filasTbody(detalle), 10);
  assert.ok(!detalle.includes("La tabla Detalle se construye en el Paso 7."), "Detalle ya no dice cuándo llega su tabla: ya está aquí");
  const registro = contenidoConVentana({ pestana: "registro", breadcrumb: breadcrumbCompleto(), carga });
  // Fase 2, Paso 9 — Registro ya no dice cuándo llega su tabla:
  // la muestra, con sus 11 filas.
  assert.ok(registro.includes(`data-th-pagos-registro`), "con carga, Registro muestra su tabla");
  assert.equal(filasTbody(registro), 11);
  assert.ok(!registro.includes("La tabla Registro se construye en el Paso 9."), "Registro ya no dice cuándo llega su tabla: ya está aquí");
});

test("detalle: sin carga la pestaña queda vacía con su motivo, sin tabla", () => {
  const detalle = renderContenidoPestanaPagos({ pestana: "detalle", breadcrumb: breadcrumbCompleto(), carga: { estado: "vacia", modelo: null } });
  assert.ok(detalle.includes("Sin carga todavía"), "sin carga Detalle queda vacía con su motivo");
  assert.ok(!detalle.includes("data-th-pagos-detalle"), "sin carga no hay tabla");
});

test("detalle: con la jerarquía incompleta no hay tabla", async () => {
  const modelo = await modeloFixture();
  const carga = { estado: "lista", modelo };
  const breadcrumb = breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: null });
  const html = renderContenidoPestanaPagos({ pestana: "detalle", breadcrumb, carga });
  assert.ok(html.includes("Falta elegir o crear una sesión"), "el contenido muestra el motivo del breadcrumb");
  assert.ok(!html.includes("data-th-pagos-detalle"), "con la jerarquía incompleta no hay tabla");
  resetTablasHibridoWorkspace();
});
