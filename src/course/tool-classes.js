// Clases para las herramientas (Bloque 58): una clase por herramienta.
//
// Cada clase enseña UNA herramienta con sus funciones reales: el
// objetivo y los pasos salen del catálogo de herramientas
// (src/tools/catalog.js), que ya describe el alcance verificado de
// cada una; aquí no se inventa ninguna función. El video es el que
// existe (marca) o un hueco planificado ("Próximamente") con su guion
// corto: ningún video se genera en este bloque y ningún hueco finge
// ser un video.
//
// Módulo de cada clase: el módulo del curso donde esa herramienta se
// aprende a usar (M3 Nómina, M4 CFDI y Pólizas, M5 Conciliación,
// M6 Libro diario, M8 Papeles, M9 DIOT y Monitor, M10 Asistente).
// M1, M2 y M7 no tienen clase de herramienta: son fundamentos de
// prompting (M1–M2) y de comunicación ejecutiva (M7).
//
// Módulo puro (sin DOM ni red) para poder probarlo en Node. Los
// textos de los guiones planificados son borradores: la grabación
// debe usar de verdad las funciones de la herramienta, con datos
// sintéticos, como el demo del CFDI.

import { TOOL_DEFINITIONS } from "../tools/catalog.js";
import { courseModules } from "../course.js";
import { DRIVE_VIDEOS, INSTRUCTION_GUIDES } from "../course-videos.js";

// Videos que YA existen (marca): el demo del CFDI se grabó con el
// analizador real y un CFDI 4.0 ficticio; el del Asistente es el video
// explicativo de 15 s. Duraciones: Asistente 15 s; demo CFDI ~15 s.
export const TOOL_CLASS_VIDEOS = Object.freeze({
  cfdi: Object.freeze({
    kind: "brand",
    src: "/brand/cfdi-demo-video.mp4",
    poster: "/brand/cfdi-demo-video.webp",
    durationSeconds: 15,
    label: "Demo del validador CFDI",
    note: "Grabada con el analizador real y un CFDI 4.0 ficticio. Nada se envía al servidor.",
  }),
  "cfdi-ai": Object.freeze({
    kind: "brand",
    src: "/brand/asistente-video.mp4",
    poster: "/brand/asistente-video.webp",
    durationSeconds: 15,
    label: "Video del Asistente",
    note: "Nora explica el Asistente en 15 segundos.",
  }),
});

// Guiones cortos de los videos que faltan (borradores para grabar,
// no videos): cada uno nombra las funciones reales que la grabación
// debe usar. Duraciones estimadas, no promesas.
export const PLANNED_TOOL_VIDEOS = Object.freeze({
  accounting: Object.freeze({
    title: "De un CFDI a tu primera póliza",
    durationSeconds: 60,
    // Funciones reales (pasos del catálogo, textuales): la grabación
    // debe usarlas, con datos sintéticos.
    functions: Object.freeze([
      "Selecciona CFDI y movimientos",
      "Genera el borrador y revisa las cuentas",
      "Pulsa «Generar regla» solo cuando la necesites: revisa sus cuentas, su confianza, su cobertura y su cuadre",
      "Confirma, rechaza o edita la regla; una confirmada se reutiliza como sugerencia en el mismo patrón",
      "Audita cargos = abonos antes de aprobar",
    ]),
    beats: Object.freeze([
      "Elige los CFDI ya analizados en la sesión.",
      "Genera el borrador y revisa las cuentas al Debe y al Haber.",
      "Pide una regla y revisa su confianza, su cobertura y su cuadre antes de confirmar.",
      "Guarda el borrador en tu cuenta.",
    ]),
  }),
  ledger: Object.freeze({
    title: "Tu primer asiento, con balanza en vivo",
    durationSeconds: 60,
    functions: Object.freeze([
      "Elige origen manual o un CFDI analizado",
      "Agrega líneas de debe y haber con cuentas del catálogo",
      "Revisa la balanza y las cuentas T",
      "Confirma y guarda el borrador en tu cuenta",
    ]),
    beats: Object.freeze([
      "Elige el origen manual del asiento.",
      "Agrega líneas de debe y haber con cuentas del catálogo.",
      "Revisa la balanza en vivo y las cuentas T.",
      "Guarda el borrador en tu cuenta.",
    ]),
  }),
  reconciliation: Object.freeze({
    title: "Concilia un mes sin perder ninguna diferencia",
    durationSeconds: 60,
    functions: Object.freeze([
      "Carga el archivo de movimientos",
      "Revisa los candidatos contra CFDI",
      "Cruza los retiros con complementos de pago en el tablero de Retiros",
      "Verifica importe, fecha y signo antes de decidir",
    ]),
    beats: Object.freeze([
      "Carga el estado de cuenta del mes.",
      "Revisa los candidatos contra tus CFDI.",
      "Cruza los retiros con los complementos de pago.",
      "Confirma solo lo que ya verificaste.",
    ]),
  }),
  diot: Object.freeze({
    title: "Tu archivo DIOT oficial, paso a paso",
    durationSeconds: 60,
    functions: Object.freeze([
      "Selecciona los CFDI",
      "Revisa operaciones con terceros e IVA",
      "Descarga el archivo oficial para el portal del SAT",
    ]),
    beats: Object.freeze([
      "Selecciona los CFDI con IVA del periodo.",
      "Revisa las operaciones con terceros.",
      "Descarga el archivo oficial para el portal del SAT.",
      "La presentación se hace en el portal del SAT, fuera de ContaIA.",
    ]),
  }),
  workpapers: Object.freeze({
    title: "Un papel de trabajo con procedencia por celda",
    durationSeconds: 60,
    functions: Object.freeze([
      "Autoriza tus CFDI",
      "Elige periodo, tipo de papel y RFC",
      "Revisa el papel y su procedencia",
      "Descarga el XLSX con fórmulas y confirma el papel en tu cuenta",
    ]),
    beats: Object.freeze([
      "Autoriza tus CFDI para el papel.",
      "Elige el periodo, el tipo de papel y tu RFC.",
      "Revisa el papel y de dónde sale cada cifra.",
      "Descarga el XLSX con fórmulas y confirma el papel.",
    ]),
  }),
  payroll: Object.freeze({
    title: "Calcula un neto mensual con ISR e IMSS",
    durationSeconds: 60,
    functions: Object.freeze([
      "Captura el salario diario o mensual y los días trabajados",
      "Agrega horas extras, prima vacacional y otras deducciones",
      "Calcula y revisa el desglose de ISR, subsidio e IMSS",
      "El borrador se guarda en tu cuenta al calcular",
    ]),
    beats: Object.freeze([
      "Captura el salario y los días trabajados.",
      "Agrega horas extras y prima vacacional.",
      "Revisa el desglose: ISR, subsidio y cuotas IMSS.",
      "El borrador queda guardado en tu cuenta.",
    ]),
  }),
  monitor: Object.freeze({
    title: "Todas tus alertas en una sola vista",
    durationSeconds: 45,
    functions: Object.freeze([
      "Abre el Monitor desde Herramientas",
      "Revisa el tablero de contadores por severidad y los vencimientos próximos",
      "Filtra por severidad u origen para localizar cada alerta",
      "Abre cada alerta en su herramienta de origen y decide qué hacer",
    ]),
    beats: Object.freeze([
      "Abre el Monitor con datos cargados en la sesión.",
      "Lee los contadores por severidad.",
      "Filtra una alerta y mira de qué herramienta viene.",
      "Resuélvela en su herramienta de origen.",
    ]),
  }),
});

export const TOOL_CLASS_MODULES = Object.freeze({
  cfdi: "modulo-04",
  "cfdi-ai": "modulo-10",
  reconciliation: "modulo-05",
  accounting: "modulo-04",
  ledger: "modulo-06",
  diot: "modulo-09",
  workpapers: "modulo-08",
  payroll: "modulo-03",
  monitor: "modulo-09",
});

// Una clase por herramienta, en el orden del flujo recomendado
// (el mismo del catálogo). Congelado: el aula solo lee.
export const TOOL_CLASSES = Object.freeze(
  TOOL_DEFINITIONS.map((tool) => {
    const video = TOOL_CLASS_VIDEOS[tool.id] ?? null;
    return Object.freeze({
      id: `clase-${tool.id}`,
      toolId: tool.id,
      toolName: tool.title,
      toolSection: tool.section,
      // Enlace directo a la herramienta (hash in-app; el listener de
      // hashchange de main.js navega a la sección).
      toolHash: `#${tool.appHash}`,
      featureSlug: tool.descriptionSlug,
      moduleId: TOOL_CLASS_MODULES[tool.id] ?? null,
      objective: tool.description,
      steps: tool.steps,
      availability: tool.availability,
      video,
      planned: video ? null : (PLANNED_TOOL_VIDEOS[tool.id] ?? null),
    });
  }),
);

export function toolClassById(id) {
  return TOOL_CLASSES.find((toolClass) => toolClass.id === id) ?? null;
}

export function toolClassByToolId(toolId) {
  return TOOL_CLASSES.find((toolClass) => toolClass.toolId === toolId) ?? null;
}

// "video" cuando la clase ya tiene su video; "proximamente" cuando
// solo tiene el guion planificado. Nunca hay un tercer estado: un
// hueco sin video ni guion sería un video falso.
export function toolClassVideoStatus(toolClass) {
  return toolClass?.video ? "video" : "proximamente";
}

// Inventario completo de videos del curso y de las herramientas, en
// una estructura que el aula puede leer. Por módulo: apertura, cierre
// e instrucciones (video real). Por herramienta: video de marca o
// hueco planificado. Totales: 30 huecos de módulo (10 módulos × 3)
// + 9 huecos de herramienta.
export function buildVideoInventory() {
  const modules = courseModules.map((module) => {
    const videos = DRIVE_VIDEOS[module.id] ?? {};
    const guide = INSTRUCTION_GUIDES[module.id] ?? null;
    return Object.freeze({
      moduleId: module.id,
      week: module.week,
      title: module.title,
      apertura: Boolean(videos.apertura),
      cierre: Boolean(videos.cierre),
      instrucciones: Boolean(guide?.video),
      instruccionesGuion: Boolean(guide),
    });
  });
  const tools = TOOL_CLASSES.map((toolClass) => Object.freeze({
    toolId: toolClass.toolId,
    toolName: toolClass.toolName,
    hasVideo: Boolean(toolClass.video),
    source: toolClass.video?.kind ?? null,
  }));
  const moduleSlots = modules.length * 3;
  const moduleExisting = modules.reduce(
    (count, module) => count + (module.apertura ? 1 : 0) + (module.cierre ? 1 : 0) + (module.instrucciones ? 1 : 0),
    0,
  );
  const toolExisting = tools.filter((tool) => tool.hasVideo).length;
  return Object.freeze({
    modules,
    tools,
    totals: Object.freeze({
      moduleSlots,
      moduleExisting,
      moduleMissing: moduleSlots - moduleExisting,
      toolSlots: tools.length,
      toolExisting,
      toolMissing: tools.length - toolExisting,
      existing: moduleExisting + toolExisting,
      missing: (moduleSlots - moduleExisting) + (tools.length - toolExisting),
    }),
  });
}
