package com.contaia.service;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

import com.contaia.model.CfdiDocument;
import com.contaia.model.PolizaItem;

/**
 * Generación y lectura de reportes .xlsx con Apache POI. Incluye encabezados
 * con estilo de marca, fila congelada, formato monetario y anchos automáticos.
 */
public class ExcelExportService {

    private static final String[] ENCABEZADOS_CFDI = {
            "Clasificación", "Serie-Folio", "Fecha", "Versión", "RFC Emisor", "Nombre Emisor",
            "RFC Receptor", "Nombre Receptor", "Moneda", "Subtotal", "IVA", "Retenciones",
            "Total", "Monto pagado", "UUID", "Estado", "Archivo"
    };

    private static final String[] ENCABEZADOS_POLIZA = {
            "Folio", "Cuenta", "Concepto", "Cargo", "Abono"
    };

    public File exportarCfdi(List<CfdiDocument> documentos, File destino) throws IOException {
        try (Workbook wb = new XSSFWorkbook()) {
            Sheet sheet = wb.createSheet("CFDI");
            CellStyle header = estiloEncabezado(wb);
            CellStyle moneda = estiloMoneda(wb);
            CellStyle texto = estiloTexto(wb);

            Row encabezado = sheet.createRow(0);
            for (int i = 0; i < ENCABEZADOS_CFDI.length; i++) {
                Cell cell = encabezado.createCell(i);
                cell.setCellValue(ENCABEZADOS_CFDI[i]);
                cell.setCellStyle(header);
            }

            int fila = 1;
            for (CfdiDocument doc : documentos) {
                Row row = sheet.createRow(fila++);
                row.createCell(0).setCellValue(doc.getClasificacion());
                row.createCell(1).setCellValue(doc.getSerieFolio());
                row.createCell(2).setCellValue(nvl(doc.getFecha()));
                row.createCell(3).setCellValue(nvl(doc.getVersion()));
                row.createCell(4).setCellValue(nvl(doc.getEmisorRfc()));
                row.createCell(5).setCellValue(nvl(doc.getEmisorNombre()));
                row.createCell(6).setCellValue(nvl(doc.getReceptorRfc()));
                row.createCell(7).setCellValue(nvl(doc.getReceptorNombre()));
                row.createCell(8).setCellValue(doc.getMoneda());
                celdaMonetaria(row, 9, doc.getSubtotal(), moneda);
                celdaMonetaria(row, 10, doc.getIva(), moneda);
                celdaMonetaria(row, 11, doc.getRetenciones(), moneda);
                celdaMonetaria(row, 12, doc.getTotal(), moneda);
                celdaMonetaria(row, 13, doc.getMontoPagado(), moneda);
                row.createCell(14).setCellValue(nvl(doc.getUuid()));
                row.createCell(15).setCellValue(doc.getEstado());
                row.createCell(16).setCellValue(nvl(doc.getNombreArchivo()));
            }

            sheet.createFreezePane(0, 1);
            autoSize(sheet, ENCABEZADOS_CFDI.length);
            escribir(wb, destino);
        }
        return destino;
    }

    public File exportarPolizas(List<PolizaItem> poliza, File destino) throws IOException {
        try (Workbook wb = new XSSFWorkbook()) {
            Sheet sheet = wb.createSheet("Póliza");
            CellStyle header = estiloEncabezado(wb);
            CellStyle moneda = estiloMoneda(wb);

            Row encabezado = sheet.createRow(0);
            for (int i = 0; i < ENCABEZADOS_POLIZA.length; i++) {
                Cell cell = encabezado.createCell(i);
                cell.setCellValue(ENCABEZADOS_POLIZA[i]);
                cell.setCellStyle(header);
            }

            int fila = 1;
            for (PolizaItem item : poliza) {
                Row row = sheet.createRow(fila++);
                row.createCell(0).setCellValue(nvl(item.getFolio()));
                row.createCell(1).setCellValue(nvl(item.getCuenta()));
                row.createCell(2).setCellValue(nvl(item.getConcepto()));
                celdaMonetaria(row, 3, item.getCargo(), moneda);
                celdaMonetaria(row, 4, item.getAbono(), moneda);
            }

            Row totales = sheet.createRow(fila);
            totales.createCell(2).setCellValue("Totales");
            totales.createCell(3).setCellValue(suma(poliza.stream().map(PolizaItem::getCargo).toList()).doubleValue());
            totales.createCell(4).setCellValue(suma(poliza.stream().map(PolizaItem::getAbono).toList()).doubleValue());

            sheet.createFreezePane(0, 1);
            autoSize(sheet, ENCABEZADOS_POLIZA.length);
            escribir(wb, destino);
        }
        return destino;
    }

    /** Lee un .xlsx base (Creador de Pagos 2.0) y devuelve las filas como listas de texto. */
    public List<List<String>> leerExcel(File origen) throws IOException {
        List<List<String>> filas = new ArrayList<>();
        try (Workbook wb = org.apache.poi.ss.usermodel.WorkbookFactory.create(origen, null, true)) {
            Sheet sheet = wb.getSheetAt(0);
            for (Row row : sheet) {
                List<String> valores = new ArrayList<>();
                int ultima = Math.max(row.getLastCellNum(), 1);
                for (int c = 0; c < ultima; c++) {
                    Cell cell = row.getCell(c);
                    valores.add(cell == null ? "" : valorCelda(cell));
                }
                filas.add(valores);
            }
        }
        return filas;
    }

    private String valorCelda(Cell cell) {
        return switch (cell.getCellType()) {
            case STRING -> cell.getStringCellValue().trim();
            case NUMERIC -> {
                double value = cell.getNumericCellValue();
                if (value == Math.floor(value) && !cell.getCellStyle().getDataFormatString().contains("0.00")) {
                    yield String.valueOf((long) value);
                }
                yield BigDecimal.valueOf(value).toPlainString();
            }
            case BOOLEAN -> String.valueOf(cell.getBooleanCellValue());
            case FORMULA -> cell.getCellFormula();
            default -> "";
        };
    }

    private void celdaMonetaria(Row row, int columna, BigDecimal valor, CellStyle estilo) {
        Cell cell = row.createCell(columna);
        cell.setCellValue(valor.doubleValue());
        cell.setCellStyle(estilo);
    }

    private CellStyle estiloEncabezado(Workbook wb) {
        CellStyle style = wb.createCellStyle();
        Font font = wb.createFont();
        font.setBold(true);
        font.setColor(IndexedColors.WHITE.getIndex());
        style.setFont(font);
        style.setFillForegroundColor(IndexedColors.TEAL.getIndex());
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        style.setAlignment(HorizontalAlignment.CENTER);
        style.setBorderBottom(BorderStyle.THIN);
        style.setBorderTop(BorderStyle.THIN);
        style.setBorderLeft(BorderStyle.THIN);
        style.setBorderRight(BorderStyle.THIN);
        return style;
    }

    private CellStyle estiloMoneda(Workbook wb) {
        CellStyle style = wb.createCellStyle();
        style.setDataFormat(wb.createDataFormat().getFormat("#,##0.00;[Red]-#,##0.00"));
        return style;
    }

    private void autoSize(Sheet sheet, int columnas) {
        for (int i = 0; i < columnas; i++) {
            sheet.autoSizeColumn(i);
            int ancho = Math.min(sheet.getColumnWidth(i) + 512, 12000);
            sheet.setColumnWidth(i, ancho);
        }
    }

    private void escribir(Workbook wb, File destino) throws IOException {
        File parent = destino.getAbsoluteFile().getParentFile();
        if (parent != null) {
            parent.mkdirs();
        }
        try (FileOutputStream out = new FileOutputStream(destino)) {
            wb.write(out);
        }
    }

    private BigDecimal suma(List<BigDecimal> valores) {
        return valores.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static String nvl(String value) {
        return value == null ? "" : value;
    }
}
