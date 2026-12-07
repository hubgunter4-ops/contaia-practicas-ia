package com.contaia;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.contaia.model.CfdiDocument;
import com.contaia.service.ExcelExportService;
import com.contaia.service.RfcValidatorService;
import com.contaia.service.XmlParserService;

/**
 * Pruebas del Analizador CFDI 4.0: parser XML/ZIP, clasificación,
 * validador de RFC, muestra demo y roundtrip de exportación a Excel.
 */
class XmlParserServiceTest {

    @TempDir
    Path tempDir;

    private XmlParserService service() {
        return new XmlParserService();
    }

    private InputStream fixture(String nombre) {
        return getClass().getResourceAsStream("/fixtures/" + nombre);
    }

    @Test
    void parseaCfdiDeIngresoConImpuestosYTimbre() throws Exception {
        try (InputStream in = fixture("cfdi-ingreso-4.0.xml")) {
            CfdiDocument doc = service().parsearXml(in);
            assertNotNull(doc);
            assertEquals("4.0", doc.getVersion());
            assertEquals("1042", doc.getFolio());
            assertEquals("A-1042", doc.getSerieFolio());
            assertEquals("GEC950210AB1", doc.getEmisorRfc());
            assertEquals("IMP980315XY2", doc.getReceptorRfc());
            assertEquals(0, new BigDecimal("15000.00").compareTo(doc.getSubtotal()));
            assertEquals(0, new BigDecimal("2400.00").compareTo(doc.getIva()));
            assertEquals(0, new BigDecimal("17400.00").compareTo(doc.getTotal()));
            assertEquals("A1B2C3D4-E5F6-4A2B-9C1D-DEMO000001042", doc.getUuid());
            assertEquals(CfdiDocument.GRUPO_EMITIDOS, doc.getClasificacion());
            assertFalse(doc.isComplementoPago());
        }
    }

    @Test
    void parseaComplementoDePago20() throws Exception {
        try (InputStream in = fixture("cfdi-pagos-4.0.xml")) {
            CfdiDocument doc = service().parsearXml(in);
            assertNotNull(doc);
            assertTrue(doc.isComplementoPago());
            assertEquals(CfdiDocument.GRUPO_PAGOS, doc.getClasificacion());
            assertEquals(0, new BigDecimal("17400.00").compareTo(doc.getMontoPagado()));
            assertEquals("B2C3D4E5-F6A7-4B3C-8D2E-DEMO000002451", doc.getUuid());
        }
    }

    @Test
    void procesaLoteZipConValidosEInvalidos() throws Exception {
        File zip = tempDir.resolve("lote-cfdi.zip").toFile();
        try (ZipOutputStream zos = new ZipOutputStream(new FileOutputStream(zip))) {
            zos.putNextEntry(new ZipEntry("ingreso.xml"));
            try (InputStream in = fixture("cfdi-ingreso-4.0.xml")) {
                in.transferTo(zos);
            }
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("roto.xml"));
            try (InputStream in = fixture("cfdi-invalido.xml")) {
                in.transferTo(zos);
            }
            zos.closeEntry();
        }

        XmlParserService.ResultadoLote lote = service().procesarArchivos(List.of(zip));
        assertEquals(1, lote.getDocumentos().size());
        assertEquals(1, lote.getErrores().size());
        assertEquals("A-1042", lote.getDocumentos().get(0).getSerieFolio());
        assertTrue(lote.hasErrores());
    }

    @Test
    void validaRfcDePersonasMoralesYFisicas() {
        RfcValidatorService validator = new RfcValidatorService();
        assertTrue(validator.esValido("GEC950210AB1"), "Persona moral válida (12)");
        assertTrue(validator.esValido("GEC9950210AB1"), "Persona física válida (13)");
        assertTrue(validator.esValido("gec950210ab1"), "Acepta minúsculas");
        assertFalse(validator.esValido(null), "RFC nulo");
        assertFalse(validator.esValido(""), "RFC vacío");
        assertFalse(validator.esValido("RFCINVALIDO99"), "Formato inválido");
        assertFalse(validator.esValido("GEC950210AB"), "Longitud inválida");
        assertFalse(validator.esValido("GEC951301AB1"), "Mes fuera de rango");
        assertFalse(validator.esValido("GEC950232AB1"), "Día fuera de rango");
    }

    @Test
    void muestraDemoRealistaConsistente() {
        XmlParserService.ResultadoLote demo = service().generarMuestraDemo();
        assertEquals(8, demo.getDocumentos().size());
        assertTrue(demo.getErrores().isEmpty());
        long pagos = demo.getDocumentos().stream().filter(CfdiDocument::isComplementoPago).count();
        assertEquals(2, pagos);
        for (CfdiDocument doc : demo.getDocumentos()) {
            assertNotNull(doc.getClasificacion());
            assertNotNull(doc.getUuid());
            assertTrue(doc.getTotal().signum() >= 0);
        }
    }

    @Test
    void exportaYReleeExcelDelAnalisis() throws Exception {
        XmlParserService.ResultadoLote demo = service().generarMuestraDemo();
        File destino = tempDir.resolve("analisis-cfdi.xlsx").toFile();
        new ExcelExportService().exportarCfdi(demo.getDocumentos(), destino);
        assertTrue(destino.exists() && destino.length() > 0);

        List<List<String>> filas = new ExcelExportService().leerExcel(destino);
        assertEquals(demo.getDocumentos().size() + 1, filas.size());
        assertEquals("Clasificación", filas.get(0).get(0));

        BigDecimal subtotalPrimero = new BigDecimal(filas.get(1).get(9));
        assertEquals(0, demo.getDocumentos().get(0).getSubtotal().compareTo(subtotalPrimero));
    }

    @Test
    void exportaPolizaYCierraEnBalance() throws Exception {
        List<com.contaia.model.PolizaItem> poliza = List.of(
                new com.contaia.model.PolizaItem("PG-20260220", "1101 Bancos", "Pago recibido",
                        new BigDecimal("17400.00"), BigDecimal.ZERO),
                new com.contaia.model.PolizaItem("PG-20260220", "1150 Clientes", "Aplicación de pago",
                        BigDecimal.ZERO, new BigDecimal("17400.00")));
        File destino = tempDir.resolve("borrador-polizas.xlsx").toFile();
        new ExcelExportService().exportarPolizas(poliza, destino);

        List<List<String>> filas = new ExcelExportService().leerExcel(destino);
        assertEquals(poliza.size() + 2, filas.size());
        BigDecimal cargo = new BigDecimal(filas.get(filas.size() - 1).get(3));
        BigDecimal abono = new BigDecimal(filas.get(filas.size() - 1).get(4));
        assertEquals(0, cargo.compareTo(abono), "La póliza debe quedar en balance");
    }
}
