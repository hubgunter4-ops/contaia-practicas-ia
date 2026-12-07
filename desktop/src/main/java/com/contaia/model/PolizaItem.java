package com.contaia.model;

import java.math.BigDecimal;

/**
 * Línea de póliza contable sugerida (cuenta, cargo, abono y concepto).
 */
public class PolizaItem {

    private String folio;
    private String cuenta;
    private String concepto;
    private BigDecimal cargo = BigDecimal.ZERO;
    private BigDecimal abono = BigDecimal.ZERO;

    public PolizaItem() {
    }

    public PolizaItem(String folio, String cuenta, String concepto, BigDecimal cargo, BigDecimal abono) {
        this.folio = folio;
        this.cuenta = cuenta;
        this.concepto = concepto;
        this.cargo = cargo == null ? BigDecimal.ZERO : cargo;
        this.abono = abono == null ? BigDecimal.ZERO : abono;
    }

    public String getFolio() {
        return folio;
    }

    public void setFolio(String folio) {
        this.folio = folio;
    }

    public String getCuenta() {
        return cuenta;
    }

    public void setCuenta(String cuenta) {
        this.cuenta = cuenta;
    }

    public String getConcepto() {
        return concepto;
    }

    public void setConcepto(String concepto) {
        this.concepto = concepto;
    }

    public BigDecimal getCargo() {
        return cargo;
    }

    public void setCargo(BigDecimal cargo) {
        this.cargo = cargo == null ? BigDecimal.ZERO : cargo;
    }

    public BigDecimal getAbono() {
        return abono;
    }

    public void setAbono(BigDecimal abono) {
        this.abono = abono == null ? BigDecimal.ZERO : abono;
    }
}
