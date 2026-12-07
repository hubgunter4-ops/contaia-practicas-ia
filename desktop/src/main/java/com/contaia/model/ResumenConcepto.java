package com.contaia.model;

import java.math.BigDecimal;

/**
 * Resumen agregado de un grupo de CFDI (emitidos, recibidos, notas de
 * crédito o complementos de pago).
 */
public class ResumenConcepto {

    private final String grupo;
    private int cantidad;
    private BigDecimal subtotal = BigDecimal.ZERO;
    private BigDecimal iva = BigDecimal.ZERO;
    private BigDecimal total = BigDecimal.ZERO;

    public ResumenConcepto(String grupo) {
        this.grupo = grupo;
    }

    public String getGrupo() {
        return grupo;
    }

    public int getCantidad() {
        return cantidad;
    }

    public void setCantidad(int cantidad) {
        this.cantidad = cantidad;
    }

    public BigDecimal getSubtotal() {
        return subtotal;
    }

    public void setSubtotal(BigDecimal subtotal) {
        this.subtotal = subtotal;
    }

    public BigDecimal getIva() {
        return iva;
    }

    public void setIva(BigDecimal iva) {
        this.iva = iva;
    }

    public BigDecimal getTotal() {
        return total;
    }

    public void setTotal(BigDecimal total) {
        this.total = total;
    }

    public void acumular(BigDecimal subtotal, BigDecimal iva, BigDecimal total) {
        cantidad++;
        this.subtotal = this.subtotal.add(nvl(subtotal));
        this.iva = this.iva.add(nvl(iva));
        this.total = this.total.add(nvl(total));
    }

    private static BigDecimal nvl(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }
}
