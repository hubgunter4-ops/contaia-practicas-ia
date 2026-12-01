// ============================================================================
// TASAS MAXIMAS DE DEPRECIACION / AMORTIZACION — LISR arts. 34, 35 y 36
// Fuente OFICIAL verificada:
//   Ley del Impuesto sobre la Renta, texto vigente publicado por la
//   Camara de Diputados (https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf),
//   ultima reforma incorporada en ese texto: DOF 01-04-2024.
//   Art. 34 (por cientos maximos por tipo de bien), art. 35 (maquinaria y equipo
//   por actividad) y art. 36, fracciones II y III (topes de monto deducible).
// Fecha de verificacion: 2026-12-01
// Vigencia: ejercicio fiscal 2026. Los por cientos son MAXIMOS autorizados:
// el contribuyente puede aplicar un por ciento menor, nunca mayor (art. 34).
//
// ADVERTENCIA 2027 (verificada parcialmente): el decreto que reforma la LISR
// publicado en el DOF el 13-11-2026 entra en vigor el 01-01-2027. Segun el
// analisis publicado de ese decreto, el articulo 34 NO esta entre los articulos
// reformados, por lo que estas tasas seguirian vigentes en 2027; el art. 35
// tampoco aparece en la lista de articulos reformados difundida. No obstante,
// al cierre de esta verificacion la Camara de Diputados aun no publicaba el
// texto consolidado con la reforma 2027, asi que antes de usar estas tasas para
// el ejercicio 2027 debe re-verificarse el texto vigente en diputados.gob.mx.
//
// NOTAS / NO VERIFICADO:
// - Deduccion inmediata / acelerada RESICO (LISR arts. 206 a 215): NO incluida.
//   No se verifico su texto contra la fuente oficial en esta entrega; queda
//   pendiente (tasasAceleradasResico: null).
// - Deduccion inmediata del "Plan Mexico" (bienes nuevos 2027-2030, decreto DOF
//   13-11-2026, art. tercero transitorio): regimen distinto, con proyecto de
//   inversion aprobado y constancia; NO incluido (deduccionInmediataPlanMexico: null).
// - Las reglas de calculo (inicio de la deduccion, actualizacion por INPC,
//   prorrateo, venta/perdida del bien) estan en los arts. 31, 32, 37 y 38 LISR y
//   NO se transcriben aqui: este archivo cubre solo los por cientos y topes.
// ============================================================================

export const TASAS_DEPRECIACION_META = {
  fuente: "Ley del Impuesto sobre la Renta, arts. 34, 35 y 36",
  fuenteUrl: "https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf",
  ultimaReformaTextoConsultado: "DOF 01-04-2024",
  vigencia: "2026-01-01/2026-12-31",
  fechaVerificacion: "2026-12-01",
  advertencia2027: "Decreto DOF 13-11-2026 (vigor 01-01-2027) no reforma el art. 34 segun el analisis publicado; re-verificar el texto consolidado antes de usar para 2027.",
};

// Art. 34 LISR — por cientos maximos anuales por tipo de bien.
// `tasa` es decimal (0.05 = 5%). `fraccion` es la fraccion del art. 34.
export const TASAS_DEPRECIACION_ART34 = [
  { fraccion: "I-a", bien: "Construcciones: inmuebles declarados monumentos arqueologicos, artisticos, historicos o patrimoniales (con certificado de restauracion INAH/INBA)", tasa: 0.10 },
  { fraccion: "I-b", bien: "Construcciones: demas casos, incluyendo instalaciones, adiciones, reparaciones, mejoras, adaptaciones y construcciones en lote minero (art. 12 Ley Minera)", tasa: 0.05 },
  { fraccion: "II-a", bien: "Ferrocarriles: bombas de suministro de combustible a trenes", tasa: 0.03 },
  { fraccion: "II-b", bien: "Ferrocarriles: vias ferreas", tasa: 0.05 },
  { fraccion: "II-c", bien: "Ferrocarriles: carros de ferrocarril, locomotoras, armones y autoarmones", tasa: 0.06 },
  { fraccion: "II-d", bien: "Ferrocarriles: maquinaria niveladora de vias, desclavadoras, esmeriles para vias, gatos de motor para levantar la via, removedora, insertadora y taladradora de durmientes", tasa: 0.07 },
  { fraccion: "II-e", bien: "Ferrocarriles: equipo de comunicacion, senalizacion y telemando", tasa: 0.10 },
  { fraccion: "III", bien: "Mobiliario y equipo de oficina", tasa: 0.10 },
  { fraccion: "IV", bien: "Embarcaciones", tasa: 0.06 },
  { fraccion: "V-a", bien: "Aviones dedicados a la aerofumigacion agricola", tasa: 0.25 },
  { fraccion: "V-b", bien: "Aviones: los demas", tasa: 0.10 },
  { fraccion: "VI", bien: "Automoviles, autobuses, camiones de carga, tractocamiones, montacargas y remolques", tasa: 0.25 },
  { fraccion: "VII", bien: "Computadoras personales de escritorio y portatiles; servidores; impresoras, lectores opticos, graficadores, lectores de codigo de barras, digitalizadores, unidades de almacenamiento externo y concentradores de redes de computo", tasa: 0.30 },
  { fraccion: "VIII", bien: "Dados, troqueles, moldes, matrices y herramental", tasa: 0.35 },
  { fraccion: "IX", bien: "Semovientes y vegetales", tasa: 1.00 },
  { fraccion: "X-a", bien: "Comunicaciones telefonicas: torres de transmision y cables, excepto los de fibra optica", tasa: 0.05 },
  { fraccion: "X-b", bien: "Comunicaciones telefonicas: sistemas de radio, incluyendo equipo de transmision y manejo que utiliza el espectro radioelectrico (radiotransmision de microonda digital o analogica, torres de microondas y guias de onda)", tasa: 0.08 },
  { fraccion: "X-c", bien: "Comunicaciones telefonicas: equipo utilizado en la transmision, tales como circuitos de la planta interna que no forman parte de la conmutacion y cuyas funciones se enfocan hacia las troncales que llegan a la central telefonica (multiplexores, equipos concentradores y ruteadores)", tasa: 0.10 },
  { fraccion: "X-d", bien: "Comunicaciones telefonicas: equipo de la central telefonica destinado a la conmutacion de llamadas de tecnologia distinta a la electromecanica", tasa: 0.25 },
  { fraccion: "X-e", bien: "Comunicaciones telefonicas: los demas", tasa: 0.10 },
  { fraccion: "XI-a", bien: "Comunicaciones satelitales: segmento satelital en el espacio (cuerpo principal del satelite, transpondedores, antenas para transmision y recepcion de comunicaciones digitales y analogas, y equipo de monitoreo en el satelite)", tasa: 0.08 },
  { fraccion: "XI-b", bien: "Comunicaciones satelitales: equipo satelital en tierra (antenas para transmision y recepcion de comunicaciones digitales y analogas y equipo para el monitoreo del satelite)", tasa: 0.10 },
  { fraccion: "XII", bien: "Adaptaciones a instalaciones que impliquen adiciones o mejoras al activo fijo, para facilitar a personas con discapacidad (art. 186 LISR) el acceso y uso de las instalaciones del contribuyente", tasa: 1.00 },
  { fraccion: "XIII", bien: "Maquinaria y equipo para la generacion de energia proveniente de fuentes renovables o de sistemas de cogeneracion de electricidad eficiente (en operacion minimo 5 anos inmediatos siguientes al ejercicio de la deduccion, salvo art. 37 LISR)", tasa: 1.00 },
  { fraccion: "XIV", bien: "Bicicletas convencionales, bicicletas y motocicletas cuya propulsion sea a traves de baterias electricas recargables", tasa: 0.25 },
  { fraccion: "XV", bien: "Derecho de usufructo constituido sobre un bien inmueble", tasa: 0.05 },
];

// Art. 35 LISR — maquinaria y equipo distintos de los del art. 34, por actividad.
// Si el contribuyente se dedica a dos o mas actividades, aplica el por ciento de
// la actividad en la que hubiera obtenido mas ingresos en el ejercicio inmediato anterior.
export const TASAS_DEPRECIACION_ART35 = [
  { fraccion: "I", actividad: "Generacion, conduccion, transformacion y distribucion de electricidad; molienda de granos; produccion de azucar y sus derivados; fabricacion de aceites comestibles; transporte maritimo, fluvial y lacustre", tasa: 0.05 },
  { fraccion: "II", actividad: "Produccion de metal obtenido en primer proceso; fabricacion de productos de tabaco y derivados del carbon natural", tasa: 0.06 },
  { fraccion: "III", actividad: "Fabricacion de pulpa, papel y productos similares", tasa: 0.07 },
  { fraccion: "IV", actividad: "Fabricacion de vehiculos de motor y sus partes; construccion de ferrocarriles y navios; fabricacion de productos de metal, de maquinaria y de instrumentos profesionales y cientificos; elaboracion de productos alimenticios y de bebidas, excepto granos, azucar, aceites comestibles y derivados", tasa: 0.08 },
  { fraccion: "V", actividad: "Curtido de piel y fabricacion de articulos de piel; elaboracion de productos quimicos, petroquimicos y farmaciobiologicos; fabricacion de productos de caucho y de plastico; impresion y publicacion grafica", tasa: 0.09 },
  { fraccion: "VI", actividad: "Transporte electrico; infraestructura fija para el transporte, almacenamiento y procesamiento de hidrocarburos, en plataformas y embarcaciones de perforacion de pozos, y embarcaciones de procesamiento y almacenamiento de hidrocarburos", tasa: 0.10 },
  { fraccion: "VII", actividad: "Fabricacion, acabado, teñido y estampado de productos textiles, asi como de prendas para el vestido", tasa: 0.11 },
  { fraccion: "VIII", actividad: "Industria minera; construccion de aeronaves; transporte terrestre de carga y pasajeros (no aplicable a la maquinaria y equipo de la fraccion II de este articulo)", tasa: 0.12 },
  { fraccion: "IX", actividad: "Transporte aereo; transmision de los servicios de comunicacion proporcionados por telegrafos y por las estaciones de radio y television", tasa: 0.16 },
  { fraccion: "X", actividad: "Restaurantes", tasa: 0.20 },
  { fraccion: "XI", actividad: "Industria de la construccion; actividades de agricultura, ganaderia, silvicultura y pesca", tasa: 0.25 },
  { fraccion: "XII", actividad: "Destinados directamente a la investigacion de nuevos productos o desarrollo de tecnologia en el pais", tasa: 0.35 },
  { fraccion: "XIII", actividad: "Manufactura, ensamble y transformacion de componentes magneticos para discos duros y tarjetas electronicas para la industria de la computacion", tasa: 0.50 },
  { fraccion: "XIV", actividad: "Otras actividades no especificadas en este articulo", tasa: 0.10 },
];

// Art. 36 LISR — topes de monto deducible (monto original de la inversion).
export const TOPES_DEDUCIBLES_ART36 = [
  { fraccion: "II", concepto: "Automoviles (monto original de la inversion deducible maximo)", topeMxn: 175000, nota: "No aplicable a contribuyentes cuya actividad consista en otorgar el uso o goce temporal de automoviles destinados exclusivamente a dicha actividad." },
  { fraccion: "II", concepto: "Automoviles cuya propulsion sea a traves de baterias electricas recargables, asi como automoviles electricos que ademas cuenten con motor de combustion interna o con motor accionado por hidrogeno", topeMxn: 250000, nota: "Misma excepcion por actividad de arrendamiento que el renglon anterior." },
  { fraccion: "III", concepto: "Aviones sin concesion o permiso del Gobierno Federal para ser explotados comercialmente (monto original maximo de la inversion para calcular la deduccion)", topeMxn: 8600000, nota: "Las inversiones en casas habitacion, comedores no disponibles para todos los trabajadores, aviones y embarcaciones sin concesion/permiso solo son deducibles si reunen los requisitos del Reglamento de la LISR." },
];

// Pendientes de verificacion contra fuente oficial (NO usar cifras de memoria/prensa).
export const TASAS_DEPRECIACION_PENDIENTES = {
  tasasAceleradasResico: null, // LISR arts. 206-215: no verificado en esta entrega.
  deduccionInmediataPlanMexico: null, // Decreto DOF 13-11-2026, art. tercero transitorio: bienes nuevos 2027-2030 con proyecto aprobado; fuera del ejercicio 2026.
  reglasCalculoArts31_32_37_38: null, // Inicio, actualizacion por INPC, prorrateo y baja del bien: no transcritos aqui.
};

// Deduccion anual maxima estimada: montoOriginalInversion * tasa (antes de actualizacion por INPC, art. 31).
export function deduccionAnualMaxima(montoOriginalInversion, tasa) {
  return montoOriginalInversion * tasa;
}
