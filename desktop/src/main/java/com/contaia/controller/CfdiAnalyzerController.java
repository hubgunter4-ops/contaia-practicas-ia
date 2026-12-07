package com.contaia.controller;

import java.io.File;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import com.contaia.model.CfdiDocument;
import com.contaia.model.ResumenConcepto;
import com.contaia.service.ExcelExportService;
import com.contaia.service.RfcValidatorService;
import com.contaia.service.XmlParserService;

import javafx.application.Platform;
import javafx.beans.property.SimpleStringProperty;
import javafx.collections.FXCollections;
import javafx.concurrent.Task;
import javafx.fxml.FXML;
import javafx.scene.control.Button;
import javafx.scene.control.Label;
import javafx.scene.control.ProgressIndicator;
import javafx.scene.control.TableCell;
import javafx.scene.control.TableColumn;
import javafx.scene.control.TableView;
import javafx.scene.control.Tooltip;
import javafx.scene.control.cell.PropertyValueFactory;
import javafx.scene.input.DragEvent;
import javafx.scene.input.Dragboard;
import javafx.scene.input.TransferMode;
import javafx.scene.layout.StackPane;
import javafx.scene.layout.VBox;
import javafx.stage.FileChooser;

/**
 * Módulo 1: Analizador CFDI 4.0. Drag & drop de .xml/.zip, tabla agrupada
 * por clasificación, panel de hallazgos y exportación a Excel.
 */
public class CfdiAnalyzerController {

    private final XmlParserService parser = new XmlParserService();
    private final RfcValidatorService rfcValidator = new RfcValidatorService();
    private final ExcelExportService excel = new ExcelExportService();
    private final NumberFormat moneda = NumberFormat.getCurrencyInstance(new Locale("es", "MX"));

    private ActividadListener listener;
    private List<CfdiDocument> documentos = new ArrayList<>();

    @FXML
    private StackPane dropZone;

    @FXML
    private Button btnSeleccionar;

    @FXML
    private Button btnDemo;

    @FXML
    private Button btnExportar;

    @FXML
    private TableView<CfdiDocument> tablaCfdi;

    @FXML
    private VBox estadoVacio;

    @FXML
    private StackPane areaTabla;

    @FXML
    private VBox cargando;

    @FXML
    private Label lblValidos;

    @FXML
    private Label lblRfcAlertas;

    @FXML
    private Label lblPagos;

    @FXML
    private Label lblMontoTotal;

    @FXML
    private void initialize() {
        moneda.setMaximumFractionDigits(2);
        configurarTabla();
        configurarDragAndDrop();
        btnExportar.setDisable(true);
        mostrarEstadoVacio(true);
    }

    public void setListener(ActividadListener listener) {
        this.listener = listener;
    }

    @SuppressWarnings("unchecked")
    private void configurarTabla() {
        TableColumn<CfdiDocument, String> clasificacion = new TableColumn<>("Clasificación");
        clasificacion.setCellValueFactory(new PropertyValueFactory<>("clasificacion"));
        clasificacion.setPrefWidth(170);

        TableColumn<CfdiDocument, String> folio = new TableColumn<>("Folio");
        folio.setCellValueFactory(new PropertyValueFactory<>("serieFolio"));
        folio.setPrefWidth(90);

        TableColumn<CfdiDocument, String> emisor = new TableColumn<>("RFC Emisor");
        emisor.setCellValueFactory(new PropertyValueFactory<>("emisorRfc"));
        emisor.setPrefWidth(130);

        TableColumn<CfdiDocument, String> receptor = new TableColumn<>("RFC Receptor");
        receptor.setCellValueFactory(new PropertyValueFactory<>("receptorRfc"));
        receptor.setPrefWidth(130);

        TableColumn<CfdiDocument, String> fecha = new TableColumn<>("Fecha");
        fecha.setCellValueFactory(data -> new SimpleStringProperty(
                data.getValue().getFecha() == null ? "" : data.getValue().getFecha().substring(0, 10)));
        fecha.setPrefWidth(100);

        TableColumn<CfdiDocument, BigDecimal> subtotal = columnaMonetaria("Subtotal", "subtotal", 120);
        TableColumn<CfdiDocument, BigDecimal> iva = columnaMonetaria("IVA", "iva", 110);
        TableColumn<CfdiDocument, BigDecimal> total = columnaMonetaria("Total", "total", 130);

        TableColumn<CfdiDocument, String> estado = new TableColumn<>("Estado");
        estado.setCellValueFactory(new PropertyValueFactory<>("estado"));
        estado.setPrefWidth(110);
        estado.setCellFactory(column -> new TableCell<>() {
            @Override
            protected void updateItem(String item, boolean empty) {
                super.updateItem(item, empty);
                getStyleClass().removeAll("badge", "badge-valid", "badge-warn", "badge-error", "badge-info",
                        "estado-cell");
                if (empty || item == null) {
                    setText(null);
                } else {
                    setText(item);
                    getStyleClass().addAll("estado-cell", "badge",
                            CfdiDocument.ESTADO_VALIDO.equals(item) ? "badge-valid" : "badge-warn");
                }
            }
        });

        tablaCfdi.getColumns().setAll(List.of(clasificacion, folio, emisor, receptor, fecha, subtotal, iva, total,
                estado));
        tablaCfdi.setColumnResizePolicy(TableView.UNCONSTRAINED_RESIZE_POLICY);
        tablaCfdi.setPlaceholder(new Label(""));
    }

    private TableColumn<CfdiDocument, BigDecimal> columnaMonetaria(String titulo, String propiedad, double ancho) {
        TableColumn<CfdiDocument, BigDecimal> column = new TableColumn<>(titulo);
        column.setCellValueFactory(new PropertyValueFactory<>(propiedad));
        column.setPrefWidth(ancho);
        column.setStyle("-fx-alignment: CENTER-RIGHT;");
        column.setCellFactory(col -> new TableCell<>() {
            @Override
            protected void updateItem(BigDecimal item, boolean empty) {
                super.updateItem(item, empty);
                if (empty || item == null) {
                    setText(null);
                } else {
                    setText(moneda.format(item));
                }
            }
        });
        return column;
    }

    private void configurarDragAndDrop() {
        dropZone.setOnDragOver((DragEvent event) -> {
            if (event.getGestureSource() != dropZone && event.getDragboard().hasFiles()) {
                event.acceptTransferModes(TransferMode.COPY);
            }
            event.consume();
        });
        dropZone.setOnDragDropped((DragEvent event) -> {
            Dragboard db = event.getDragboard();
            if (db.hasFiles()) {
                procesarArchivos(new ArrayList<>(db.getFiles()));
                event.setDropCompleted(true);
            }
            event.consume();
        });
    }

    @FXML
    private void seleccionarArchivos() {
        FileChooser chooser = new FileChooser();
        chooser.setTitle("Seleccionar CFDI (.xml) o lote (.zip)");
        chooser.getExtensionFilters().addAll(
                new FileChooser.ExtensionFilter("CFDI y lotes", "*.xml", "*.zip"),
                new FileChooser.ExtensionFilter("Todos los archivos", "*.*"));
        List<File> archivos = chooser.showOpenMultipleDialog(dropZone.getScene().getWindow());
        if (archivos != null && !archivos.isEmpty()) {
            procesarArchivos(archivos);
        }
    }

    @FXML
    private void cargarMuestraDemo() {
        Task<XmlParserService.ResultadoLote> task = new Task<>() {
            @Override
            protected XmlParserService.ResultadoLote call() {
                return parser.generarMuestraDemo();
            }
        };
        ejecutarLote(task, "muestra demo");
    }

    private void procesarArchivos(List<File> archivos) {
        Task<XmlParserService.ResultadoLote> task = new Task<>() {
            @Override
            protected XmlParserService.ResultadoLote call() {
                return parser.procesarArchivos(archivos);
            }
        };
        ejecutarLote(task, archivos.size() + " archivo(s)");
    }

    private void ejecutarLote(Task<XmlParserService.ResultadoLote> task, String descripcion) {
        btnSeleccionar.setDisable(true);
        btnDemo.setDisable(true);
        btnExportar.setDisable(true);
        mostrarEstadoVacio(false);
        mostrarCargando(true);

        task.setOnSucceeded(event -> {
            XmlParserService.ResultadoLote lote = task.getValue();
            documentos = new ArrayList<>(lote.getDocumentos());
            documentos.sort(Comparator.comparing(CfdiDocument::getClasificacion)
                    .thenComparing(CfdiDocument::getSerieFolio));
            actualizarVista(lote);
            mostrarCargando(false);
            btnSeleccionar.setDisable(false);
            btnDemo.setDisable(false);
            btnExportar.setDisable(documentos.isEmpty());
            notificarActividad("Procesados " + documentos.size() + " CFDI de " + descripcion);
            for (String error : lote.getErrores()) {
                notificarAlerta(error);
            }
        });
        task.setOnFailed(event -> {
            mostrarCargando(false);
            btnSeleccionar.setDisable(false);
            btnDemo.setDisable(false);
            Throwable ex = task.getException();
            notificarAlerta("Error al procesar " + descripcion + ": "
                    + (ex == null ? "desconocido" : ex.getMessage()));
        });

        Thread hilo = new Thread(task, "cfdi-loader");
        hilo.setDaemon(true);
        hilo.start();
    }

    private void actualizarVista(XmlParserService.ResultadoLote lote) {
        tablaCfdi.setItems(FXCollections.observableArrayList(documentos));

        Set<String> rfcConAlerta = new HashSet<>();
        long validos = 0;
        BigDecimal montoTotal = BigDecimal.ZERO;
        for (CfdiDocument doc : documentos) {
            boolean emisorOk = rfcValidator.esValido(doc.getEmisorRfc());
            boolean receptorOk = rfcValidator.esValido(doc.getReceptorRfc());
            if (!emisorOk) {
                rfcConAlerta.add(nvl(doc.getEmisorRfc()));
            }
            if (!receptorOk) {
                rfcConAlerta.add(nvl(doc.getReceptorRfc()));
            }
            boolean consistente = doc.getTotal().subtract(doc.getSubtotal().add(doc.getIva())
                    .subtract(doc.getRetenciones())).abs().compareTo(new BigDecimal("0.01")) <= 0;
            if (emisorOk && receptorOk && consistente) {
                validos++;
                doc.setEstado(CfdiDocument.ESTADO_VALIDO);
            } else {
                doc.setEstado(CfdiDocument.ESTADO_REVISAR);
            }
            montoTotal = montoTotal.add(doc.isComplementoPago() ? doc.getMontoPagado() : doc.getTotal());
        }
        tablaCfdi.refresh();

        lblValidos.setText(validos + " / " + documentos.size());
        lblRfcAlertas.setText(String.valueOf(rfcConAlerta.size()));
        lblPagos.setText(String.valueOf(documentos.stream().filter(CfdiDocument::isComplementoPago).count()));
        lblMontoTotal.setText(moneda.format(montoTotal));

        mostrarEstadoVacio(documentos.isEmpty());
    }

    private void mostrarEstadoVacio(boolean vacio) {
        estadoVacio.setVisible(vacio);
        estadoVacio.setManaged(vacio);
        areaTabla.setVisible(!vacio);
        areaTabla.setManaged(!vacio);
    }

    private void mostrarCargando(boolean activo) {
        cargando.setVisible(activo);
        cargando.setManaged(activo);
    }

    @FXML
    private void exportarExcel() {
        if (documentos.isEmpty()) {
            return;
        }
        FileChooser chooser = new FileChooser();
        chooser.setTitle("Exportar análisis a Excel");
        chooser.getExtensionFilters().add(new FileChooser.ExtensionFilter("Libro de Excel", "*.xlsx"));
        chooser.setInitialFileName("analisis-cfdi.xlsx");
        File destino = chooser.showSaveDialog(tablaCfdi.getScene().getWindow());
        if (destino == null) {
            return;
        }
        Task<File> task = new Task<>() {
            @Override
            protected File call() throws Exception {
                return excel.exportarCfdi(documentos, destino);
            }
        };
        task.setOnSucceeded(event -> {
            notificarActividad("Exportación a Excel: " + destino.getName());
            tooltipTemporal(btnExportar, "Archivo generado: " + destino.getAbsolutePath());
        });
        task.setOnFailed(event -> notificarAlerta("Error al exportar: " + task.getException().getMessage()));
        Thread hilo = new Thread(task, "cfdi-export");
        hilo.setDaemon(true);
        hilo.start();
    }

    /** Resumen por clasificación para la Portada / Panel. */
    public List<ResumenConcepto> resumenPorGrupo() {
        List<ResumenConcepto> resumen = new ArrayList<>();
        for (String grupo : List.of(CfdiDocument.GRUPO_EMITIDOS, CfdiDocument.GRUPO_RECIBIDOS,
                CfdiDocument.GRUPO_NOTAS_CREDITO, CfdiDocument.GRUPO_PAGOS)) {
            ResumenConcepto acumulado = new ResumenConcepto(grupo);
            for (CfdiDocument doc : documentos) {
                if (doc.getClasificacion().equals(grupo)) {
                    acumulado.acumular(doc.getSubtotal(), doc.getIva(),
                            doc.isComplementoPago() ? doc.getMontoPagado() : doc.getTotal());
                }
            }
            resumen.add(acumulado);
        }
        return resumen;
    }

    public List<CfdiDocument> getDocumentos() {
        return new ArrayList<>(documentos);
    }

    private void tooltipTemporal(Button boton, String texto) {
        Tooltip tooltip = new Tooltip(texto);
        boton.setTooltip(tooltip);
        Platform.runLater(() -> new Thread(() -> {
            try {
                Thread.sleep(4000);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            Platform.runLater(() -> boton.setTooltip(null));
        }).start());
    }

    private void notificarActividad(String mensaje) {
        if (listener != null) {
            listener.onActividad(mensaje);
        }
    }

    private void notificarAlerta(String mensaje) {
        if (listener != null) {
            listener.onAlerta(mensaje);
        }
    }

    private static String nvl(String value) {
        return value == null ? "" : value;
    }
}
