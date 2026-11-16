// Contenido legal de ContaIA (Bloque 2).
// Todo el texto vive aquí para poder probarlo sin montar el DOM:
// TERMS_SECTIONS y COOKIE_SECTIONS son datos; el consentimiento de
// cookies y los mensajes de contacto solo usan almacenamiento local
// del navegador, nunca se envían a un servidor.
// No hay precios ni botones de compra en este módulo: los precios
// de plan.md son hipótesis no autorizadas para mostrar.

export const COOKIE_CONSENT_KEY = "contaia.cookie-consent";
export const CONTACT_STORAGE_KEY = "contaia.contact-messages";
export const LEGAL_LAST_UPDATED = "noviembre de 2026";

export const TERMS_SECTIONS = Object.freeze([
  {
    title: "1. Qué es ContaIA",
    paragraphs: [
      "ContaIA es un laboratorio educativo en español para aprender inteligencia artificial aplicada a la contaduría en México. Ofrece dos productos: ContaIA Aprende, una ruta guiada de diez módulos y 40 horas con prácticas ficticias acompañadas por Nora, y ContaIA Herramientas, un analizador de CFDI que trabaja localmente en el navegador.",
      "El uso de ContaIA está dirigido a personas que quieren practicar y desarrollar criterio contable y fiscal con casos ficticios. No es un despacho contable, no es un proveedor autorizado de certificación de CFDI y no es una plataforma del SAT.",
    ],
  },
  {
    title: "2. Qué ofrece y qué NO ofrece",
    paragraphs: [
      "ContaIA ofrece: una ruta de aprendizaje con módulos, prácticas y glosario; un analizador local de archivos CFDI en formato XML o ZIP; y Nora, una tutora que responde preguntas de contaduría en México, con un modo local basado en reglas que no usa ningún modelo de inteligencia artificial.",
      "ContaIA NO ofrece asesoría fiscal, contable, laboral ni legal. Sus contenidos, cálculos y respuestas son educativos y orientativos: no son una validación ante el SAT, no son un dictamen profesional y no sustituyen el criterio de un contador o asesor. Los cálculos de ejemplo usan las tasas y reglas vigentes que se citan en cada caso; si la ley cambia, el contenido puede quedar desactualizado hasta su revisión.",
      "Algunas funciones están en preparación y se indican como tales en la propia plataforma: Nómina es revisión local: calcula el neto mensual con ISR, subsidio para el empleo y cuota obrera IMSS, y guarda el borrador en tu cuenta; no timbra recibos, no genera CFDI de nómina ni presenta nada. El Monitor fiscal es revisión local: muestra las alertas y vencimientos reales de esta sesión, sin inventar alertas, y no valida ante el SAT ni presenta declaraciones. DIOT es revisión local: prepara operaciones y descarga un archivo de revisión, sin presentar declaraciones. ContaIA no promete funciones que no estén marcadas como disponibles.",
    ],
  },
  {
    title: "3. Cuentas",
    paragraphs: [
      "Para guardar tu avance necesitas una cuenta con un correo electrónico y una contraseña de al menos 8 caracteres. Eres responsable de mantener tus credenciales en privado y de la actividad que ocurra en tu cuenta.",
      "Puedes eliminar tu cuenta y tus datos desde la configuración de tu cuenta o escribiendo por el formulario de contacto. Los casos de práctica son ficticios: no subas información real, personal, fiscal ni confidencial a la plataforma.",
      "Si detectamos un uso que pone en riesgo la plataforma o a otras personas, podremos suspender o cerrar la cuenta afectada, avisando cuando sea posible por el correo registrado.",
    ],
  },
  {
    title: "4. Uso aceptable",
    paragraphs: [
      "Usa ContaIA solo con fines lícitos y educativos. No está permitido: subir datos reales de terceros, intentar acceder a cuentas ajenas, eludir los controles de seguridad, usar la plataforma para generar documentos fiscales reales o para engañar a terceros, ni reproducir el contenido del curso para venderlo como propio.",
      "El analizador CFDI procesa los archivos en tu navegador. Si eliges guardar un resultado, algunos datos normalizados del análisis pueden quedar en tu cuenta privada; revisa siempre el resultado antes de aplicarlo a tu trabajo.",
    ],
  },
  {
    title: "5. Propiedad intelectual",
    paragraphs: [
      "Los textos del curso, las prácticas, los ejercicios y la marca ContaIA pertenecen a ContaIA o a sus autores. Puedes usarlos para tu aprendizaje personal, pero no copiarlos, redistribuirlos ni venderlos sin autorización.",
      "El contenido que tú escribas en tus notas y prácticas sigue siendo tuyo. Al usar la plataforma no cedes derechos sobre tus apuntes; las notas de estudio se guardan localmente en tu navegador y no se comparten con nadie.",
    ],
  },
  {
    title: "6. Limitación de responsabilidad",
    paragraphs: [
      "ContaIA se ofrece tal cual, con fines educativos y sin garantías de exactitud, disponibilidad continua ni adecuación a un caso concreto. Los errores de cálculo, las normas desactualizadas o las interpretaciones de Nora no generan responsabilidad por decisiones fiscales, contables o legales que tomes con esa información.",
      "En ningún caso ContaIA será responsable por multas, recargos, pérdidas o daños derivados de aplicar sus contenidos a una situación real sin verificarlos con un profesional y con las fuentes oficiales, como el SAT. Si algo no cuadra, verifica siempre en la fuente oficial antes de actuar.",
    ],
  },
  {
    title: "7. Cambios",
    paragraphs: [
      "Podemos actualizar estos términos, los contenidos del curso y las herramientas disponibles. Cuando un cambio afecte a tus derechos o a cómo se tratan tus datos, lo avisaremos en la propia plataforma antes de que entre en vigor.",
      "El uso continuado de ContaIA después de un cambio implica que aceptas los términos actualizados. Si no estás de acuerdo, puedes dejar de usar la plataforma y pedir la eliminación de tu cuenta.",
    ],
  },
  {
    title: "8. Ley aplicable en México",
    paragraphs: [
      "Estos términos se rigen por las leyes de los Estados Unidos Mexicanos. Cualquier controversia se resolverá ante los tribunales competentes de la Ciudad de México, renunciando a cualquier otro fuero que pudiera corresponder.",
      "La protección de tus datos personales se rige por la Ley Federal de Protección de Datos Personales en Posesión de los Particulares y por el Aviso de Privacidad de ContaIA, disponible en /privacidad.",
    ],
  },
  {
    title: "9. Contacto",
    paragraphs: [
      "Para dudas, errores en el contenido o solicitudes sobre tu cuenta, usa el formulario de /contacto. Todavía no hay un correo oficial de soporte publicado: mientras se define, tu mensaje se guarda únicamente en tu navegador y no se envía a ningún servidor, por lo que hoy no podemos responderte; revisa /contacto cuando se publique el canal oficial.",
    ],
  },
]);

export const COOKIE_SECTIONS = Object.freeze([
  {
    title: "1. Qué usamos y qué no",
    paragraphs: [
      "ContaIA no usa cookies de terceros con fines publicitarios ni de seguimiento entre sitios. No hay cookies de publicidad, no se venden datos de navegación y no se instalan rastreadores de terceros por el solo hecho de visitar la página.",
      "Lo que sí se guarda en tu navegador es almacenamiento local (localStorage y sessionStorage), no cookies de seguimiento: tu sesión de inicio, tu avance en el curso, tus notas de estudio, los mensajes que escribas en el formulario de contacto y tu elección en este aviso de cookies.",
    ],
  },
  {
    title: "2. Tu elección",
    paragraphs: [
      "Al entrar por primera vez verás un aviso con dos opciones: aceptar o rechazar. Tu elección se guarda solo en tu navegador, en la clave de almacenamiento local de ContaIA, y puedes cambiarla en cualquier momento desde esta misma página.",
      "Rechazar no bloquea el uso de la plataforma: el curso, el analizador CFDI y Nora siguen funcionando. Aceptar solo permite que en el futuro se activen herramientas de medición propias que hoy no existen; si se añaden cookies de terceros o analítica, se pedirá de nuevo tu consentimiento antes de activarlas.",
    ],
  },
  {
    title: "3. Cómo cambiar o borrar tu elección",
    paragraphs: [
      "Puedes cambiar tu elección con los botones de esta página. Para borrarla por completo, borra los datos del sitio de contaia.site en la configuración de tu navegador; la próxima vez que entres volverás a ver el aviso.",
      "Si tienes dudas sobre cómo se tratan tus datos, consulta el Aviso de Privacidad en /privacidad o escríbenos por el formulario de /contacto.",
    ],
  },
]);

export const CONTACT_TOPICS = Object.freeze([
  ["cuenta", "Cuenta y acceso"],
  ["cfdi", "CFDI y Herramientas"],
  ["curso", "Curso Aprende"],
  ["nora", "Nora, la tutora"],
  ["otro", "Otro tema"],
]);

function storageOf(storage) {
  if (storage) return storage;
  if (typeof globalThis !== "undefined" && globalThis.localStorage) return globalThis.localStorage;
  return null;
}

export function readCookieConsent(storage) {
  const store = storageOf(storage);
  if (!store) return null;
  const value = store.getItem(COOKIE_CONSENT_KEY);
  return value === "accepted" || value === "rejected" ? value : null;
}

export function saveCookieConsent(choice, storage) {
  if (choice !== "accepted" && choice !== "rejected") {
    throw new Error("La elección de cookies debe ser accepted o rejected.");
  }
  const store = storageOf(storage);
  if (!store) return choice;
  store.setItem(COOKIE_CONSENT_KEY, choice);
  return choice;
}

export function readContactMessages(storage) {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(CONTACT_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveContactMessage(input, storage) {
  const name = String(input?.name ?? "").trim();
  const email = String(input?.email ?? "").trim();
  const topic = String(input?.topic ?? "").trim();
  const message = String(input?.message ?? "").trim();
  if (!name) throw new Error("Escribe tu nombre.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Escribe un correo electrónico válido.");
  }
  if (!CONTACT_TOPICS.some(([value]) => value === topic)) {
    throw new Error("Elige un tema para tu mensaje.");
  }
  if (message.length < 10) throw new Error("Escribe un mensaje de al menos 10 caracteres.");
  if (message.length > 2000) throw new Error("El mensaje no puede superar 2000 caracteres.");
  const store = storageOf(storage);
  const entry = {
    id: `contacto-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    email,
    topic,
    message,
    createdAt: new Date().toISOString(),
    sent: false,
    note: "Guardado solo en este navegador: aún no hay correo oficial de soporte.",
  };
  if (store) {
    const messages = readContactMessages(store);
    messages.push(entry);
    store.setItem(CONTACT_STORAGE_KEY, JSON.stringify(messages));
  }
  return entry;
}
