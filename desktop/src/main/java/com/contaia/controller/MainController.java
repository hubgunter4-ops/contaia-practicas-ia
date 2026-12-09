package com.contaia.controller;

import java.util.List;

import javafx.fxml.FXML;
import javafx.scene.Node;
import javafx.scene.control.Button;
import javafx.scene.control.Label;
import javafx.scene.control.ListView;
import javafx.scene.layout.FlowPane;
import javafx.scene.layout.StackPane;
import javafx.scene.layout.VBox;

/**
 * Controlador principal: navegación por pestañas, panel de las 11
 * herramientas, columna de avisos y bitácora de actividad de la sesión.
 */
public class MainController {

    private record Herramienta(String nombre, String detalle, String badge, String vista) {
    }

    private static final List<Herramienta> HERRAMIENTAS = List.of(
            new Herramienta("CFDI 4.0", "Generar / Validar", "Válido", "viewCfdi"),
            new Herramienta("Asistente Local CFDI", "Reglas / Sugerencias", "Info", "viewPlaceholder"),
            new Herramienta("Tablas de Complementos de Pago", "Catálogos SAT", "Info", "viewPlaceholder"),
            new Herramienta("Creador de Pagos 2.0", "Dictamen y vistas", "Válido", "viewPagos"),
            new Herramienta("Conciliación Bancaria", "Comparativo", "Por revisar", "viewPlaceholder"),
            new Herramienta("Pólizas Sugeridas", "Cargo / Abono", "Info", "viewPolizas"),
            new Herramienta("Libro Diario", "Asientos", "Por revisar", "viewPlaceholder"),
            new Herramienta("DIOT", "Declaración informativa", "Info", "viewDiot"),
            new Herramienta("Papeles de Trabajo", "Workpapers", "Por revisar", "viewPlaceholder"),
            new Herramienta("Nómina", "CFDI de nómina", "Info", "viewPlaceholder"),
            new Herramienta("Monitor Fiscal", "Panel de control", "Válido", "viewPlaceholder"));

    @FXML
    private StackPane centerArea;

    @FXML
    private FlowPane toolGrid;

    @FXML
    private VBox viewPanel;

    @FXML
    private VBox viewCfdi;

    @FXML
    private VBox viewPagos;

    @FXML
    private VBox viewDiot;

    @FXML
    private VBox viewPolizas;

    @FXML
    private VBox viewPlaceholder;

    @FXML
    private Label placeholderTitulo;

    @FXML
    private Button tabPanel;

    @FXML
    private Button tabCfdi;

    @FXML
    private Button tabPagos;

    @FXML
    private Button tabDiot;

    @FXML
    private Button tabPolizas;

    @FXML
    private ListView<String> listaAlertas;

    @FXML
    private ListView<String> listaActividad;

    private CfdiAnalyzerController cfdiAnalyzerController;
    private PagosController pagosController;

    @FXML
    private void initialize() {
        construirPanelHerramientas();
        mostrarVista("viewPanel", tabPanel);

        cfdiAnalyzerController = subController("viewCfdi", CfdiAnalyzerController.class);
        pagosController = subController("viewPagos", PagosController.class);
        if (pagosController != null && cfdiAnalyzerController != null) {
            pagosController.setCfdiAnalyzer(cfdiAnalyzerController);
        }
        if (cfdiAnalyzerController != null) {
            cfdiAnalyzerController.setListener(new ActividadListener() {
                @Override
                public void onActividad(String mensaje) {
                    logActividad(mensaje);
                }

                @Override
                public void onAlerta(String mensaje) {
                    agregarAlerta(mensaje);
                }
            });
        }
        if (pagosController != null) {
            pagosController.setListener(new ActividadListener() {
                @Override
                public void onActividad(String mensaje) {
                    logActividad(mensaje);
                }

                @Override
                public void onAlerta(String mensaje) {
                    agregarAlerta(mensaje);
                }
            });
        }

        agregarAlerta("Turnstile y sesión local: sin conexión requerida. Todo se procesa en este equipo.");
        logActividad("ContaIA Desktop iniciada (v2.1 Local Edition)");
    }

    private void construirPanelHerramientas() {
        if (toolGrid == null) {
            return;
        }
        for (Herramienta herramienta : HERRAMIENTAS) {
            VBox card = new VBox(4);
            card.getStyleClass().addAll("tool-card");
            final String titulo = herramienta.nombre();
            card.setOnMouseClicked(event -> {
                if ("viewPlaceholder".equals(herramienta.vista()) && placeholderTitulo != null) {
                    placeholderTitulo.setText(titulo);
                }
                mostrarVista(herramienta.vista(), null);
            });

            Label nombre = new Label(herramienta.nombre());
            nombre.getStyleClass().add("tool-name");
            nombre.setWrapText(true);
            Label detalle = new Label(herramienta.detalle());
            detalle.getStyleClass().add("tool-detail");
            detalle.setWrapText(true);

            Label badge = new Label(herramienta.badge());
            badge.getStyleClass().addAll("badge", badgeClase(herramienta.badge()));

            card.getChildren().addAll(nombre, detalle, badge);
            card.setOnMouseEntered(event -> card.getStyleClass().add("tool-card-hover"));
            card.setOnMouseExited(event -> card.getStyleClass().remove("tool-card-hover"));
            toolGrid.getChildren().add(card);
        }
    }

    private String badgeClase(String badge) {
        return switch (badge) {
            case "Válido" -> "badge-valid";
            case "Por revisar" -> "badge-warn";
            case "Info" -> "badge-info";
            default -> "badge-info";
        };
    }

    @FXML
    private void mostrarPanel() {
        mostrarVista("viewPanel", tabPanel);
    }

    @FXML
    private void mostrarCfdi() {
        mostrarVista("viewCfdi", tabCfdi);
    }

    @FXML
    private void mostrarPagos() {
        mostrarVista("viewPagos", tabPagos);
    }

    @FXML
    private void mostrarDiot() {
        mostrarVista("viewDiot", tabDiot);
    }

    @FXML
    private void mostrarPolizas() {
        mostrarVista("viewPolizas", tabPolizas);
    }

    private void mostrarVista(String fxId, Button tabActiva) {
        if (centerArea == null) {
            return;
        }
        for (Node node : centerArea.getChildren()) {
            node.setVisible(node.getId() != null && node.getId().equals(fxId));
            node.setManaged(node.isVisible());
        }
        marcarTab(tabActiva);
    }

    private void marcarTab(Button tabActiva) {
        Button[] tabs = { tabPanel, tabCfdi, tabPagos, tabDiot, tabPolizas };
        for (Button tab : tabs) {
            if (tab == null) {
                continue;
            }
            tab.getStyleClass().remove("nav-tab-active");
        }
        if (tabActiva != null && !tabActiva.getStyleClass().contains("nav-tab-active")) {
            tabActiva.getStyleClass().add("nav-tab-active");
        }
    }

    public void logActividad(String mensaje) {
        if (listaActividad != null) {
            listaActividad.getItems().add(0, marcaTiempo() + "  " + mensaje);
            if (listaActividad.getItems().size() > 100) {
                listaActividad.getItems().remove(100);
            }
        }
    }

    public void agregarAlerta(String mensaje) {
        if (listaAlertas != null && !listaAlertas.getItems().contains(mensaje)) {
            listaAlertas.getItems().add(0, mensaje);
        }
    }

    private String marcaTiempo() {
        return java.time.LocalTime.now().withNano(0).toString();
    }

    /** Recupera el controlador hijo declarado con fx:controller en la sub-vista. */
    private <T> T subController(String fxId, Class<T> tipo) {
        for (Node node : centerArea.getChildren()) {
            if (fxId.equals(node.getId())) {
                Object controller = node.getProperties().get("controller");
                if (controller != null && tipo.isInstance(controller)) {
                    return tipo.cast(controller);
                }
            }
        }
        return null;
    }
}
