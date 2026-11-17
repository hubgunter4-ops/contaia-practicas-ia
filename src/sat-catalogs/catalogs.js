// Generado por scripts/extract-sat-catalogs.mjs (Bloque 60).
// Catálogos pequeños: @cfdi/catalogos v4.0.17 (npm, MIT), auto-generado desde catCFDI.xsd y catCFDI.xlsx oficiales del SAT; publicado 2026-04-29; consultado 2026-11-17. c_TasaOCuota: libro oficial catCFDI.xls del SAT, versión 2 rev. 2, publicación 2020-12-29.
// No editar a mano: regenerar con el script.

export const SAT_CATALOGS_META = Object.freeze({
  smallSource: "@cfdi/catalogos v4.0.17 (npm, MIT) · auto-generado desde catCFDI.xsd y catCFDI.xlsx oficiales del SAT · publicado 2026-04-29",
  xlsSource: "catCFDI.xls oficial del SAT · c_ClaveProdServ v4 rev. 0, c_ClaveUnidad v2 rev. 0, c_TasaOCuota v2 rev. 2 · publicación 2020-12-29",
  retrieved: "2026-11-17",
  note: "El portal del SAT devolvió 403 desde este entorno; ver BLOCK60.md para la procedencia completa y las comprobaciones.",
});

export const SAT_CATALOGS = Object.freeze({
  "formaPago": {
    "sat": "c_FormaPago",
    "entries": [
      {
        "code": "01",
        "description": "Efectivo"
      },
      {
        "code": "02",
        "description": "Cheque nominativo"
      },
      {
        "code": "03",
        "description": "Transferencia electrónica de fondos"
      },
      {
        "code": "04",
        "description": "Tarjeta de crédito"
      },
      {
        "code": "05",
        "description": "Monedero electrónico"
      },
      {
        "code": "06",
        "description": "Dinero electrónico"
      },
      {
        "code": "08",
        "description": "Vales de despensa"
      },
      {
        "code": "12",
        "description": "Dación en pago"
      },
      {
        "code": "13",
        "description": "Pago por subrogación"
      },
      {
        "code": "14",
        "description": "Pago por consignación"
      },
      {
        "code": "15",
        "description": "Condonación"
      },
      {
        "code": "17",
        "description": "Compensación"
      },
      {
        "code": "23",
        "description": "Novación"
      },
      {
        "code": "24",
        "description": "Confusión"
      },
      {
        "code": "25",
        "description": "Remisión de deuda"
      },
      {
        "code": "26",
        "description": "Prescripción o caducidad"
      },
      {
        "code": "27",
        "description": "A satisfacción del acreedor"
      },
      {
        "code": "28",
        "description": "Tarjeta de débito"
      },
      {
        "code": "29",
        "description": "Tarjeta de servicios"
      },
      {
        "code": "30",
        "description": "Aplicación de anticipos"
      },
      {
        "code": "31",
        "description": "Intermediario pagos"
      },
      {
        "code": "99",
        "description": "Por definir"
      }
    ]
  },
  "metodoPago": {
    "sat": "c_MetodoPago",
    "entries": [
      {
        "code": "PUE",
        "description": "Pago en una sola exhibición"
      },
      {
        "code": "PPD",
        "description": "Pago en parcialidades o diferido"
      }
    ]
  },
  "tipoComprobante": {
    "sat": "c_TipoDeComprobante",
    "entries": [
      {
        "code": "I",
        "description": "Ingreso"
      },
      {
        "code": "E",
        "description": "Egreso"
      },
      {
        "code": "T",
        "description": "Traslado"
      },
      {
        "code": "N",
        "description": "Nómina"
      },
      {
        "code": "P",
        "description": "Pago"
      }
    ]
  },
  "impuesto": {
    "sat": "c_Impuesto",
    "entries": [
      {
        "code": "001",
        "description": "ISR"
      },
      {
        "code": "002",
        "description": "IVA"
      },
      {
        "code": "003",
        "description": "IEPS"
      }
    ]
  },
  "tipoFactor": {
    "sat": "c_TipoFactor",
    "entries": [
      {
        "code": "Tasa",
        "description": "Tasa"
      },
      {
        "code": "Cuota",
        "description": "Cuota"
      },
      {
        "code": "Exento",
        "description": "Exento"
      }
    ]
  },
  "moneda": {
    "sat": "c_Moneda",
    "entries": [
      {
        "code": "AED",
        "description": "Dirham de EAU"
      },
      {
        "code": "AFN",
        "description": "Afghani"
      },
      {
        "code": "ALL",
        "description": "Lek"
      },
      {
        "code": "AMD",
        "description": "Dram armenio"
      },
      {
        "code": "ANG",
        "description": "Florín antillano neerlandés"
      },
      {
        "code": "AOA",
        "description": "Kwanza"
      },
      {
        "code": "ARS",
        "description": "Peso Argentino"
      },
      {
        "code": "AUD",
        "description": "Dólar Australiano"
      },
      {
        "code": "AWG",
        "description": "Aruba Florin"
      },
      {
        "code": "AZN",
        "description": "Azerbaijanian Manat"
      },
      {
        "code": "BAM",
        "description": "Convertibles marca"
      },
      {
        "code": "BBD",
        "description": "Dólar de Barbados"
      },
      {
        "code": "BDT",
        "description": "Taka"
      },
      {
        "code": "BGN",
        "description": "Lev búlgaro"
      },
      {
        "code": "BHD",
        "description": "Dinar de Bahrein"
      },
      {
        "code": "BIF",
        "description": "Burundi Franc"
      },
      {
        "code": "BMD",
        "description": "Dólar de Bermudas"
      },
      {
        "code": "BND",
        "description": "Dólar de Brunei"
      },
      {
        "code": "BOB",
        "description": "Boliviano"
      },
      {
        "code": "BOV",
        "description": "Mvdol"
      },
      {
        "code": "BRL",
        "description": "Real brasileño"
      },
      {
        "code": "BSD",
        "description": "Dólar de las Bahamas"
      },
      {
        "code": "BTN",
        "description": "Ngultrum"
      },
      {
        "code": "BWP",
        "description": "Pula"
      },
      {
        "code": "BYR",
        "description": "Rublo bielorruso"
      },
      {
        "code": "BZD",
        "description": "Dólar de Belice"
      },
      {
        "code": "CAD",
        "description": "Dólar Canadiense"
      },
      {
        "code": "CDF",
        "description": "Franco congoleño"
      },
      {
        "code": "CHE",
        "description": "WIR Euro"
      },
      {
        "code": "CHF",
        "description": "Franco Suizo"
      },
      {
        "code": "CHW",
        "description": "Franc WIR"
      },
      {
        "code": "CLF",
        "description": "Unidad de Fomento"
      },
      {
        "code": "CLP",
        "description": "Peso chileno"
      },
      {
        "code": "CNH",
        "description": "Yuan extracontinental (China )"
      },
      {
        "code": "CNY",
        "description": "Yuan Renminbi"
      },
      {
        "code": "COP",
        "description": "Peso Colombiano"
      },
      {
        "code": "COU",
        "description": "Unidad de Valor real"
      },
      {
        "code": "CRC",
        "description": "Colón costarricense"
      },
      {
        "code": "CUC",
        "description": "Peso Convertible"
      },
      {
        "code": "CUP",
        "description": "Peso Cubano"
      },
      {
        "code": "CVE",
        "description": "Cabo Verde Escudo"
      },
      {
        "code": "CZK",
        "description": "Corona checa"
      },
      {
        "code": "DJF",
        "description": "Franco de Djibouti"
      },
      {
        "code": "DKK",
        "description": "Corona danesa"
      },
      {
        "code": "DOP",
        "description": "Peso Dominicano"
      },
      {
        "code": "DZD",
        "description": "Dinar argelino"
      },
      {
        "code": "EGP",
        "description": "Libra egipcia"
      },
      {
        "code": "ERN",
        "description": "Nakfa"
      },
      {
        "code": "ESD",
        "description": "Dólar de Ecuador"
      },
      {
        "code": "ETB",
        "description": "Birr etíope"
      },
      {
        "code": "EUR",
        "description": "Euro"
      },
      {
        "code": "FJD",
        "description": "Dólar de Fiji"
      },
      {
        "code": "FKP",
        "description": "Libra malvinense"
      },
      {
        "code": "GBP",
        "description": "Libra Esterlina"
      },
      {
        "code": "GEL",
        "description": "Lari"
      },
      {
        "code": "GHS",
        "description": "Cedi de Ghana"
      },
      {
        "code": "GIP",
        "description": "Libra de Gibraltar"
      },
      {
        "code": "GMD",
        "description": "Dalasi"
      },
      {
        "code": "GNF",
        "description": "Franco guineano"
      },
      {
        "code": "GTQ",
        "description": "Quetzal"
      },
      {
        "code": "GYD",
        "description": "Dólar guyanés"
      },
      {
        "code": "HKD",
        "description": "Dólar De Hong Kong"
      },
      {
        "code": "HNL",
        "description": "Lempira"
      },
      {
        "code": "HRK",
        "description": "Kuna"
      },
      {
        "code": "HTG",
        "description": "Gourde"
      },
      {
        "code": "HUF",
        "description": "Florín"
      },
      {
        "code": "IDR",
        "description": "Rupia"
      },
      {
        "code": "ILS",
        "description": "Nuevo Shekel Israelí"
      },
      {
        "code": "INR",
        "description": "Rupia india"
      },
      {
        "code": "IQD",
        "description": "Dinar iraquí"
      },
      {
        "code": "IRR",
        "description": "Rial iraní"
      },
      {
        "code": "ISK",
        "description": "Corona islandesa"
      },
      {
        "code": "JMD",
        "description": "Dólar Jamaiquino"
      },
      {
        "code": "JOD",
        "description": "Dinar jordano"
      },
      {
        "code": "JPY",
        "description": "Yen"
      },
      {
        "code": "KES",
        "description": "Chelín keniano"
      },
      {
        "code": "KGS",
        "description": "Som"
      },
      {
        "code": "KHR",
        "description": "Riel"
      },
      {
        "code": "KMF",
        "description": "Franco Comoro"
      },
      {
        "code": "KPW",
        "description": "Corea del Norte ganó"
      },
      {
        "code": "KRW",
        "description": "Won"
      },
      {
        "code": "KWD",
        "description": "Dinar kuwaití"
      },
      {
        "code": "KYD",
        "description": "Dólar de las Islas Caimán"
      },
      {
        "code": "KZT",
        "description": "Tenge"
      },
      {
        "code": "LAK",
        "description": "Kip"
      },
      {
        "code": "LBP",
        "description": "Libra libanesa"
      },
      {
        "code": "LKR",
        "description": "Rupia de Sri Lanka"
      },
      {
        "code": "LRD",
        "description": "Dólar liberiano"
      },
      {
        "code": "LSL",
        "description": "Loti"
      },
      {
        "code": "LYD",
        "description": "Dinar libio"
      },
      {
        "code": "MAD",
        "description": "Dirham marroquí"
      },
      {
        "code": "MDL",
        "description": "Leu moldavo"
      },
      {
        "code": "MGA",
        "description": "Ariary malgache"
      },
      {
        "code": "MKD",
        "description": "Denar"
      },
      {
        "code": "MMK",
        "description": "Kyat"
      },
      {
        "code": "MNT",
        "description": "Tugrik"
      },
      {
        "code": "MOP",
        "description": "Pataca"
      },
      {
        "code": "MRO",
        "description": "Ouguiya"
      },
      {
        "code": "MUR",
        "description": "Rupia de Mauricio"
      },
      {
        "code": "MVR",
        "description": "Rupia"
      },
      {
        "code": "MWK",
        "description": "Kwacha"
      },
      {
        "code": "MXN",
        "description": "Peso Mexicano"
      },
      {
        "code": "MXV",
        "description": "México Unidad de Inversión (UDI)"
      },
      {
        "code": "MYR",
        "description": "Ringgit malayo"
      },
      {
        "code": "MZN",
        "description": "Mozambique Metical"
      },
      {
        "code": "NAD",
        "description": "Dólar de Namibia"
      },
      {
        "code": "NGN",
        "description": "Naira"
      },
      {
        "code": "NIC",
        "description": "Córdoba (Nicaragua)"
      },
      {
        "code": "NIO",
        "description": "Córdoba Oro"
      },
      {
        "code": "NOK",
        "description": "Corona noruega"
      },
      {
        "code": "NPR",
        "description": "Rupia nepalí"
      },
      {
        "code": "NZD",
        "description": "Dólar de Nueva Zelanda"
      },
      {
        "code": "OMR",
        "description": "Rial omaní"
      },
      {
        "code": "PAB",
        "description": "Balboa"
      },
      {
        "code": "PEN",
        "description": "Nuevo Sol"
      },
      {
        "code": "PGK",
        "description": "Kina"
      },
      {
        "code": "PHP",
        "description": "Peso filipino"
      },
      {
        "code": "PKR",
        "description": "Rupia de Pakistán"
      },
      {
        "code": "PLN",
        "description": "Zloty"
      },
      {
        "code": "PYG",
        "description": "Guaraní"
      },
      {
        "code": "QAR",
        "description": "Qatar Rial"
      },
      {
        "code": "RON",
        "description": "Leu rumano"
      },
      {
        "code": "RSD",
        "description": "Dinar serbio"
      },
      {
        "code": "RUB",
        "description": "Rublo ruso"
      },
      {
        "code": "RWF",
        "description": "Franco ruandés"
      },
      {
        "code": "SAR",
        "description": "Riyal saudí"
      },
      {
        "code": "SBD",
        "description": "Dólar de las Islas Salomón"
      },
      {
        "code": "SCR",
        "description": "Rupia de Seychelles"
      },
      {
        "code": "SDG",
        "description": "Libra sudanesa"
      },
      {
        "code": "SEK",
        "description": "Corona sueca"
      },
      {
        "code": "SGD",
        "description": "Dólar De Singapur"
      },
      {
        "code": "SHP",
        "description": "Libra de Santa Helena"
      },
      {
        "code": "SLL",
        "description": "Leona"
      },
      {
        "code": "SOS",
        "description": "Chelín somalí"
      },
      {
        "code": "SRD",
        "description": "Dólar de Suriname"
      },
      {
        "code": "SSP",
        "description": "Libra sudanesa Sur"
      },
      {
        "code": "STD",
        "description": "Dobra"
      },
      {
        "code": "SVC",
        "description": "Colon El Salvador"
      },
      {
        "code": "SYP",
        "description": "Libra Siria"
      },
      {
        "code": "SZL",
        "description": "Lilangeni"
      },
      {
        "code": "THB",
        "description": "Baht"
      },
      {
        "code": "TJS",
        "description": "Somoni"
      },
      {
        "code": "TMT",
        "description": "Turkmenistán nuevo manat"
      },
      {
        "code": "TND",
        "description": "Dinar tunecino"
      },
      {
        "code": "TOP",
        "description": "Pa'anga"
      },
      {
        "code": "TRY",
        "description": "Lira turca"
      },
      {
        "code": "TTD",
        "description": "Dólar de Trinidad y Tobago"
      },
      {
        "code": "TWD",
        "description": "Nuevo dólar de Taiwán"
      },
      {
        "code": "TZS",
        "description": "Shilling tanzano"
      },
      {
        "code": "UAH",
        "description": "Hryvnia"
      },
      {
        "code": "UGX",
        "description": "Shilling de Uganda"
      },
      {
        "code": "USD",
        "description": "Dólar americano"
      },
      {
        "code": "USN",
        "description": "Dólar estadounidense (día siguiente)"
      },
      {
        "code": "UYI",
        "description": "Peso Uruguay en Unidades Indexadas (URUIURUI)"
      },
      {
        "code": "UYP",
        "description": "Uruguay (Peso)"
      },
      {
        "code": "UYU",
        "description": "Peso Uruguayo"
      },
      {
        "code": "UZS",
        "description": "Uzbekistán Sum"
      },
      {
        "code": "VEF",
        "description": "Bolívar"
      },
      {
        "code": "VES",
        "description": "Bolívar digital  (Venezuela)"
      },
      {
        "code": "VND",
        "description": "Dong"
      },
      {
        "code": "VUV",
        "description": "Vatu"
      },
      {
        "code": "WST",
        "description": "Tala"
      },
      {
        "code": "XAF",
        "description": "Franco CFA BEAC"
      },
      {
        "code": "XAG",
        "description": "Plata"
      },
      {
        "code": "XAU",
        "description": "Oro"
      },
      {
        "code": "XBA",
        "description": "Unidad de Mercados de Bonos Unidad Europea Composite (EURCO)"
      },
      {
        "code": "XBB",
        "description": "Unidad Monetaria de Bonos de Mercados Unidad Europea (UEM-6)"
      },
      {
        "code": "XBC",
        "description": "Mercados de Bonos Unidad Europea unidad de cuenta a 9 (UCE-9)"
      },
      {
        "code": "XBD",
        "description": "Mercados de Bonos Unidad Europea unidad de cuenta a 17 (UCE-17)"
      },
      {
        "code": "XCD",
        "description": "Dólar del Caribe Oriental"
      },
      {
        "code": "XDR",
        "description": "DEG (Derechos Especiales de Giro)"
      },
      {
        "code": "XOF",
        "description": "Franco CFA BCEAO"
      },
      {
        "code": "XPD",
        "description": "Paladio"
      },
      {
        "code": "XPF",
        "description": "Franco CFP"
      },
      {
        "code": "XPT",
        "description": "Platino"
      },
      {
        "code": "XSU",
        "description": "Sucre"
      },
      {
        "code": "XTS",
        "description": "Códigos reservados específicamente para propósitos de prueba"
      },
      {
        "code": "XUA",
        "description": "Unidad ADB de Cuenta"
      },
      {
        "code": "XXX",
        "description": "Los códigos asignados para las transacciones en que intervenga ninguna moneda"
      },
      {
        "code": "YER",
        "description": "Rial yemení"
      },
      {
        "code": "ZAR",
        "description": "Rand"
      },
      {
        "code": "ZMW",
        "description": "Kwacha zambiano"
      },
      {
        "code": "ZWL",
        "description": "Zimbabwe Dólar"
      }
    ]
  },
  "pais": {
    "sat": "c_Pais",
    "entries": [
      {
        "code": "AFG",
        "description": "Afganistán"
      },
      {
        "code": "ALA",
        "description": "Islas Åland"
      },
      {
        "code": "ALB",
        "description": "Albania"
      },
      {
        "code": "DEU",
        "description": "Alemania"
      },
      {
        "code": "AND",
        "description": "Andorra"
      },
      {
        "code": "AGO",
        "description": "Angola"
      },
      {
        "code": "AIA",
        "description": "Anguila"
      },
      {
        "code": "ATA",
        "description": "Antártida"
      },
      {
        "code": "ATG",
        "description": "Antigua y Barbuda"
      },
      {
        "code": "SAU",
        "description": "Arabia Saudita"
      },
      {
        "code": "DZA",
        "description": "Argelia"
      },
      {
        "code": "ARG",
        "description": "Argentina"
      },
      {
        "code": "ARM",
        "description": "Armenia"
      },
      {
        "code": "ABW",
        "description": "Aruba"
      },
      {
        "code": "AUS",
        "description": "Australia"
      },
      {
        "code": "AUT",
        "description": "Austria"
      },
      {
        "code": "AZE",
        "description": "Azerbaiyán"
      },
      {
        "code": "BHS",
        "description": "Bahamas (las)"
      },
      {
        "code": "BGD",
        "description": "Bangladés"
      },
      {
        "code": "BRB",
        "description": "Barbados"
      },
      {
        "code": "BHR",
        "description": "Baréin"
      },
      {
        "code": "BEL",
        "description": "Bélgica"
      },
      {
        "code": "BLZ",
        "description": "Belice"
      },
      {
        "code": "BEN",
        "description": "Benín"
      },
      {
        "code": "BMU",
        "description": "Bermudas"
      },
      {
        "code": "BLR",
        "description": "Bielorrusia"
      },
      {
        "code": "MMR",
        "description": "Myanmar"
      },
      {
        "code": "BOL",
        "description": "Bolivia, Estado Plurinacional de"
      },
      {
        "code": "BIH",
        "description": "Bosnia y Herzegovina"
      },
      {
        "code": "BWA",
        "description": "Botsuana"
      },
      {
        "code": "BRA",
        "description": "Brasil"
      },
      {
        "code": "BRN",
        "description": "Brunéi Darussalam"
      },
      {
        "code": "BGR",
        "description": "Bulgaria"
      },
      {
        "code": "BFA",
        "description": "Burkina Faso"
      },
      {
        "code": "BDI",
        "description": "Burundi"
      },
      {
        "code": "BTN",
        "description": "Bután"
      },
      {
        "code": "CPV",
        "description": "Cabo Verde"
      },
      {
        "code": "KHM",
        "description": "Camboya"
      },
      {
        "code": "CMR",
        "description": "Camerún"
      },
      {
        "code": "CAN",
        "description": "Canadá"
      },
      {
        "code": "QAT",
        "description": "Catar"
      },
      {
        "code": "BES",
        "description": "Bonaire, San Eustaquio y Saba"
      },
      {
        "code": "TCD",
        "description": "Chad"
      },
      {
        "code": "CHL",
        "description": "Chile"
      },
      {
        "code": "CHN",
        "description": "China"
      },
      {
        "code": "CYP",
        "description": "Chipre"
      },
      {
        "code": "COL",
        "description": "Colombia"
      },
      {
        "code": "COM",
        "description": "Comoras"
      },
      {
        "code": "PRK",
        "description": "Corea (la República Democrática Popular de)"
      },
      {
        "code": "KOR",
        "description": "Corea (la República de)"
      },
      {
        "code": "CIV",
        "description": "Côte d'Ivoire"
      },
      {
        "code": "CRI",
        "description": "Costa Rica"
      },
      {
        "code": "HRV",
        "description": "Croacia"
      },
      {
        "code": "CUB",
        "description": "Cuba"
      },
      {
        "code": "CUW",
        "description": "Curaçao"
      },
      {
        "code": "DNK",
        "description": "Dinamarca"
      },
      {
        "code": "DMA",
        "description": "Dominica"
      },
      {
        "code": "ECU",
        "description": "Ecuador"
      },
      {
        "code": "EGY",
        "description": "Egipto"
      },
      {
        "code": "SLV",
        "description": "El Salvador"
      },
      {
        "code": "ARE",
        "description": "Emiratos Árabes Unidos (Los)"
      },
      {
        "code": "ERI",
        "description": "Eritrea"
      },
      {
        "code": "SVK",
        "description": "Eslovaquia"
      },
      {
        "code": "SVN",
        "description": "Eslovenia"
      },
      {
        "code": "ESP",
        "description": "España"
      },
      {
        "code": "USA",
        "description": "Estados Unidos (los)"
      },
      {
        "code": "EST",
        "description": "Estonia"
      },
      {
        "code": "ETH",
        "description": "Etiopía"
      },
      {
        "code": "PHL",
        "description": "Filipinas (las)"
      },
      {
        "code": "FIN",
        "description": "Finlandia"
      },
      {
        "code": "FJI",
        "description": "Fiyi"
      },
      {
        "code": "FRA",
        "description": "Francia"
      },
      {
        "code": "GAB",
        "description": "Gabón"
      },
      {
        "code": "GMB",
        "description": "Gambia (La)"
      },
      {
        "code": "GEO",
        "description": "Georgia"
      },
      {
        "code": "GHA",
        "description": "Ghana"
      },
      {
        "code": "GIB",
        "description": "Gibraltar"
      },
      {
        "code": "GRD",
        "description": "Granada"
      },
      {
        "code": "GRC",
        "description": "Grecia"
      },
      {
        "code": "GRL",
        "description": "Groenlandia"
      },
      {
        "code": "GLP",
        "description": "Guadalupe"
      },
      {
        "code": "GUM",
        "description": "Guam"
      },
      {
        "code": "GTM",
        "description": "Guatemala"
      },
      {
        "code": "GUF",
        "description": "Guayana Francesa"
      },
      {
        "code": "GGY",
        "description": "Guernsey"
      },
      {
        "code": "GIN",
        "description": "Guinea"
      },
      {
        "code": "GNB",
        "description": "Guinea-Bisáu"
      },
      {
        "code": "GNQ",
        "description": "Guinea Ecuatorial"
      },
      {
        "code": "GUY",
        "description": "Guyana"
      },
      {
        "code": "HTI",
        "description": "Haití"
      },
      {
        "code": "HND",
        "description": "Honduras"
      },
      {
        "code": "HKG",
        "description": "Hong Kong"
      },
      {
        "code": "HUN",
        "description": "Hungría"
      },
      {
        "code": "IND",
        "description": "India"
      },
      {
        "code": "IDN",
        "description": "Indonesia"
      },
      {
        "code": "IRQ",
        "description": "Irak"
      },
      {
        "code": "IRN",
        "description": "Irán (la República Islámica de)"
      },
      {
        "code": "IRL",
        "description": "Irlanda"
      },
      {
        "code": "BVT",
        "description": "Isla Bouvet"
      },
      {
        "code": "IMN",
        "description": "Isla de Man"
      },
      {
        "code": "CXR",
        "description": "Isla de Navidad"
      },
      {
        "code": "NFK",
        "description": "Isla Norfolk"
      },
      {
        "code": "ISL",
        "description": "Islandia"
      },
      {
        "code": "CYM",
        "description": "Islas Caimán (las)"
      },
      {
        "code": "CCK",
        "description": "Islas Cocos (Keeling)"
      },
      {
        "code": "COK",
        "description": "Islas Cook (las)"
      },
      {
        "code": "FRO",
        "description": "Islas Feroe (las)"
      },
      {
        "code": "SGS",
        "description": "Georgia del sur y las islas sandwich del sur"
      },
      {
        "code": "HMD",
        "description": "Isla Heard e Islas McDonald"
      },
      {
        "code": "FLK",
        "description": "Islas Malvinas [Falkland] (las)"
      },
      {
        "code": "MNP",
        "description": "Islas Marianas del Norte (las)"
      },
      {
        "code": "MHL",
        "description": "Islas Marshall (las)"
      },
      {
        "code": "PCN",
        "description": "Pitcairn"
      },
      {
        "code": "SLB",
        "description": "Islas Salomón (las)"
      },
      {
        "code": "TCA",
        "description": "Islas Turcas y Caicos (las)"
      },
      {
        "code": "UMI",
        "description": "Islas de Ultramar Menores de Estados Unidos (las)"
      },
      {
        "code": "VGB",
        "description": "Islas Vírgenes (Británicas)"
      },
      {
        "code": "VIR",
        "description": "Islas Vírgenes (EE.UU.)"
      },
      {
        "code": "ISR",
        "description": "Israel"
      },
      {
        "code": "ITA",
        "description": "Italia"
      },
      {
        "code": "JAM",
        "description": "Jamaica"
      },
      {
        "code": "JPN",
        "description": "Japón"
      },
      {
        "code": "JEY",
        "description": "Jersey"
      },
      {
        "code": "JOR",
        "description": "Jordania"
      },
      {
        "code": "KAZ",
        "description": "Kazajistán"
      },
      {
        "code": "KEN",
        "description": "Kenia"
      },
      {
        "code": "KGZ",
        "description": "Kirguistán"
      },
      {
        "code": "KIR",
        "description": "Kiribati"
      },
      {
        "code": "KWT",
        "description": "Kuwait"
      },
      {
        "code": "LAO",
        "description": "Lao, (la) República Democrática Popular"
      },
      {
        "code": "LSO",
        "description": "Lesoto"
      },
      {
        "code": "LVA",
        "description": "Letonia"
      },
      {
        "code": "LBN",
        "description": "Líbano"
      },
      {
        "code": "LBR",
        "description": "Liberia"
      },
      {
        "code": "LBY",
        "description": "Libia"
      },
      {
        "code": "LIE",
        "description": "Liechtenstein"
      },
      {
        "code": "LTU",
        "description": "Lituania"
      },
      {
        "code": "LUX",
        "description": "Luxemburgo"
      },
      {
        "code": "MAC",
        "description": "Macao"
      },
      {
        "code": "MDG",
        "description": "Madagascar"
      },
      {
        "code": "MYS",
        "description": "Malasia"
      },
      {
        "code": "MWI",
        "description": "Malaui"
      },
      {
        "code": "MDV",
        "description": "Maldivas"
      },
      {
        "code": "MLI",
        "description": "Malí"
      },
      {
        "code": "MLT",
        "description": "Malta"
      },
      {
        "code": "MAR",
        "description": "Marruecos"
      },
      {
        "code": "MTQ",
        "description": "Martinica"
      },
      {
        "code": "MUS",
        "description": "Mauricio"
      },
      {
        "code": "MRT",
        "description": "Mauritania"
      },
      {
        "code": "MYT",
        "description": "Mayotte"
      },
      {
        "code": "MEX",
        "description": "México"
      },
      {
        "code": "FSM",
        "description": "Micronesia (los Estados Federados de)"
      },
      {
        "code": "MDA",
        "description": "Moldavia (la República de)"
      },
      {
        "code": "MCO",
        "description": "Mónaco"
      },
      {
        "code": "MNG",
        "description": "Mongolia"
      },
      {
        "code": "MNE",
        "description": "Montenegro"
      },
      {
        "code": "MSR",
        "description": "Montserrat"
      },
      {
        "code": "MOZ",
        "description": "Mozambique"
      },
      {
        "code": "NAM",
        "description": "Namibia"
      },
      {
        "code": "NRU",
        "description": "Nauru"
      },
      {
        "code": "NPL",
        "description": "Nepal"
      },
      {
        "code": "NIC",
        "description": "Nicaragua"
      },
      {
        "code": "NER",
        "description": "Níger (el)"
      },
      {
        "code": "NGA",
        "description": "Nigeria"
      },
      {
        "code": "NIU",
        "description": "Niue"
      },
      {
        "code": "NOR",
        "description": "Noruega"
      },
      {
        "code": "NCL",
        "description": "Nueva Caledonia"
      },
      {
        "code": "NZL",
        "description": "Nueva Zelanda"
      },
      {
        "code": "OMN",
        "description": "Omán"
      },
      {
        "code": "NLD",
        "description": "Países Bajos (los)"
      },
      {
        "code": "PAK",
        "description": "Pakistán"
      },
      {
        "code": "PLW",
        "description": "Palaos"
      },
      {
        "code": "PSE",
        "description": "Palestina, Estado de"
      },
      {
        "code": "PAN",
        "description": "Panamá"
      },
      {
        "code": "PNG",
        "description": "Papúa Nueva Guinea"
      },
      {
        "code": "PRY",
        "description": "Paraguay"
      },
      {
        "code": "PER",
        "description": "Perú"
      },
      {
        "code": "PYF",
        "description": "Polinesia Francesa"
      },
      {
        "code": "POL",
        "description": "Polonia"
      },
      {
        "code": "PRT",
        "description": "Portugal"
      },
      {
        "code": "PRI",
        "description": "Puerto Rico"
      },
      {
        "code": "GBR",
        "description": "Reino Unido (el)"
      },
      {
        "code": "CAF",
        "description": "República Centroafricana (la)"
      },
      {
        "code": "CZE",
        "description": "República Checa (la)"
      },
      {
        "code": "MKD",
        "description": "Macedonia (la antigua República Yugoslava de)"
      },
      {
        "code": "COG",
        "description": "Congo"
      },
      {
        "code": "COD",
        "description": "Congo (la República Democrática del)"
      },
      {
        "code": "DOM",
        "description": "República Dominicana (la)"
      },
      {
        "code": "REU",
        "description": "Reunión"
      },
      {
        "code": "RWA",
        "description": "Ruanda"
      },
      {
        "code": "ROU",
        "description": "Rumania"
      },
      {
        "code": "RUS",
        "description": "Rusia, (la) Federación de"
      },
      {
        "code": "ESH",
        "description": "Sahara Occidental"
      },
      {
        "code": "WSM",
        "description": "Samoa"
      },
      {
        "code": "ASM",
        "description": "Samoa Americana"
      },
      {
        "code": "BLM",
        "description": "San Bartolomé"
      },
      {
        "code": "KNA",
        "description": "San Cristóbal y Nieves"
      },
      {
        "code": "SMR",
        "description": "San Marino"
      },
      {
        "code": "MAF",
        "description": "San Martín (parte francesa)"
      },
      {
        "code": "SPM",
        "description": "San Pedro y Miquelón"
      },
      {
        "code": "VCT",
        "description": "San Vicente y las Granadinas"
      },
      {
        "code": "SHN",
        "description": "Santa Helena, Ascensión y Tristán de Acuña"
      },
      {
        "code": "LCA",
        "description": "Santa Lucía"
      },
      {
        "code": "STP",
        "description": "Santo Tomé y Príncipe"
      },
      {
        "code": "SEN",
        "description": "Senegal"
      },
      {
        "code": "SRB",
        "description": "Serbia"
      },
      {
        "code": "SYC",
        "description": "Seychelles"
      },
      {
        "code": "SLE",
        "description": "Sierra leona"
      },
      {
        "code": "SGP",
        "description": "Singapur"
      },
      {
        "code": "SXM",
        "description": "Sint Maarten (parte holandesa)"
      },
      {
        "code": "SYR",
        "description": "Siria, (la) República Árabe"
      },
      {
        "code": "SOM",
        "description": "Somalia"
      },
      {
        "code": "LKA",
        "description": "Sri Lanka"
      },
      {
        "code": "SWZ",
        "description": "Suazilandia"
      },
      {
        "code": "ZAF",
        "description": "Sudáfrica"
      },
      {
        "code": "SDN",
        "description": "Sudán (el)"
      },
      {
        "code": "SSD",
        "description": "Sudán del Sur"
      },
      {
        "code": "SWE",
        "description": "Suecia"
      },
      {
        "code": "CHE",
        "description": "Suiza"
      },
      {
        "code": "SUR",
        "description": "Surinam"
      },
      {
        "code": "SJM",
        "description": "Svalbard y Jan Mayen"
      },
      {
        "code": "THA",
        "description": "Tailandia"
      },
      {
        "code": "TWN",
        "description": "Taiwán (Provincia de China)"
      },
      {
        "code": "TZA",
        "description": "Tanzania, República Unida de"
      },
      {
        "code": "TJK",
        "description": "Tayikistán"
      },
      {
        "code": "IOT",
        "description": "Territorio Británico del Océano Índico (el)"
      },
      {
        "code": "ATF",
        "description": "Territorios Australes Franceses (los)"
      },
      {
        "code": "TLS",
        "description": "Timor-Leste"
      },
      {
        "code": "TGO",
        "description": "Togo"
      },
      {
        "code": "TKL",
        "description": "Tokelau"
      },
      {
        "code": "TON",
        "description": "Tonga"
      },
      {
        "code": "TTO",
        "description": "Trinidad y Tobago"
      },
      {
        "code": "TUN",
        "description": "Túnez"
      },
      {
        "code": "TKM",
        "description": "Turkmenistán"
      },
      {
        "code": "TUR",
        "description": "Turquía"
      },
      {
        "code": "TUV",
        "description": "Tuvalu"
      },
      {
        "code": "UKR",
        "description": "Ucrania"
      },
      {
        "code": "UGA",
        "description": "Uganda"
      },
      {
        "code": "URY",
        "description": "Uruguay"
      },
      {
        "code": "UZB",
        "description": "Uzbekistán"
      },
      {
        "code": "VUT",
        "description": "Vanuatu"
      },
      {
        "code": "VAT",
        "description": "Santa Sede[Estado de la Ciudad del Vaticano] (la)"
      },
      {
        "code": "VEN",
        "description": "Venezuela, República Bolivariana de"
      },
      {
        "code": "VNM",
        "description": "Viet Nam"
      },
      {
        "code": "WLF",
        "description": "Wallis y Futuna"
      },
      {
        "code": "YEM",
        "description": "Yemen"
      },
      {
        "code": "DJI",
        "description": "Yibuti"
      },
      {
        "code": "ZMB",
        "description": "Zambia"
      },
      {
        "code": "ZWE",
        "description": "Zimbabue"
      },
      {
        "code": "ZZZ",
        "description": "Países no declarados"
      }
    ]
  },
  "regimenFiscal": {
    "sat": "c_RegimenFiscal",
    "entries": [
      {
        "code": "601",
        "description": "General de Ley Personas Morales",
        "personType": {
          "fisica": "No",
          "moral": "Sí"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "603",
        "description": "Personas Morales con Fines no Lucrativos",
        "personType": {
          "fisica": "No",
          "moral": "Sí"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "605",
        "description": "Sueldos y Salarios e Ingresos Asimilados a Salarios",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "606",
        "description": "Arrendamiento",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "607",
        "description": "Régimen de Enajenación o Adquisición de Bienes",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "608",
        "description": "Demás ingresos",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "609",
        "description": "Consolidación",
        "deprecated": true,
        "deprecatedReason": "Removido del catalogo XLSX del SAT",
        "personType": {
          "fisica": "",
          "moral": ""
        }
      },
      {
        "code": "610",
        "description": "Residentes en el Extranjero sin Establecimiento Permanente en México",
        "personType": {
          "fisica": "Sí",
          "moral": "Sí"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "611",
        "description": "Ingresos por Dividendos (socios y accionistas)",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "612",
        "description": "Personas Físicas con Actividades Empresariales y Profesionales",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "614",
        "description": "Ingresos por intereses",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "615",
        "description": "Régimen de los ingresos por obtención de premios",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "616",
        "description": "Sin obligaciones fiscales",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "620",
        "description": "Sociedades Cooperativas de Producción que optan por diferir sus ingresos",
        "personType": {
          "fisica": "No",
          "moral": "Sí"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "621",
        "description": "Incorporación Fiscal",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "622",
        "description": "Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras",
        "personType": {
          "fisica": "No",
          "moral": "Sí"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "623",
        "description": "Opcional para Grupos de Sociedades",
        "personType": {
          "fisica": "No",
          "moral": "Sí"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "624",
        "description": "Coordinados",
        "personType": {
          "fisica": "No",
          "moral": "Sí"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "625",
        "description": "Régimen de las Actividades Empresariales con ingresos a través de Plataformas Tecnológicas",
        "personType": {
          "fisica": "Sí",
          "moral": "No"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "626",
        "description": "Régimen Simplificado de Confianza",
        "personType": {
          "fisica": "Sí",
          "moral": "Sí"
        },
        "startDate": "01/01/2022"
      },
      {
        "code": "628",
        "description": "Hidrocarburos",
        "deprecated": true,
        "deprecatedReason": "Removido del catalogo XLSX del SAT",
        "personType": {
          "fisica": "",
          "moral": ""
        }
      },
      {
        "code": "629",
        "description": "De los Regímenes Fiscales Preferentes y de las Empresas Multinacionales",
        "deprecated": true,
        "deprecatedReason": "Removido del catalogo XLSX del SAT",
        "personType": {
          "fisica": "",
          "moral": ""
        }
      },
      {
        "code": "630",
        "description": "Enajenación de acciones en bolsa de valores",
        "deprecated": true,
        "deprecatedReason": "Removido del catalogo XLSX del SAT",
        "personType": {
          "fisica": "",
          "moral": ""
        }
      }
    ]
  },
  "usoCfdi": {
    "sat": "c_UsoCFDI",
    "entries": [
      {
        "code": "G01",
        "description": "Adquisición de mercancías."
      },
      {
        "code": "G02",
        "description": "Devoluciones, descuentos o bonificaciones."
      },
      {
        "code": "G03",
        "description": "Gastos en general."
      },
      {
        "code": "I01",
        "description": "Construcciones."
      },
      {
        "code": "I02",
        "description": "Mobiliario y equipo de oficina por inversiones."
      },
      {
        "code": "I03",
        "description": "Equipo de transporte."
      },
      {
        "code": "I04",
        "description": "Equipo de computo y accesorios."
      },
      {
        "code": "I05",
        "description": "Dados, troqueles, moldes, matrices y herramental."
      },
      {
        "code": "I06",
        "description": "Comunicaciones telefónicas."
      },
      {
        "code": "I07",
        "description": "Comunicaciones satelitales."
      },
      {
        "code": "I08",
        "description": "Otra maquinaria y equipo."
      },
      {
        "code": "D01",
        "description": "Honorarios médicos, dentales y gastos hospitalarios."
      },
      {
        "code": "D02",
        "description": "Gastos médicos por incapacidad o discapacidad."
      },
      {
        "code": "D03",
        "description": "Gastos funerales."
      },
      {
        "code": "D04",
        "description": "Donativos."
      },
      {
        "code": "D05",
        "description": "Intereses reales efectivamente pagados por créditos hipotecarios (casa habitación)."
      },
      {
        "code": "D06",
        "description": "Aportaciones voluntarias al SAR."
      },
      {
        "code": "D07",
        "description": "Primas por seguros de gastos médicos."
      },
      {
        "code": "D08",
        "description": "Gastos de transportación escolar obligatoria."
      },
      {
        "code": "D09",
        "description": "Depósitos en cuentas para el ahorro, primas que tengan como base planes de pensiones."
      },
      {
        "code": "D10",
        "description": "Pagos por servicios educativos (colegiaturas)."
      },
      {
        "code": "P01",
        "description": "Por definir",
        "deprecated": true,
        "deprecatedReason": "Removido del catalogo XLSX del SAT"
      },
      {
        "code": "S01",
        "description": "Sin efectos fiscales."
      },
      {
        "code": "CP01",
        "description": "Pagos"
      },
      {
        "code": "CN01",
        "description": "Nómina"
      }
    ]
  },
  "tipoRelacion": {
    "sat": "c_TipoRelacion",
    "entries": [
      {
        "code": "01",
        "description": "Nota de crédito de los documentos relacionados"
      },
      {
        "code": "02",
        "description": "Nota de débito de los documentos relacionados"
      },
      {
        "code": "03",
        "description": "Devolución de mercancía sobre facturas o traslados previos"
      },
      {
        "code": "04",
        "description": "Sustitución de los CFDI previos"
      },
      {
        "code": "05",
        "description": "Traslados de mercancías facturados previamente"
      },
      {
        "code": "06",
        "description": "Factura generada por los traslados previos"
      },
      {
        "code": "07",
        "description": "CFDI por aplicación de anticipo"
      },
      {
        "code": "08",
        "description": "Factura generada por pagos en parcialidades",
        "deprecated": true,
        "deprecatedReason": "Removido del catalogo XLSX del SAT"
      },
      {
        "code": "09",
        "description": "Factura generada por pagos diferidos",
        "deprecated": true,
        "deprecatedReason": "Removido del catalogo XLSX del SAT"
      }
    ]
  },
  "objetoImp": {
    "sat": "c_ObjetoImp",
    "entries": [
      {
        "code": "01",
        "description": "No objeto de impuesto."
      },
      {
        "code": "02",
        "description": "Sí objeto de impuesto."
      },
      {
        "code": "03",
        "description": "Sí objeto del impuesto y no obligado al desglose."
      },
      {
        "code": "04",
        "description": "Sí objeto del impuesto y no causa impuesto."
      },
      {
        "code": "05",
        "description": "Sí objeto del impuesto, IVA crédito PODEBI."
      },
      {
        "code": "06",
        "description": "Sí objeto del IVA, No traslado IVA."
      },
      {
        "code": "07",
        "description": "No traslado del IVA, Sí desglose IEPS."
      },
      {
        "code": "08",
        "description": "No traslado del IVA, No desglose IEPS."
      }
    ]
  },
  "exportacion": {
    "sat": "c_Exportacion",
    "entries": [
      {
        "code": "01",
        "description": "No aplica"
      },
      {
        "code": "02",
        "description": "Definitiva con clave A1"
      },
      {
        "code": "03",
        "description": "Temporal"
      },
      {
        "code": "04",
        "description": "Definitiva con clave distinta a A1 o cuando no existe enajenación en términos del CFF"
      }
    ]
  }
});

export const TASA_O_CUOTA = Object.freeze([
  {
    "kind": "Fijo",
    "min": null,
    "max": 0,
    "impuesto": "002",
    "factor": "Tasa",
    "traslado": true,
    "retencion": false
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.16,
    "impuesto": "002",
    "factor": "Tasa",
    "traslado": true,
    "retencion": false
  },
  {
    "kind": "Rango",
    "min": 0,
    "max": 0.16,
    "impuesto": "002",
    "factor": "Tasa",
    "traslado": false,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.08,
    "impuesto": "002",
    "factor": "Tasa",
    "traslado": true,
    "retencion": false
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.265,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.3,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.53,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.5,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 1.6,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.304,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.25,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.09,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.08,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.07,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.06,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0.03,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": false
  },
  {
    "kind": "Fijo",
    "min": null,
    "max": 0,
    "impuesto": "003",
    "factor": "Tasa",
    "traslado": true,
    "retencion": false
  },
  {
    "kind": "Rango",
    "min": 0,
    "max": 55.0852,
    "impuesto": "003",
    "factor": "Cuota",
    "traslado": true,
    "retencion": true
  },
  {
    "kind": "Rango",
    "min": 0,
    "max": 0.35,
    "impuesto": "001",
    "factor": "Tasa",
    "traslado": false,
    "retencion": true
  }
]);
