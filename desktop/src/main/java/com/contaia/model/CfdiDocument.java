package com.contaia.model;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;

/**
 * Documento CFDI 4.0 normalizado (comprobante, emisor, receptor, impuestos
 * y complementos detectados como TimbreFiscalDigital y Pagos 2.0).
 */
public class CfdiDocument {

    public static final String ESTADO_VALIDO = "Válido";
    public static final String ESTADO_REVISAR = "Por revisar";

    public static final String GRUPO_EMITIDOS = "CFDI Emitidos";
    public static final String GRUPO_RECIBIDOS = "CFDI Recibidos";
    public static final String GRUPO_NOTAS_CREDITO = "Notas de crédito";
    public static final String GRUPO_PAGOS = "Complementos de pago";
    public static final String GRUPO_OTROS = "Otros";

    private String uuid;
    private String version;
    private String serie;
    private String folio;
    private String fecha;
    private String tipoDeComprobante;
    private String emisorRfc;
    private String emisorNombre;
    private String receptorRfc;
    private String receptorNombre;
    private String moneda;
    private String metodoPago;
    private BigDecimal subtotal = BigDecimal.ZERO;
    private BigDecimal iva = BigDecimal.ZERO;
    private BigDecimal retenciones = BigDecimal.ZERO;
    private BigDecimal total = BigDecimal.ZERO;
    private boolean complementoPago;
    private BigDecimal montoPagado = BigDecimal.ZERO;
    private String nombreArchivo;
    private String clasificacion;
    private String estado = ESTADO_VALIDO;

    public String getUuid() {
        return uuid;
    }

    public void setUuid(String uuid) {
        this.uuid = uuid;
    }

    public String getVersion() {
        return version;
    }

    public void setVersion(String version) {
        this.version = version;
    }

    public String getSerie() {
        return serie;
    }

    public void setSerie(String serie) {
        this.serie = serie;
    }

    public String getFolio() {
        return folio;
    }

    public void setFolio(String folio) {
        this.folio = folio;
    }

    public String getFecha() {
        return fecha;
    }

    public void setFecha(String fecha) {
        this.fecha = fecha;
    }

    public String getTipoDeComprobante() {
        return tipoDeComprobante;
    }

    public void setTipoDeComprobante(String tipoDeComprobante) {
        this.tipoDeComprobante = tipoDeComprobante;
    }

    public String getEmisorRfc() {
        return emisorRfc;
    }

    public void setEmisorRfc(String emisorRfc) {
        this.emisorRfc = emisorRfc;
    }

    public String getEmisorNombre() {
        return emisorNombre;
    }

    public void setEmisorNombre(String emisorNombre) {
        this.emisorNombre = emisorNombre;
    }

    public String getReceptorRfc() {
        return receptorRfc;
    }

    public void setReceptorRfc(String receptorRfc) {
        this.receptorRfc = receptorRfc;
    }

    public String getReceptorNombre() {
        return receptorNombre;
    }

    public void setReceptorNombre(String receptorNombre) {
        this.receptorNombre = receptorNombre;
    }

    public String getMoneda() {
        return moneda == null || moneda.isBlank() ? "MXN" : moneda;
    }

    public void setMoneda(String moneda) {
        this.moneda = moneda;
    }

    public String getMetodoPago() {
        return metodoPago;
    }

    public void setMetodoPago(String metodoPago) {
        this.metodoPago = metodoPago;
    }

    public BigDecimal getSubtotal() {
        return subtotal;
    }

    public void setSubtotal(BigDecimal subtotal) {
        this.subtotal = subtotal == null ? BigDecimal.ZERO : subtotal;
    }

    public BigDecimal getIva() {
        return iva;
    }

    public void setIva(BigDecimal iva) {
        this.iva = iva == null ? BigDecimal.ZERO : iva;
    }

    public BigDecimal getRetenciones() {
        return retenciones;
    }

    public void setRetenciones(BigDecimal retenciones) {
        this.retenciones = retenciones == null ? BigDecimal.ZERO : retenciones;
    }

    public BigDecimal getTotal() {
        return total;
    }

    public void setTotal(BigDecimal total) {
        this.total = total == null ? BigDecimal.ZERO : total;
    }

    public boolean isComplementoPago() {
        return complementoPago;
    }

    public void setComplementoPago(boolean complementoPago) {
        this.complementoPago = complementoPago;
    }

    public BigDecimal getMontoPagado() {
        return montoPagado;
    }

    public void setMontoPagado(BigDecimal montoPagado) {
        this.montoPagado = montoPagado == null ? BigDecimal.ZERO : montoPagado;
    }

    public String getNombreArchivo() {
        return nombreArchivo;
    }

    public void setNombreArchivo(String nombreArchivo) {
        this.nombreArchivo = nombreArchivo;
    }

    public String getClasificacion() {
        return clasificacion == null || clasificacion.isBlank() ? GRUPO_OTROS : clasificacion;
    }

    public void setClasificacion(String clasificacion) {
        this.clasificacion = clasificacion;
    }

    public String getEstado() {
        return estado;
    }

    public void setEstado(String estado) {
        this.estado = estado;
    }

    public String getSerieFolio() {
        if (serie == null || serie.isBlank()) {
            return folio == null ? "" : folio;
        }
        return folio == null ? serie : serie + "-" + folio;
    }

    /** Fecha de emisión parseada a LocalDate; vacío si no es interpretable. */
    public LocalDate getFechaEmision() {
        if (fecha == null || fecha.length() < 10) {
            return null;
        }
        try {
            return LocalDate.parse(fecha.substring(0, 10), DateTimeFormatter.ISO_LOCAL_DATE);
        } catch (Exception ex) {
            return null;
        }
    }
}
