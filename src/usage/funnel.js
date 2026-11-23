// N-03: eventos del embudo de ContaIA en usage_events.
//
// Los pasos del embudo se miden solo con eventos que ya existen o con
// eventos nuevos sin datos personales ni contenido fiscal:
//   1. Visita a la portada: NO medible aquí (visita anónima, sin sesión;
//      usage_events exige auth.uid() = user_id por RLS). Queda pendiente
//      de una medición agregada anónima o de la analítica web.
//   2. Registro completado: auth/signup_completed (se registra al crear
//      la cuenta cuando Supabase devuelve sesión; si el registro exige
//      confirmar el correo, no hay sesión todavía y el paso se infiere
//      del evento de confirmación).
//   3. Correo confirmado: auth/email_confirmed (al entrar por
//      /confirmar-correo con sesión).
//   4. Primera lección iniciada o primer CFDI analizado: curso/
//      lesson_started (primera apertura de una clase) o cfdi/
//      analysis_saved (ya se registraba en el Analizador CFDI al guardar
//      un análisis). El embudo toma la primera ocurrencia por usuario.
//   5. Regreso a los 7 días: derivable de auth/login (ya se registra en
//      el inicio de sesión); no requiere un evento nuevo.
//   6. Paso a Premium: no existe el flujo todavía; queda pendiente.
//
// Cada evento se registra una sola vez por dispositivo (marca en el
// almacenamiento local) para no inflar el embudo al reabrir la app.
// El registro es best-effort y nunca interrumpe la operación: sin sesión
// reportUsageEvent devuelve false y no se marca nada.

import { reportUsageEvent } from "./client.js";

export const FUNNEL_EVENTS = Object.freeze({
  signup_completed: Object.freeze({ toolKey: "auth", action: "signup_completed" }),
  email_confirmed: Object.freeze({ toolKey: "auth", action: "email_confirmed" }),
  lesson_started: Object.freeze({ toolKey: "curso", action: "lesson_started" }),
  // El primer CFDI analizado ya se medía: el Analizador CFDI registra
  // cfdi/analysis_saved al guardar cada análisis; el embudo usa la
  // primera ocurrencia por usuario, sin evento nuevo.
  cfdi_analyzed: Object.freeze({ toolKey: "cfdi", action: "analysis_saved" }),
});

const FUNNEL_FLAG_PREFIX = "contaia.funnel.v1:";

export function funnelFlagKey(eventKey) {
  return `${FUNNEL_FLAG_PREFIX}${eventKey}`;
}

function readFlag(storage, key) {
  try {
    return storage?.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(storage, key) {
  try {
    storage?.setItem(key, "1");
  } catch {
    /* La marca es un optimización; sin almacenamiento se reintenta. */
  }
}

export async function recordFunnelEvent({ eventKey, storage = null, reporter = reportUsageEvent } = {}) {
  const event = FUNNEL_EVENTS[eventKey];
  if (!event) return { recorded: false, error: "Evento del embudo desconocido." };
  if (storage && readFlag(storage, funnelFlagKey(eventKey))) {
    return { recorded: false, alreadyRecorded: true };
  }
  let recorded = false;
  try {
    recorded = await reporter({ toolKey: event.toolKey, action: event.action, quantity: 1 });
  } catch {
    recorded = false;
  }
  if (recorded && storage) writeFlag(storage, funnelFlagKey(eventKey));
  return { recorded: Boolean(recorded) };
}
