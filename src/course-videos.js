// Videos guiados de Nora para el aula — fuente única de datos del diseño del aula.
//
// - IDs de Drive de los videos de apertura/cierre (Módulos 1–3; M4 solo apertura, su cierre aún no existe) y carpeta compartida.
// - IDs de Drive de los videos reales de instrucciones (Módulos 1–4).
// - Transcripciones reales, agrupadas en bloques de 10 s a partir de los SRT.
// - Recorridos de instrucciones (Módulos 1–4) a partir de los guiones en borrador.
// - Piezas del laboratorio para revisar instrucciones (5 piezas).
//
// Módulos 5–10 no tienen video de apertura/cierre y Módulos 5–10 no tienen guion
// de instrucciones todavía: esas lecciones se marcan "en preparación" y no se
// inventa contenido para ellas. Módulo puro (sin DOM ni red) para poder probarlo
// en Node. Los textos que decían "Anam te acompaña en vivo" se corrigieron a
// "Nora te acompaña en vivo", como en el resto del aula.

export const DRIVE_FOLDER_URL = "https://drive.google.com/drive/folders/1ZRKka5eBQRzp6WhAD4hPHrJXdXzSNeWN";

// Enlace al Laboratorio ContaIA externo, tal como quedó en el diseño elegido.
export const LAB_URL = "https://8328-i143dgisqzurgn5srq8gm-85c68042.us3.manus.computer/";

export const DRIVE_VIDEOS = Object.freeze({
  "modulo-01": Object.freeze({
    apertura: Object.freeze({ driveId: "1HtA5vXS0raHfB5iXBJaOveSd3VKTiygH", durationSeconds: 60 }),
    cierre: Object.freeze({ driveId: "1PGy1eoiOOJdagzICVCcMA4JApCiTA2Vo", durationSeconds: 30 }),
  }),
  "modulo-02": Object.freeze({
    apertura: Object.freeze({ driveId: "1sbdoyym9ooP08193GURRh1-b1q4d6DNL", durationSeconds: 60 }),
    cierre: Object.freeze({ driveId: "1N3qaPIpXBMgAehRULk9IWCsfOYU91d4v", durationSeconds: 30 }),
  }),
  "modulo-03": Object.freeze({
    apertura: Object.freeze({ driveId: "1hKfxhHW4QHFbmuPthXRmfAYAkQtp1PjJ", durationSeconds: 60 }),
    cierre: Object.freeze({ driveId: "1a-E0sOKbZOKq7HmRkNXVIvaWzyE0pSMh", durationSeconds: 30 }),
  }),
  "modulo-04": Object.freeze({
    // Solo apertura: el cierre del Módulo 4 aún no está grabado.
    apertura: Object.freeze({ driveId: "1A7iKAaoVQA8OzDgGaXq_dHEMp7VH7zml", durationSeconds: 60 }),
  }),
});

export function drivePreviewUrl(driveId) {
  return `https://drive.google.com/file/d/${driveId}/preview`;
}

export function driveViewUrl(driveId) {
  return `https://drive.google.com/file/d/${driveId}/view?usp=drivesdk`;
}

// URL directa del archivo (los bytes crudos) para un <video> nativo. Google
// sirve hoy las descargas desde drive.usercontent.google.com (el clásico
// drive.google.com/uc?export=download solo redirige ahí desde finales de
// 2023, así que se usa el destino final y se evita el salto). Los archivos
// son menores de 100 MB, así que no aparece la página de advertencia de
// análisis de virus. Solo para las lecciones de instrucciones: apertura y
// cierre siguen con el iframe /preview de Drive, y "Ver en Drive" conserva
// el enlace de vista. Requiere permiso cualquiera-con-el-enlace.
export function directVideoUrl(driveId) {
  return `https://drive.usercontent.google.com/download?id=${driveId}&export=download`;
}

// Transcripciones reales de los videos (bloques de 10 s, texto de los SRT).
export const VIDEO_TRANSCRIPTS = Object.freeze({
  "modulo-01-apertura": Object.freeze([
    Object.freeze({ start: 0, text: "Bienvenido al Módulo 1: Fundamentos de IA y criterio profesional. Hoy no vas a usar la IA a ciegas, vas a aprender cuándo te ayuda y cuándo no." }),
    Object.freeze({ start: 10, text: "En esta clase vas a diferenciar tres cosas: la automatización, los modelos predictivos y la IA generativa. No son lo mismo, y confundirlas es el primer error." }),
    Object.freeze({ start: 20, text: "Al terminar, vas a saber decidir qué tareas delegar, cuáles verificar y cuáles no automatizar. Ese criterio es lo que vas a ganar hoy." }),
    Object.freeze({ start: 30, text: "También vas a reconocer los errores y la incertidumbre de la IA, y por qué toda respuesta necesita supervisión humana antes de usarse." }),
    Object.freeze({ start: 40, text: "Después del concepto, llega la práctica: un diagnóstico inicial con un caso simulado, donde redactas tu primer prompt contable. Si tienes dudas, Nora te acompaña en vivo." }),
    Object.freeze({ start: 50, text: "Tu evidencia de hoy es un mapa de tareas. Empezamos: mira, distingue y decide." }),
  ]),
  "modulo-01-cierre": Object.freeze([
    Object.freeze({ start: 0, text: "Cierre del Módulo 1: ya sabes diferenciar automatización, modelos predictivos e IA generativa." }),
    Object.freeze({ start: 10, text: "Y te llevas tu mapa de tareas: qué delegar, qué verificar y qué no automatizar, con supervisión humana siempre." }),
    Object.freeze({ start: 20, text: "Guarda tu evidencia. En el Módulo 2, a diseñar instrucciones contables." }),
  ]),
  "modulo-02-apertura": Object.freeze([
    Object.freeze({ start: 0, text: "Bienvenido al Módulo 2: Diseño de instrucciones contables. Hoy vas a aprender a pedirle a la IA exactamente lo que necesitas, sin adivinar." }),
    Object.freeze({ start: 10, text: "En esta clase vas a construir prompts con contexto, datos permitidos, tarea, formato, restricciones y verificación. Cada pieza tiene su lugar." }),
    Object.freeze({ start: 20, text: "Al terminar, vas a ganar una plantilla de prompt reutilizable y una versión revisada, con criterios visibles. Eso es lo que te llevas hoy." }),
    Object.freeze({ start: 30, text: "También vas a iterar con una rúbrica: no te quedas con la primera respuesta, la revisas, la corriges y la mejoras." }),
    Object.freeze({ start: 40, text: "Después del concepto, llega la práctica: redactar un prompt contable útil. Si tienes dudas, Nora te acompaña en vivo." }),
    Object.freeze({ start: 50, text: "Tu evidencia de hoy es tu plantilla y tu versión revisada. Empezamos: escribe, revisa y mejora." }),
  ]),
  "modulo-02-cierre": Object.freeze([
    Object.freeze({ start: 0, text: "Cierre del Módulo 2: ya sabes diseñar instrucciones contables, pieza por pieza." }),
    Object.freeze({ start: 10, text: "Y te llevas tu plantilla de prompt y tu versión revisada, con criterios visibles." }),
    Object.freeze({ start: 20, text: "Guarda tu evidencia. En el Módulo 3, herramientas, privacidad y uso seguro." }),
  ]),
  "modulo-03-apertura": Object.freeze([
    Object.freeze({ start: 0, text: "Bienvenido al Módulo 3: Herramientas, privacidad y uso seguro. Hoy vas a aprender a elegir la herramienta correcta, sin exponer la información de nadie." }),
    Object.freeze({ start: 10, text: "En esta clase vas a elegir y configurar herramientas según la tarea, y a conocer para qué sirve cada una y hasta dónde llega." }),
    Object.freeze({ start: 20, text: "Al terminar, vas a ganar una ficha de herramienta con su propósito, sus límites y sus resguardos. Eso es lo que te llevas hoy." }),
    Object.freeze({ start: 30, text: "También vas a clasificar la información sensible y a aplicar buenas prácticas: permisos, borrado y registros." }),
    Object.freeze({ start: 40, text: "Después del concepto, llega la práctica: uso seguro de herramientas de IA. Si tienes dudas, Nora te acompaña en vivo." }),
    Object.freeze({ start: 50, text: "Tu evidencia de hoy es tu ficha de herramienta. Empezamos: elige, protege y registra." }),
  ]),
  "modulo-03-cierre": Object.freeze([
    Object.freeze({ start: 0, text: "Cierre del Módulo 3: ya sabes elegir herramientas y proteger la información, según la tarea." }),
    Object.freeze({ start: 10, text: "Y te llevas tu ficha de herramienta, con su propósito, sus límites y sus resguardos." }),
    Object.freeze({ start: 20, text: "Guarda tu evidencia. En el Módulo 4, preparación de datos y clasificación." }),
  ]),
});

// Recorridos de instrucciones por módulo (guiones en borrador, 6 bloques de
// 10 s, un paso por bloque). Solo Módulos 1–4: Módulos 5–10 quedan en preparación.
// Módulos 1–4 ya tienen video real de instrucciones grabado (driveId en la
// guía); un módulo con guion pero sin video todavía muestra el recorrido
// simulado en página hasta que su video esté grabado. Los pasos del guion son
// también la transcripción del video real, así que no cambian al sustituir
// el recorrido por el video.
export const INSTRUCTION_GUIDES = Object.freeze({
  "modulo-01": Object.freeze({
    title: "Redacta tu primer prompt contable",
    practice: "Práctica #1",
    evidence: "Mapa de tareas (Delegar / Verificar / No automatizar)",
    durationSeconds: 60,
    video: Object.freeze({ driveId: "1PexoO011HQbgI3L4puCqJdNA4inahcQx", durationSeconds: 60 }),
    steps: Object.freeze([
      "Ahora hazlo tú, paso a paso. Vas a redactar tu primer prompt contable, con un caso simulado.",
      "Paso 1: elige la tarea del caso y clasifícala: qué delegar, qué verificar y qué no automatizar.",
      "Paso 2: escribe el contexto y los datos permitidos. Sin datos sensibles, solo lo necesario.",
      "Paso 3: escribe la tarea y el formato: qué quieres que te devuelva y cómo.",
      "Paso 4: revisa la respuesta. Marca errores e incertidumbre, y no la uses sin supervisión humana.",
      "Guarda tu mapa y tu prompt como evidencia. Si tienes dudas, Nora te acompaña en vivo.",
    ]),
  }),
  "modulo-02": Object.freeze({
    title: "Construye tu prompt pieza por pieza",
    practice: "Práctica #1",
    evidence: "Plantilla de prompt y versión revisada con criterios visibles",
    durationSeconds: 60,
    video: Object.freeze({ driveId: "1knBpL-BppVujFeBxcXbiHfHTejUO8tuK", durationSeconds: 60 }),
    steps: Object.freeze([
      "Ahora construye tu prompt, pieza por pieza. No adivines, sigue el orden.",
      "Paso 1: pon el rol, el contexto y los datos permitidos. Cada pieza en su lugar.",
      "Paso 2: agrega la tarea, el formato, las restricciones y la verificación.",
      "Paso 3: revisa tu prompt con la rúbrica. Marca qué cumple y qué le falta.",
      "Paso 4: corrígelo y guarda la versión revisada, con los cambios resaltados.",
      "Tu evidencia es tu plantilla y tu versión revisada. Si tienes dudas, Nora te acompaña en vivo.",
    ]),
  }),
  "modulo-03": Object.freeze({
    title: "Usa la herramienta sin exponer datos",
    practice: "Práctica #2",
    evidence: "Ficha de herramienta con propósito, límites y resguardos",
    durationSeconds: 60,
    video: Object.freeze({ driveId: "1WK_S__BTKI5mHK6AD2EO6yt8hKnuZvgJ", durationSeconds: 60 }),
    steps: Object.freeze([
      "Ahora hazlo tú: usa una herramienta de IA sin exponer información de nadie.",
      "Paso 1: elige la herramienta según la tarea. Revisa para qué sirve y hasta dónde llega.",
      "Paso 2: clasifica tus datos en sensibles y permitidos. Lo sensible no se sube.",
      "Paso 3: configura permisos, borrado y registro, antes de empezar.",
      "Paso 4: prueba con tu caso y revisa qué guardó la herramienta.",
      "Guarda tu ficha de herramienta como evidencia. Si tienes dudas, Nora te acompaña en vivo.",
    ]),
  }),
  "modulo-04": Object.freeze({
    title: "Clasifica ingresos y egresos con la IA",
    practice: "Práctica #3",
    evidence: "Conjunto de datos limpio y clasificado",
    durationSeconds: 60,
    video: Object.freeze({ driveId: "1N5t0PuYLqrxh-wg2T2v4xaDA2v2iN77i", durationSeconds: 60 }),
    steps: Object.freeze([
      "Ahora clasifica tú: vas a convertir datos desordenados en un conjunto limpio.",
      "Paso 1: revisa tus ventas y gastos. Quita duplicados y corrige lo que está mal.",
      "Paso 2: normaliza: mismo formato para fechas, montos y nombres.",
      "Paso 3: clasifica por tipo, por centro de costo y por periodo.",
      "Paso 4: verifica con la IA lo clasificado y corrige lo que quedó mal.",
      "Guarda tu conjunto limpio y clasificado como evidencia. Si tienes dudas, Nora te acompaña en vivo.",
    ]),
  }),
});

// Las 5 piezas que debe tener una instrucción contable (las mismas del
// diseño del aula). Las palabras clave se tomaron de la rúbrica de prompts
// del laboratorio (src/exercises.js), sin inventar criterios nuevos.
export const LAB_PIECES = Object.freeze([
  Object.freeze({ id: "contexto", label: "Contexto", hint: "¿Para qué caso ficticio y con qué propósito?", keywords: Object.freeze(["contexto", "caso simulado", "empresa ficticia", "escenario"]) }),
  Object.freeze({ id: "datos", label: "Datos permitidos", hint: "Solo los datos ficticios necesarios", keywords: Object.freeze(["datos permitidos", "datos proporcionados", "información proporcionada", "movimientos", "cifras"]) }),
  Object.freeze({ id: "tarea", label: "Tarea", hint: "Qué debe hacer la IA, en concreto", keywords: Object.freeze(["analiza", "clasifica", "concilia", "compara", "elabora", "revisa"]) }),
  Object.freeze({ id: "formato", label: "Formato", hint: "Cómo debe devolver la respuesta", keywords: Object.freeze(["tabla", "columnas", "reporte", "formato", "lista"]) }),
  Object.freeze({ id: "verificacion", label: "Verificación", hint: "Cómo comprobar y qué no inventar", keywords: Object.freeze(["verifica", "no inventes", "indica incertidumbre", "señala lo que falta", "fuente oficial"]) }),
]);

const normalizeText = (value) => String(value ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

// Revisa qué piezas de la instrucción aparecen en el texto (detección local
// por palabras clave; Nora hace la revisión de fondo en el chat).
export function checkLabPieces(text) {
  const normalized = normalizeText(text);
  const found = [];
  const missing = [];
  for (const piece of LAB_PIECES) {
    const present = piece.keywords.some((keyword) => normalized.includes(normalizeText(keyword)));
    (present ? found : missing).push(piece.id);
  }
  return { found, missing };
}

export const CLASSROOM_LESSON_KINDS = Object.freeze(["apertura", "instrucciones", "sesion", "practica", "cierre"]);

export const CLASSROOM_LESSON_LABELS = Object.freeze({
  apertura: "Apertura",
  instrucciones: "Instrucciones",
  sesion: "Sesión guiada",
  practica: "Práctica",
  cierre: "Cierre",
});

// Las 5 lecciones de un módulo, en el orden del recorrido:
// apertura → instrucciones → sesión guiada → práctica → cierre.
export function buildClassroomLessons(module, exercise) {
  const videos = DRIVE_VIDEOS[module.id] ?? {};
  const guide = INSTRUCTION_GUIDES[module.id] ?? null;
  const practiceTitle = exercise?.title || "Práctica de laboratorio";
  return [
    {
      id: `${module.id}-apertura`, kind: "apertura",
      title: "Apertura: qué vas a ganar en este módulo",
      detail: videos.apertura ? "Video · 1 min" : "Video en preparación",
      video: videos.apertura ? { ...videos.apertura, label: "Video de apertura" } : null,
      locked: !videos.apertura, lockReason: "Video en preparación",
    },
    {
      id: `${module.id}-instrucciones`, kind: "instrucciones",
      title: guide ? `Instrucciones: ${guide.title}` : "Video de instrucciones",
      detail: guide ? (guide.video ? "Video · 1 min" : "Recorrido paso a paso · 1 min") : "Guion en preparación",
      guide: guide || null,
      video: guide?.video ? { ...guide.video, label: "Video de instrucciones" } : null,
      locked: !guide, lockReason: "Guion en preparación",
    },
    {
      id: `${module.id}-sesion`, kind: "sesion",
      title: "Sesión guiada",
      detail: "3 h · 5 fases",
      video: null, locked: false, lockReason: "",
    },
    {
      id: `${module.id}-practica`, kind: "practica",
      title: practiceTitle,
      detail: "Práctica de laboratorio · Aprendizaje guiado",
      video: null, locked: false, lockReason: "",
    },
    {
      id: `${module.id}-cierre`, kind: "cierre",
      title: "Cierre del módulo",
      detail: videos.cierre ? "Video · 30 seg" : "Video en preparación",
      video: videos.cierre ? { ...videos.cierre, label: "Video de cierre" } : null,
      locked: !videos.cierre, lockReason: "Video en preparación",
    },
  ];
}

// Lección por defecto de un módulo: la primera disponible del recorrido.
export function defaultClassroomLessonId(module, exercise) {
  const lessons = buildClassroomLessons(module, exercise);
  return (lessons.find((lesson) => !lesson.locked) ?? lessons[2]).id;
}

// Recorrido completo (50 lecciones) en orden, para la navegación anterior/siguiente.
export function flattenClassroomLessons(modules, exercises) {
  const all = [];
  for (const module of modules) {
    const exercise = exercises.find(({ id }) => module.exerciseIds?.includes(id));
    for (const lesson of buildClassroomLessons(module, exercise)) all.push({ module, lesson });
  }
  return all;
}

export function formatTranscriptTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

const formatSrtTime = (seconds) => {
  const total = Math.max(0, Math.floor(seconds));
  const ms = Math.round((seconds - total) * 1000);
  const hours = String(Math.floor(total / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const secs = String(total % 60).padStart(2, "0");
  return `${hours}:${minutes}:${secs},${String(ms).padStart(3, "0")}`;
};

// Genera el .srt de una transcripción (bloques de 10 s) para descargarlo.
export function buildSrt(cues, durationSeconds) {
  return cues.map((cue, index) => {
    const end = Math.min(cue.start + 10, durationSeconds);
    return `${index + 1}\n${formatSrtTime(cue.start)} --> ${formatSrtTime(end)}\n${cue.text}`;
  }).join("\n\n") + "\n";
}
