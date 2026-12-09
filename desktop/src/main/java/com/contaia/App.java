package com.contaia;

import java.io.IOException;
import java.io.InputStream;
import java.util.logging.Level;
import java.util.logging.Logger;

import javafx.application.Application;
import javafx.fxml.FXMLLoader;
import javafx.scene.Parent;
import javafx.scene.Scene;
import javafx.stage.Stage;

/**
 * Aplicación JavaFX principal de ContaIA Desktop.
 */
public class App extends Application {

    private static final Logger LOG = Logger.getLogger(App.class.getName());

    public static final String APP_TITLE = "ContaIA Desktop \u2014 v2.1 \u2022 Local Edition";
    public static final double WIDTH = 1440;
    public static final double HEIGHT = 900;

    @Override
    public void start(Stage stage) throws IOException {
        Parent root = loadRoot();
        Scene scene = new Scene(root, WIDTH, HEIGHT);
        scene.getStylesheets().add(getClass().getResource("/com/contaia/css/styles.css").toExternalForm());
        stage.setTitle(APP_TITLE);
        stage.setMinWidth(1180);
        stage.setMinHeight(720);
        stage.setScene(scene);
        stage.show();
    }

    private Parent loadRoot() throws IOException {
        var url = getClass().getResource("/com/contaia/fxml/MainLayout.fxml");
        if (url == null) {
            throw new IOException("No se encontró MainLayout.fxml en el classpath");
        }
        try (InputStream ignored = url.openStream()) {
            return FXMLLoader.load(url);
        }
    }

    public static void main(String[] args) {
        Thread.setDefaultUncaughtExceptionHandler((thread, throwable) ->
                LOG.log(Level.SEVERE, "Excepción no controlada", throwable));
        launch(args);
    }
}
