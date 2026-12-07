package com.contaia.controller;

import java.io.File;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import com.contaia.model.CfdiDocument;
import com.contaia.model.PolizaItem;
import com.contaia.service.ExcelExportService;
import com.contaia.service.RfcValidatorService;

import javafx.beans.property.SimpleStringProperty;
import javafx.collections.FXCollections;
import javafx.fxml.FXML;
import javafx.scene.control.Button;
import javafx.scene.control.Label;
import javafx.scene.control.TableColumn;
import javafx.scene.control.TableView;
import javafx.scene.control.cell.PropertyValueFactory;
import javafx.scene.layout.HBox;
import javafx.scene.layout.VBox;
import javafx.stage.FileChooser;

/**
 * Módulo 2: Creador de Pagos 2.0. Flujo en 3 pasos:
 * 1. Carga (xlsx base) -> 2. Dictamen (RFC y reglas) -> 3. Vistas (póliza).
 */
public class PagosController {

    private final ExcelExportService excel = new ExcelExportService();
    private final RfcValidatorService rfcValidator = new RfcValidatorService();
    private final NumberFormat moneda = NumberFormat.getCurrencyInstance(new Locale("es", "MX"));

    private ActividadListener listener;
    private List<List<String>> filasBase = new ArrayList<>();
    private final List<String> dictamen = new ArrayList<>();
    private final List<PolizaItem> polizaSugerida = new ArrayList<>();

    @FXML
    private VBox pasoCarga;

    @FXML
    private VBox pasoDictamen;

    @FXML
    private VBox pasoVistas;

    @FXML
    private Label lblArchivoCargado;

    @FXML
    private Label lblFilasLeidas;

    @FXML
    private Button btnPasoDictamen;

    @FXML
    private TableView<String> tablaDictamen;

    @FXML
    private Button btnPasoVistas;

    @FXML
    private TableView<PolizaItem> tablaPoliza;

    @FXML
    private Button btnGuardarBorrador;

    @FXML
    private void initialize() {
        moneda.setMaximumFractionDigits(2);
        configurarTablaDictamen();
        configurarTablaPoliza();
        btnPasoDictamen.setDisable(true);
        btnPasoVistas.setDisable(true);
        btnGuardarBorrador.setDisable(true);
        lblArchivoCargado.setText("Sin archivo base");
    }

    public void setListener(ActividadListener listener) {
        this.listener = listener;
    }

    @SuppressWarnings("unchecked")
    private void configurarTablaDictamen() {
        TableColumn<String, String> hallazgo = new TableColumn<>("Hallazgo del dictamen");
        hallazgo.setCellValueFactory(data -> new SimpleStringProperty(data.getValue()));
        hallazgo.setPrefWidth(420);
        tablaDictamen.getColumns().setAll(hallazgo);
        tablaDictamen.setColumnResizePolicy(TableView.UNCONSTRAINED_RESIZE_POLICY);
    }

    @SuppressWarnings("unchecked")
    private void configurarTablaPoliza() {
        TableColumn<PolizaItem, String> folio = new TableColumn<>("Folio");
        folio.setCellValueFactory(new PropertyValueFactory<>("folio"));
        folio.setPrefWidth(80);

        TableColumn<PolizaItem, String> cuenta = new TableColumn<>("Cuenta");
        cuenta.setCellValueFactory(new PropertyValueFactory<>("cuenta"));
        cuenta.setPrefWidth(140);

        TableColumn<PolizaItem, String> concepto = new TableColumn<>("Concepto");
        concepto.setCellValueFactory(new PropertyValueFactory<>("concepto"));
        concepto.setPrefWidth(260);

        TableColumn<PolizaItem, BigDecimal> cargo = new TableColumn<>("Cargo");
        cargo.setCellValueFactory(new PropertyValueFactory<>("cargo"));
        cargo.setPrefWidth(120);
        cargo.setStyle("-fx-alignment: CENTER-RIGHT;");
        cargo.setCellFactory(col -> celdaMonetaria());

        TableColumn<PolizaItem, BigDecimal> abono = new TableColumn<>("Abono");
        abono.setCellValueFactory(new PropertyValueFactory<>("abono"));
        abono.setPrefWidth(120);
        abono.setStyle("-fx-alignment: CENTER-RIGHT;");
        abono.setCellFactory(col -> celdaMonetaria());

        tablaPoliza.getColumns().setAll(List.of(folio, cuenta, concepto, cargo, abono));
        tablaPoliza.setColumnResizePolicy(TableView.UNCONSTRAINED_RESIZE_POLICY);
    }

    private javafx.scene.control.TableCell<PolizaItem, BigDecimal> celdaMonetaria() {
        return new javafx.scene.control.TableCell<>() {
            @Override
            protected void updateItem(BigDecimal item, boolean empty) {
                super.updateItem(item, empty);
                setText(empty || item == null ? null : moneda.format(item));
            }
        };
    }

    @FXML
    private void importarBase() {
        FileChooser chooser = new FileChooser();
        chooser.setTitle("Importar .xlsx base de pagos");
        chooser.getExtensionFilters().add(new FileChooser.ExtensionFilter("Libro de Excel", "*.xlsx"));
        File origen = chooser.showOpenDialog(pasoCarga.getScene().getWindow());
        if (origen == null) {
            return;
        }
        try {
            filasBase = excel.leerExcel(origen);
            lblArchivoCargado.setText(origen.getName());
            lblFilasLeidas.setText((filasBase.isEmpty() ? 0 : filasBase.size() - 1) + " filas de datos");
            btnPasoDictamen.setDisable(filasBase.size() < 2);
            dictamen.clear();
            polizaSugerida.clear();
            tablaDictamen.setItems(FXCollections.observableArrayList());
            tablaPoliza.setItems(FXCollections.observableArrayList());
            btnPasoVistas.setDisable(true);
            btnGuardarBorrador.setDisable(true);
            notificarActividad("Base de pagos importada: " + origen.getName());
        } catch (Exception ex) {
            notificarAlerta("No se pudo leer " + origen.getName() + ": " + ex.getMessage());
        }
    }

    @FXML
    private void ejecutarDictamen() {
        dictamen.clear();
        if (filasBase.size() < 2) {
            dictamen.add("El archivo base no contiene filas de datos.");
        } else {
            List<String> encabezados = filasBase.get(0).stream().map(v -> v == null ? "" : v.trim().toLowerCase())
                    .toList();
            int colRfc = indiceDe(encabezados, "rfc", "rfc receptor", "rfc emisor");
            int colMonto = indiceDe(encabezados, "monto", "importe", "monto pagado", "total");
            if (colRfc < 0 || colMonto < 0) {
                dictamen.add("Estructura no reconocida: se requieren columnas «RFC» y «Monto».");
            } else {
                int errores = 0;
                for (int i = 1; i < filasBase.size(); i++) {
                    List<String> fila = filasBase.get(i);
                    String rfc = valor(fila, colRfc);
                    String monto = valor(fila, colMonto);
                    if (rfc.isBlank() && monto.isBlank()) {
                        continue;
                    }
                    RfcValidatorService.Validacion validacion = rfcValidator.validar(rfc);
                    if (!validacion.valido()) {
                        errores++;
                        dictamen.add("Fila " + (i + 1) + ": " + validacion.mensaje());
                    }
                    try {
                        if (!monto.isBlank() && new BigDecimal(monto.trim()).signum() <= 0) {
                            errores++;
                            dictamen.add("Fila " + (i + 1) + ": el monto debe ser mayor a cero.");
                        }
                    } catch (NumberFormatException ex) {
                        errores++;
                        dictamen.add("Fila " + (i + 1) + ": monto no numérico (" + monto + ").");
                    }
                }
                if (errores == 0) {
                    dictamen.add("Dictamen favorable: estructura y RFC válidos en todas las filas.");
                } else {
                    dictamen.add(0, errores + " hallazgo(s) requieren corrección antes de generar pólizas.");
                }
            }
        }
        tablaDictamen.setItems(FXCollections.observableArrayList(dictamen));
        boolean favorable = dictamen.stream().anyMatch(m -> m.startsWith("Dictamen favorable"));
        btnPasoVistas.setDisable(!favorable);
        notificarActividad("Dictamen de pagos ejecutado: " + dictamen.size() + " línea(s)");
    }

    @FXML
    private void generarPolizasSugeridas() {
        polizaSugerida.clear();
        String folio = "PG-" + java.time.LocalDate.now().format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE);
        List<CfdiDocument> pagos = documentosDePago();
        if (!pagos.isEmpty()) {
            for (CfdiDocument pago : pagos) {
                BigDecimal monto = pago.getMontoPagado().signum() > 0 ? pago.getMontoPagado() : pago.getTotal();
                if (monto.signum() <= 0) {
                    continue;
                }
                polizaSugerida.add(new PolizaItem(folio, "1101 Bancos", "Pago recibido de "
                        + nvl(pago.getReceptorRfc()), monto, BigDecimal.ZERO));
                polizaSugerida.add(new PolizaItem(folio, "1150 Clientes", "Aplicación de pago documento "
                        + pago.getSerieFolio(), BigDecimal.ZERO, monto));
            }
        } else if (!filasBase.isEmpty()) {
            List<String> encabezados = filasBase.get(0).stream().map(v -> v == null ? "" : v.trim().toLowerCase())
                    .toList();
            int colRfc = indiceDe(encabezados, "rfc", "rfc receptor", "rfc emisor");
            int colMonto = indiceDe(encabezados, "monto", "importe", "monto pagado", "total");
            for (int i = 1; i < filasBase.size(); i++) {
                List<String> fila = filasBase.get(i);
                String rfc = valor(fila, colRfc);
                BigDecimal monto;
                try {
                    monto = new BigDecimal(valor(fila, colMonto).trim());
                } catch (Exception ex) {
                    continue;
                }
                if (monto.signum() <= 0) {
                    continue;
                }
                polizaSugerida.add(new PolizaItem(folio, "2101 Proveedores", "Pago a " + rfc, monto, BigDecimal.ZERO));
                polizaSugerida.add(new PolizaItem(folio, "1101 Bancos", "Egreso bancario " + rfc,
                        BigDecimal.ZERO, monto));
            }
        }
        tablaPoliza.setItems(FXCollections.observableArrayList(polizaSugerida));
        btnGuardarBorrador.setDisable(polizaSugerida.isEmpty());
        notificarActividad("Pólizas sugeridas: " + polizaSugerida.size() + " línea(s) en " + folio);
        notificarAlerta("Las pólizas sugeridas son propuesta: revísalas antes de registrarlas en tu sistema.");
    }

    private List<CfdiDocument> documentosDePago() {
        List<CfdiDocument> pagos = new ArrayList<>();
        if (cfdi != null) {
            for (CfdiDocument doc : cfdi.getDocumentos()) {
                if (doc.isComplementoPago() && doc.getMontoPagado().signum() > 0) {
                    pagos.add(doc);
                }
            }
        }
        return pagos;
    }

    @FXML
    private void guardarBorrador() {
        if (polizaSugerida.isEmpty()) {
            return;
        }
        FileChooser chooser = new FileChooser();
        chooser.setTitle("Guardar borrador de pólizas");
        chooser.getExtensionFilters().add(new FileChooser.ExtensionFilter("Libro de Excel", "*.xlsx"));
        chooser.setInitialFileName("borrador-polizas-pagos.xlsx");
        File destino = chooser.showSaveDialog(tablaPoliza.getScene().getWindow());
        if (destino == null) {
            return;
        }
        try {
            excel.exportarPolizas(polizaSugerida, destino);
            notificarActividad("Borrador guardado: " + destino.getName());
        } catch (Exception ex) {
            notificarAlerta("No se pudo guardar el borrador: " + ex.getMessage());
        }
    }

    private CfdiAnalyzerController cfdi;

    public void setCfdiAnalyzer(CfdiAnalyzerController cfdiAnalyzer) {
        this.cfdi = cfdiAnalyzer;
    }

    private static int indiceDe(List<String> encabezados, String... candidatos) {
        for (String candidato : candidatos) {
            for (int i = 0; i < encabezados.size(); i++) {
                if (encabezados.get(i).contains(candidato)) {
                    return i;
                }
            }
        }
        return -1;
    }

    private static String valor(List<String> fila, int indice) {
        if (indice < 0 || indice >= fila.size()) {
            return "";
        }
        String value = fila.get(indice);
        return value == null ? "" : value.trim();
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
