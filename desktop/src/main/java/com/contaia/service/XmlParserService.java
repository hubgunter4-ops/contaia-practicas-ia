package com.contaia.service;

import java.io.InputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;

import com.contaia.model.CfdiDocument;

/**
 * Lectura de CFDI 4.0 (XML individual o lotes .zip) con StAX. Es tolerante a
 * prefijos de namespaces ({@code cfdi:}, {@code tfd:}, {@code pago20:}) y
 * acumula los errores por archivo en lugar de abortar el lote.
 */
public class XmlParserService {

    public static class ResultadoLote {
        private final List<CfdiDocument> documentos = new ArrayList<>();
        private final List<String> errores = new ArrayList<>();

        public List<CfdiDocument> getDocumentos() {
            return documentos;
        }

        public List<String> getErrores() {
            return errores;
        }

        public boolean hasErrores() {
            return !errores.isEmpty();
        }
    }

    private final XMLInputFactory factory;

    public XmlParserService() {
        factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.IS_COALESCING, true);
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
    }

    /** Procesa una lista de archivos (.xml o .zip) y devuelve el lote consolidado. */
    public ResultadoLote procesarArchivos(List<java.io.File> archivos) {
        ResultadoLote resultado = new ResultadoLote();
        for (java.io.File archivo : archivos) {
            String nombre = archivo.getName().toLowerCase(java.util.Locale.ROOT);
            try {
                if (nombre.endsWith(".zip")) {
                    extraerZip(archivo, resultado);
                } else if (nombre.endsWith(".xml")) {
                    CfdiDocument doc = parsearXml(archivo.toURI().toURL().openStream());
                    if (doc != null) {
                        doc.setNombreArchivo(archivo.getName());
                        resultado.documentos.add(doc);
                    }
                } else {
                    resultado.errores.add("Formato no soportado: " + archivo.getName());
                }
            } catch (Exception ex) {
                resultado.errores.add("No se pudo leer " + archivo.getName() + ": " + ex.getMessage());
            }
        }
        return resultado;
    }

    /** Extrae los XML de un ZIP en memoria y los agrega al lote. */
    public void extraerZip(java.io.File zip, ResultadoLote destino) throws IOException {
        try (ZipInputStream zis = new ZipInputStream(new java.io.FileInputStream(zip), StandardCharsets.UTF_8)) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (entry.isDirectory() || !entry.getName().toLowerCase(java.util.Locale.ROOT).endsWith(".xml")) {
                    continue;
                }
                try {
                    CfdiDocument doc = parsearXml(zis);
                    if (doc != null) {
                        doc.setNombreArchivo(entry.getName());
                        destino.documentos.add(doc);
                    }
                } catch (Exception ex) {
                    destino.errores.add("XML inválido dentro de " + zip.getName() + " (" + entry.getName() + "): "
                            + ex.getMessage());
                }
            }
        }
    }

    /**
     * Parsea un CFDI desde un stream. Devuelve {@code null} si el XML no
     * contiene un elemento Comprobante.
     */
    public CfdiDocument parsearXml(InputStream in) throws XMLStreamException {
        XMLStreamReader reader = factory.createXMLStreamReader(in);
        try {
            return recorrer(reader);
        } finally {
            reader.close();
        }
    }

    private CfdiDocument recorrer(XMLStreamReader reader) throws XMLStreamException {
        List<String> pila = new ArrayList<>();
        CfdiDocument doc = null;
        boolean comprobanteImpuestos = false;
        int pagosDepth = -1;

        while (reader.hasNext()) {
            int event = reader.next();
            switch (event) {
                case XMLStreamConstants.START_ELEMENT -> {
                    String local = reader.getLocalName();
                    pila.add(local);

                    if ("Comprobante".equals(local) && doc == null) {
                        doc = nuevoComprobante(reader);
                    } else if (doc != null) {
                        switch (local) {
                            case "Emisor" -> {
                                doc.setEmisorRfc(attr(reader, "Rfc"));
                                doc.setEmisorNombre(attr(reader, "Nombre"));
                            }
                            case "Receptor" -> {
                                doc.setReceptorRfc(attr(reader, "Rfc"));
                                doc.setReceptorNombre(attr(reader, "Nombre"));
                            }
                            case "Impuestos" -> comprobanteImpuestos = esImpuestosDeComprobante(pila);
                            case "Traslado" -> {
                                if (comprobanteImpuestos) {
                                    acumularTraslado(doc, attr(reader, "Impuesto"),
                                            attr(reader, "TasaOCuota"), attr(reader, "Importe"));
                                }
                            }
                            case "Retenido", "Retencion" -> {
                                if (comprobanteImpuestos) {
                                    acumularRetenido(doc, attr(reader, "Impuesto"), attr(reader, "Importe"));
                                }
                            }
                            case "TimbreFiscalDigital" -> doc.setUuid(attr(reader, "UUID"));
                            case "Pagos" -> {
                                doc.setComplementoPago(true);
                                pagosDepth = pila.size();
                            }
                            case "Pago" -> {
                                if (pagosDepth > 0) {
                                    doc.setMontoPagado(doc.getMontoPagado().add(decimal(attr(reader, "Monto"))));
                                }
                            }
                            case "DoctoRelacionado" -> {
                                if (pagosDepth > 0 && doc.getUuid() == null) {
                                    String id = attr(reader, "IdDocumento");
                                    if (id != null && !id.isBlank()) {
                                        doc.setUuid(id);
                                    }
                                }
                            }
                            default -> {
                                // elementos no relevantes
                            }
                        }
                    }
                }
                case XMLStreamConstants.END_ELEMENT -> {
                    String local = reader.getLocalName();
                    if ("Impuestos".equals(local)) {
                        comprobanteImpuestos = false;
                    }
                    if (pagosDepth > 0 && "Pagos".equals(local)) {
                        pagosDepth = -1;
                    }
                    if (!pila.isEmpty()) {
                        pila.remove(pila.size() - 1);
                    }
                }
                default -> {
                    // caracteres, comentarios, etc.
                }
            }
        }
        if (doc != null) {
            finalizar(doc);
        }
        return doc;
    }

    private CfdiDocument nuevoComprobante(XMLStreamReader reader) {
        CfdiDocument doc = new CfdiDocument();
        doc.setVersion(attr(reader, "Version"));
        doc.setSerie(attr(reader, "Serie"));
        doc.setFolio(attr(reader, "Folio"));
        doc.setFecha(attr(reader, "Fecha"));
        doc.setTipoDeComprobante(attr(reader, "TipoDeComprobante"));
        doc.setMoneda(attr(reader, "Moneda"));
        doc.setMetodoPago(attr(reader, "MetodoPago"));
        doc.setSubtotal(decimal(attr(reader, "SubTotal")));
        doc.setTotal(decimal(attr(reader, "Total")));
        return doc;
    }

    private boolean esImpuestosDeComprobante(List<String> pila) {
        // pila: [..., Comprobante, Impuestos] al momento del START_ELEMENT actual
        int size = pila.size();
        return size >= 2 && "Impuestos".equals(pila.get(size - 1)) && "Comprobante".equals(pila.get(size - 2));
    }

    private void acumularTraslado(CfdiDocument doc, String impuesto, String tasa, String importe) {
        if (!"002".equals(impuesto)) {
            return;
        }
        String t = tasa == null ? "" : tasa.trim();
        if (t.startsWith("0.16") || t.startsWith("0.08")) {
            doc.setIva(doc.getIva().add(decimal(importe)));
        }
    }

    private void acumularRetenido(CfdiDocument doc, String impuesto, String importe) {
        if ("002".equals(impuesto) || "001".equals(impuesto) || "003".equals(impuesto)) {
            doc.setRetenciones(doc.getRetenciones().add(decimal(importe)));
        }
    }

    private void finalizar(CfdiDocument doc) {
        doc.setClasificacion(clasificar(doc));
        doc.setEstado(CfdiDocument.ESTADO_VALIDO);
    }

    /** Agrupa por tipo de comprobante: I emitidos, E notas de crédito, P pagos. */
    public String clasificar(CfdiDocument doc) {
        if (doc.isComplementoPago()) {
            return CfdiDocument.GRUPO_PAGOS;
        }
        String tipo = doc.getTipoDeComprobante();
        if (tipo == null) {
            return CfdiDocument.GRUPO_OTROS;
        }
        return switch (tipo) {
            case "I" -> CfdiDocument.GRUPO_EMITIDOS;
            case "E" -> CfdiDocument.GRUPO_NOTAS_CREDITO;
            case "N" -> CfdiDocument.GRUPO_RECIBIDOS;
            case "T" -> CfdiDocument.GRUPO_RECIBIDOS;
            default -> CfdiDocument.GRUPO_OTROS;
        };
    }

    private static String attr(XMLStreamReader reader, String localName) {
        for (int i = 0; i < reader.getAttributeCount(); i++) {
            if (localName.equals(reader.getAttributeLocalName(i))) {
                String value = reader.getAttributeValue(i);
                return value == null ? null : value.trim();
            }
        }
        return null;
    }

    private static BigDecimal decimal(String value) {
        if (value == null || value.isBlank()) {
            return BigDecimal.ZERO;
        }
        try {
            return new BigDecimal(value.trim());
        } catch (NumberFormatException ex) {
            return BigDecimal.ZERO;
        }
    }

    /**
     * Lote de demostración realista (8 documentos) para el botón
     * "Cargar muestra demo" del Analizador CFDI.
     */
    public ResultadoLote generarMuestraDemo() {
        ResultadoLote lote = new ResultadoLote();
        lote.documentos.add(demo("A", "1042", "I", "GEC950210AB1", "Grúas y Equipos del Centro SA de CV",
                "IMP980315XY2", "Importadora del Norte SA de CV", "15000.00", "2400.00", "17400.00", false, null));
        lote.documentos.add(demo("A", "1043", "I", "GEC950210AB1", "Grúas y Equipos del Centro SA de CV",
                "CSE770605KL3", "Constructora Sesteo SA de CV", "8250.00", "1320.00", "9570.00", false, null));
        lote.documentos.add(demo("A", "1044", "I", "GEC950210AB1", "Grúas y Equipos del Centro SA de CV",
                "PEF890412MN4", "Pérez Fernández S.A.", "4200.00", "672.00", "4872.00", false, null));
        lote.documentos.add(demo("B", "0107", "E", "GEC950210AB1", "Grúas y Equipos del Centro SA de CV",
                "IMP980315XY2", "Importadora del Norte SA de CV", "3200.00", "512.00", "3712.00", false, null));
        lote.documentos.add(demo("G", "2288", "I", "SER030815UV7", "Servicios Contables ContaIA SC",
                "GEC950210AB1", "Grúas y Equipos del Centro SA de CV", "9500.00", "1520.00", "11020.00", false, null));
        lote.documentos.add(demo("P", "0451", "P", "GEC950210AB1", "Grúas y Equipos del Centro SA de CV",
                "IMP980315XY2", "Importadora del Norte SA de CV", "0.00", "0.00", "0.00", true, "17400.00"));
        lote.documentos.add(demo("P", "0452", "P", "GEC950210AB1", "Grúas y Equipos del Centro SA de CV",
                "CSE770605KL3", "Constructora Sesteo SA de CV", "0.00", "0.00", "0.00", true, "9570.00"));
        lote.documentos.add(demo("M", "9901", "I", "RFCINVALIDO99", "Emisor con RFC inválido",
                "GEC950210AB1", "Grúas y Equipos del Centro SA de CV", "1000.00", "160.00", "1160.00", false, null));
        return lote;
    }

    private CfdiDocument demo(String serie, String folio, String tipo, String rfcEmisor, String nombreEmisor,
            String rfcReceptor, String nombreReceptor, String subtotal, String iva, String total,
            boolean esPago, String montoPagado) {
        CfdiDocument doc = new CfdiDocument();
        doc.setVersion("4.0");
        doc.setSerie(serie);
        doc.setFolio(folio);
        doc.setFecha("2026-02-" + (10 + lote.documentos.size()) + "T10:1" + lote.documentos.size() + ":00");
        doc.setTipoDeComprobante(tipo);
        doc.setEmisorRfc(rfcEmisor);
        doc.setEmisorNombre(nombreEmisor);
        doc.setReceptorRfc(rfcReceptor);
        doc.setReceptorNombre(nombreReceptor);
        doc.setMoneda("MXN");
        doc.setMetodoPago(esPago ? "PPD" : "PUE");
        doc.setSubtotal(new BigDecimal(subtotal));
        doc.setIva(new BigDecimal(iva));
        doc.setTotal(new BigDecimal(total));
        doc.setComplementoPago(esPago);
        if (montoPagado != null) {
            doc.setMontoPagado(new BigDecimal(montoPagado));
        }
        doc.setUuid("DEMO-" + serie + folio + "-4F2A-9C1D-DEMO0000000" + (lote.documentos.size() + 1));
        doc.setNombreArchivo("demo-" + serie + folio + ".xml");
        finalizar(doc);
        return doc;
    }
}
