package com.contaia.controller;

/**
 * Callback común para que los módulos reporten actividad y alertas a la
 * columna derecha del panel principal.
 */
public interface ActividadListener {

    void onActividad(String mensaje);

    void onAlerta(String mensaje);
}
