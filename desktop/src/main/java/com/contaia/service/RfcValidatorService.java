package com.contaia.service;

import java.time.LocalDate;
import java.util.regex.Pattern;

/**
 * Validación sintáctica del RFC mexicano para personas físicas y morales.
 *
 * Persona moral: 3 letras + YYMMDD + homoclave (12 caracteres).
 * Persona física: 4 letras + YYMMDD + homoclave (13 caracteres).
 */
public class RfcValidatorService {

    public record Validacion(boolean valido, String mensaje) {
        public static Validacion ok() {
            return new Validacion(true, "RFC válido");
        }

        public static Validacion error(String mensaje) {
            return new Validacion(false, mensaje);
        }
    }

    private static final Pattern FORMATO = Pattern.compile("^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$");

    public Validacion validar(String rfc) {
        if (rfc == null || rfc.isBlank()) {
            return Validacion.error("RFC vacío");
        }
        String valor = rfc.trim().toUpperCase();
        if (!FORMATO.matcher(valor).matches()) {
            return Validacion.error("Formato de RFC inválido (" + valor + ")");
        }
        int letras = valor.length() == 13 ? 4 : 3;
        String fecha = valor.substring(letras, letras + 6);
        int mes = Integer.parseInt(fecha.substring(2, 4));
        int dia = Integer.parseInt(fecha.substring(4, 6));
        if (mes < 1 || mes > 12) {
            return Validacion.error("Mes de la fecha de constitución fuera de rango (01-12)");
        }
        if (dia < 1 || dia > 31) {
            return Validacion.error("Día de la fecha de constitución fuera de rango (01-31)");
        }
        return Validacion.ok();
    }

    public boolean esValido(String rfc) {
        return validar(rfc).valido();
    }

    /**
     * Sanidad básica: la fecha embebida no debe ser futura (tolerancia de un
     * año) y no debe ser anterior a 1940.
     */
    public Validacion validarFechaConstitucion(String rfc) {
        Validacion base = validar(rfc);
        if (!base.valido()) {
            return base;
        }
        String valor = rfc.trim().toUpperCase();
        int letras = valor.length() == 13 ? 4 : 3;
        String fecha = valor.substring(letras, letras + 6);
        int anio = Integer.parseInt(fecha.substring(0, 2));
        int mes = Integer.parseInt(fecha.substring(2, 4));
        int dia = Integer.parseInt(fecha.substring(4, 6));
        int anioCompleto = anio <= LocalDate.now().getYear() % 100 ? 2000 + anio : 1900 + anio;
        try {
            LocalDate fechaConstitucion = LocalDate.of(anioCompleto, mes, dia);
            if (fechaConstitucion.isAfter(LocalDate.now().plusYears(1))) {
                return Validacion.error("Fecha de constitución en el futuro");
            }
            if (fechaConstitucion.isBefore(LocalDate.of(1940, 1, 1))) {
                return Validacion.error("Fecha de constitución anterior a 1940");
            }
        } catch (Exception ex) {
            return Validacion.error("Fecha de constitución inválida");
        }
        return Validacion.ok();
    }
}
