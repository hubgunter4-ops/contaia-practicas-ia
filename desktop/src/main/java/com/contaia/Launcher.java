package com.contaia;

/**
 * Punto de entrada del fat-jar. No extiende {@code Application} para evitar
 * el error "JavaFX runtime components are missing" al ejecutar el JAR o el
 * instalador generado con jpackage.
 */
public final class Launcher {

    private Launcher() {
    }

    public static void main(String[] args) {
        App.main(args);
    }
}
