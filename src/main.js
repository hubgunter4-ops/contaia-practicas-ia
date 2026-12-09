import { categories, exercises } from "./exercises.js";
import { buildChoiceFeedback, buildWrittenFeedback, calculateDifference, evaluateChoice, getGuidedStage } from "./logic.js";
import { courseModules, courseSessionFlow } from "./course.js";
import { buildClassroomScene, CLASSROOM_PHASES, renderClassroom } from "./classroom.js";
import { restructuredScriptFor } from "./classroom/moments.js";
import { clearClassroomFootprints, loadClassroomFootprints, saveClassroomFootprint } from "./classroom/footprints.js";
import { buildSrt, checkLabPieces, defaultClassroomLessonId, flattenClassroomLessons, INSTRUCTION_GUIDES, VIDEO_TRANSCRIPTS } from "./course-videos.js";
import { courseExamUnlocked, createPortfolioMarkdown, loadProgress, normalizeProgress, resolveContinueCard, saveProgress } from "./progress.js";
import { chooseNewestProgress, fetchAccountProgress, upsertAccountProgress } from "./progress-sync.js";
import { recordFunnelEvent } from "./usage/funnel.js";
import { loadTutorConfig, requestLocalTutorReply, requestTutorReply, withLocalProvider, LOCAL_PROVIDER, GATEWAY_PROVIDER_ID, tutorModeLabel, tutorModeBadgeHTML } from "./tutor/api.js";
import { resolveNoraMode } from "./knowledge/modes.js";
import { createSpeechSpeaker } from "./tutor/speech.js";
import { GLOSSARY, findGlossaryEntry } from "./glossary.js";
import { openStudyDatabase, searchStudyItems } from "./study-db.js";
// knowledge-data.js (1,12 MB) se carga bajo demanda en
// initializeStudyDatabase(), solo al abrir la Base de estudio,
// para no penalizar la primera carga de la landing.
import { cfdiState, resetCfdiWorkspace, restoreCfdiSessionAnalysis } from "./cfdi/workspace.js";
import { clearCfdiAnalysisSession } from "./cfdi/session-persistence.js";
import { clearSatValidations } from "./cfdi/sat-validation.js";
import { getSessionStorage, readSessionScope, writeSessionScope } from "./app/session-scope.js";
import { clearAssistantDraft, loadAssistantDraft, saveAssistantDraft } from "./assistant/session-draft.js";
import { clearStoredDecisions } from "./reconciliation/decisions.js";
import { clearReconciliationSession } from "./reconciliation/session-persistence.js";
import { clearJournalSession } from "./journal/session-persistence.js";
import { clearDiotSession } from "./diot/session-persistence.js";
import { clearLedgerSession } from "./ledger/session-persistence.js";
import { clearWorkpaperBook } from "./workpapers/store.js";
import { acceptCfdiHandoff as acceptJournalCfdiHandoff } from "./journal/workspace.js";
import { acceptCfdiHandoff as acceptDiotCfdiHandoff } from "./diot/workspace.js";
import { acceptLedgerCfdiHandoff } from "./ledger/workspace.js";
import { acceptWorkpapersCfdiHandoff } from "./workpapers/workspace.js";
import { buildNoraCfdiContext } from "./cfdi/analysis.js";
import { obtenerSesionExe, filtrarAnalysisPorSesion, breadcrumbSesion, cambiarSesionExe } from "./exe/sesion-tablero.js";
import { NORA_BUBBLE_CFDI_PROMPT, renderNoraBubble, resolveNoraBubbleAction } from "./nora/nora-bubble.js";
import { anamPanelHTML, assistantCfdiNoticeHTML, renderFloatingAssistantPanel } from "./nora/assistant-panel.js";
import { requestCfdiPlanner } from "./cfdi/ai/planner-api.js";
import { reconciliationState, resetReconciliationWorkspace } from "./reconciliation/workspace.js";
import { journalState, resetJournalWorkspace } from "./journal/workspace.js";
import { accountMap } from "./journal/catalog.js";
import { diotState, resetDiotWorkspace } from "./diot/workspace.js";
import { ledgerState } from "./ledger/workspace.js";
import { workpapersState } from "./workpapers/workspace.js";
import { resetWorkpapersWorkspace } from "./workpapers/workspace.js";
import { resetMonitorWorkspace } from "./monitor/workspace.js";
import { clearAllMonitorSignals } from "./monitor/signals.js";
import { pagosTablaState, resetPagosTablaWorkspace } from "./pagos-tabla/workspace.js";
import { clearPagosTablaSession } from "./pagos-tabla/session-persistence.js";
import { ejecutarCreacionNora, tablasHibridoState, resetTablasHibridoWorkspace } from "./tablas-hibrido/workspace.js";
import { atenderCreacionFlotanteNora, esSuperficiePagosNora } from "./app/nora-flotante-creacion.js";
import { detectarCreacionNora } from "./tablas-hibrido/pagos/nora-creacion.js";
import { buildNoraPagosContext, contextoPagosVacio, esPreguntaAnomalia, esPreguntaLibroDiario, extraerPeriodoLibro, libroDiarioEnContexto } from "./tablas-hibrido/pagos/core/nora-context.js";
import { contextoArchivoNora } from "./tablas-hibrido/pagos/nora-archivos.js";
import { clearTablasHibridoSession } from "./tablas-hibrido/session-persistence.js";
import { clearPagosRemotoSession, resolverRfcPagos } from "./tablas-hibrido/pagos-borrador-remoto.js";
import { deleteToolState, getToolStateClient } from "./app/tool-state-store.js";
import { readToolsTheme, toggleToolsTheme } from "./app/tools-theme.js";
import { renderDownloadsSection } from "./downloads/downloads.js";
import { installButtonHTML, iosInstallHintHTML, isIOSDevice, registerServiceWorker, resolvePwaInstallState, shouldRegisterServiceWorker } from "./app/pwa.js";
import { comprobarVersionNueva, versionBannerHTML, VERSION_CHECK_INTERVAL_MS } from "./app/version-check.js";
import { renderToolFeatureSheet, renderToolTechSheet, renderToolsPanel } from "./tools/panel.js";
import { TOOL_AVAILABILITY, TOOL_DEFINITIONS, TOOL_FLOW_STEPS, formatToolCounts, nextToolInFlow, toolByDescriptionSlug } from "./tools/catalog.js";
import { closeToolsForms, loadProfileConnections, loadToolsWorkspace, openFiscalProfileForm, resetToolsWorkspace, saveFiscalProfile, toolsWorkspace } from "./tools/workspace.js";
import { downloadDocumentArtifact, processDocumentFile } from "./documents/client.js";
import { authInitErrorHTML, authState, currentUser, getAuthDestination, getAuthDestinationTarget, initializeAuthClient, isAuthCloseClick, renderAuthControls, renderRegistrationGate, renderEmailConfirmationGate, renderAuthPanel, resetPassword, retryAuthInit, updateAuthUser, updatePassword, signIn, signUp, signOut, syncAuthCaptchaWidgets } from "./auth/client.js";
import { verificarSesionViva } from "./auth/verificar-sesion.js";
import { captchaMarkup } from "./auth/captcha.js";
import { createIslandManager } from "./app/island-manager.js";
import { crearSincronizadorIslaHibrido } from "./app/sincronizar-isla-hibrido.js";
import { COOKIE_CONSENT_KEY, readCookieConsent, saveCookieConsent, saveContactMessage, TERMS_SECTIONS, COOKIE_SECTIONS, CONTACT_TOPICS } from "./legal/legal-pages.js";
import { createIslandRegistry } from "./app/island-registry.js";
import { skeletonCfdiResults, skeletonChatBubble, skeletonModuleList, skeletonProgress, skeletonStudyList, skeletonTable, skeletonTutorPanel } from "./skeleton.js";
import { initNoraDemoCaptions, initNoraMascots, noraDemoCaptionHTML, noraMascotHTML, playMascotVideoOnce, shouldAnimateMascot, syncMascotVideo } from "./mascot/nora-mascot.js";
import { cfdiReactionForAnalysis, isTransientMascotState, NORA_MASCOT_SETTLE_MS, noraReactionFor } from "./tutor/nora-reactions.js";
import { initToolImageIcons, initToolVideoIcons, toolAnimatedIconHTML } from "./landing/tool-icons.js";
import { brandLogoHTML, initBrandLogos } from "./brand/logo.js";
import { introVideoCardHTML, introVideoReopenButtonHTML, markIntroVideoSeen, resolveIntroVideoVisible } from "./assistant/intro-video.js";
import { initLandingBackground, landingBackgroundHTML } from "./landing/landing-bg.js";
import { cfdiDemoVideoHTML } from "./landing/cfdi-demo.js";
import { renderInterestForm } from "./landing/signup-form.js";
import { initPublicReveal } from "./landing/reveal.js";
import { initPromoVideo, promoVideoHTML } from "./landing/promo-video.js";
import { buildCfdiSourceSnapshot, CapabilityExpiredError, createSourceCapabilityBroker } from "./app/source-capabilities.js";

const app = document.querySelector("#app");
// PWA instalable: el evento beforeinstallprompt lo
// guarda main.js; la decisión vive en src/app/pwa.js (probada con tests).
let deferredInstallPrompt = null;
let pwaInstallAvailable = false;
let pwaIosHintVisible = false;
let lastPageTransitionKey = "";
const sourceCapabilityBroker = createSourceCapabilityBroker();
// Bloque 37: el proveedor de fuentes CFDI vive toda la sesión en `main.js`
// (antes lo registraba la isla CFDI y moría al desmontarla). Así la
// re-autorización desde otra herramienta funciona aunque el Analizador
// CFDI no esté montado: el análisis se restaura desde la sesión al
// arrancar y `getAnalysis()` lo devuelve en todas las herramientas.
sourceCapabilityBroker.registerSourceProvider("cfdi", ({ target, sourceIds }) => buildCfdiSourceSnapshot(cfdiState.analysis, target, { sourceIds }));
const reconciliationIslandRegistry = createIslandRegistry({ reconciliation: () => import("./reconciliation/island.js") });
let reconciliationIslandManager = null;
let reconciliationIslandHost = null;
let reconciliationIslandSyncId = 0;
const cfdiIslandRegistry = createIslandRegistry({ cfdi: () => import("./cfdi/island.js") });
let cfdiIslandManager = null;
let cfdiIslandHost = null;
let cfdiIslandSyncId = 0;
const journalIslandRegistry = createIslandRegistry({ journal: () => import("./journal/island.js") });
let journalIslandManager = null;
let journalIslandHost = null;
let journalIslandSyncId = 0;
const ledgerIslandRegistry = createIslandRegistry({ ledger: () => import("./ledger/island.js") });
let ledgerIslandManager = null;
let ledgerIslandHost = null;
let ledgerIslandSyncId = 0;
const diotIslandRegistry = createIslandRegistry({ diot: () => import("./diot/island.js") });
let diotIslandManager = null;
let diotIslandHost = null;
let diotIslandSyncId = 0;
const workpapersIslandRegistry = createIslandRegistry({ workpapers: () => import("./workpapers/island.js") });
let workpapersIslandManager = null;
let workpapersIslandHost = null;
let workpapersIslandSyncId = 0;
const monitorIslandRegistry = createIslandRegistry({ monitor: () => import("./monitor/island.js") });
let monitorIslandManager = null;
let monitorIslandHost = null;
let monitorIslandSyncId = 0;
const payrollIslandRegistry = createIslandRegistry({ payroll: () => import("./payroll/island.js") });
let payrollIslandManager = null;
let payrollIslandHost = null;
let payrollIslandSyncId = 0;
const pagosIslandRegistry = createIslandRegistry({ pagos: () => import("./pagos-tabla/island.js") });
const hibridoIslandRegistry = createIslandRegistry({ hibrido: () => import("./tablas-hibrido/island.js") });
let pagosIslandManager = null;
let pagosIslandHost = null;
let pagosIslandSyncId = 0;
const learningIslandRegistry = createIslandRegistry({
  course: () => import("./learn/island.js"),
  lab: () => import("./learn/island.js"),
  study: () => import("./learn/island.js"),
});
let learningIslandManager = null;
let learningIslandHost = null;
let learningIslandSyncId = 0;
let pendingJournalHandoff = null;
let pendingJournalBankHandoff = null;
let pendingDiotHandoff = null;
let pendingLedgerHandoff = null;
let pendingWorkpapersHandoff = null;

async function syncReconciliationIsland() {
  const syncId = ++reconciliationIslandSyncId;
  const host = app.querySelector("[data-reconciliation-island-host]");
  if (!host) {
    const previousManager = reconciliationIslandManager;
    reconciliationIslandManager = null;
    reconciliationIslandHost = null;
    if (previousManager) {
      await previousManager.clearSession("route-change");
      previousManager.dispose();
    }
    return;
  }
  if (reconciliationIslandManager && reconciliationIslandHost === host) return;
  const previousManager = reconciliationIslandManager;
  reconciliationIslandManager = null;
  reconciliationIslandHost = null;
  if (previousManager) {
    await previousManager.clearSession("host-replaced");
    previousManager.dispose();
  }
  if (syncId !== reconciliationIslandSyncId || !app.contains(host)) return;
  const manager = createIslandManager({
    host,
    registry: reconciliationIslandRegistry,
    initialSessionEpoch: 0,
    capabilitiesFor: () => ({
      getAnalysis: () => analisisCfdiVisible(),
      onHandoffSources: handleReconciliationSourceHandoff,
      registerSourceProvider: (owner, provider) => sourceCapabilityBroker.registerSourceProvider(owner, provider),
    }),
  });
  reconciliationIslandManager = manager;
  reconciliationIslandHost = host;
  try {
    await manager.navigate("reconciliation", { reason: "navigation" });
  } catch (error) {
    if (reconciliationIslandManager === manager) {
      reconciliationIslandManager = null;
      reconciliationIslandHost = null;
      host.innerHTML = `<p class="recon-error" role="alert">No se pudo montar la isla de Conciliación: ${escapeHtml(error?.message || "error de montaje")}</p>`;
      manager.dispose();
    }
  }
}

function handleCfdiAskNora(context, prompt) {
  state.openAssistant.returnSection = state.section;
  state.openAssistant.cfdiContext = context;
  state.openAssistant.draft = prompt;
  state.openAssistant.messages.push({ role: "assistant", text: "Preparé un resumen CFDI para esta consulta. No se ha enviado; revisa la pregunta y pulsa Enviar cuando decidas compartirlo con Nora." });
  state.openAssistant.messages = state.openAssistant.messages.slice(-20);
  // Bloque 37: la petición pendiente (pregunta + resumen CFDI) se
  // conserva en la sesión por si el usuario cambia de página.
  persistOpenAssistantDraft(prompt);
  // Bloque 56: el resumen se abre en el panel flotante, en el mismo
  // lugar, sin navegar a la página completa del Asistente.
  state.assistantPanel.open = true;
  render();
  app.querySelector("[data-floating-input]")?.focus({ preventScroll: true });
}

/** Guarda el borrador pendiente del Asistente de Nora en la sesión. */
function persistOpenAssistantDraft(draft = state.openAssistant.draft) {
  saveAssistantDraft(getSessionStorage(), {
    draft,
    returnSection: state.openAssistant.returnSection || "",
    cfdiContext: state.openAssistant.cfdiContext || null,
  }, { scope: readSessionScope(getSessionStorage()) });
}

/** Restaura el borrador pendiente del Asistente al arrancar la app. */
function restoreOpenAssistantDraft() {
  const restored = loadAssistantDraft(getSessionStorage(), { scope: readSessionScope(getSessionStorage()) });
  if (!restored) return;
  state.openAssistant.draft = restored.draft;
  state.openAssistant.returnSection = restored.returnSection || "";
  state.openAssistant.cfdiContext = restored.cfdiContext || null;
}

function createAiIdempotencyKey() {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (typeof uuid === "string" && uuid) return `ai_${uuid}`;
  return `ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 18)}`;
}

async function getAiRemoteCredentials() {
  const client = window.__contaiaAuth?.client;
  if (!client?.auth?.getSession) return { accessToken: "", idempotencyKey: createAiIdempotencyKey() };
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return {
    accessToken: typeof data?.session?.access_token === "string" ? data.session.access_token : "",
    idempotencyKey: createAiIdempotencyKey(),
  };
}

async function requestAuthenticatedCfdiPlanner(request, context) {
  const credentials = await getAiRemoteCredentials();
  return requestCfdiPlanner({ message: request.untrustedMessage, signal: context.signal, ...credentials });
}

function handleCfdiSourceHandoff(target) {
  if (!["diot", "journal", "ledger", "workpapers"].includes(target)) return;
  try {
    sourceCapabilityBroker.clear();
    pendingJournalHandoff = null;
    pendingJournalBankHandoff = null;
    pendingDiotHandoff = null;
    pendingLedgerHandoff = null;
    pendingWorkpapersHandoff = null;
    const lease = sourceCapabilityBroker.request({ owner: "cfdi", target, explicitUserAction: true, selection: "current-analysis" });
    if (target === "journal") {
      pendingJournalHandoff = lease;
    } else if (target === "ledger") {
      pendingLedgerHandoff = lease;
    } else if (target === "workpapers") {
      pendingWorkpapersHandoff = lease;
    } else {
      pendingDiotHandoff = lease;
    }
    state.section = target;
    render();
    document.querySelector("#contenido")?.focus({ preventScroll: true });
  } catch (error) {
    cfdiState.operationError = true;
    cfdiState.operationMessage = error instanceof CapabilityExpiredError
      ? "La capacidad de fuentes expiró. Mantén abierto este análisis y vuelve a pulsar la acción."
      : (error?.message || "No se pudo entregar el análisis a la herramienta destino.");
    if (state.section === "cfdi") render();
  }
}

// Bloque 37: re-autorización en un clic desde la herramienta destino.
// El lease caducó (30 s, un solo uso) o nunca se pidió: la herramienta
// muestra el análisis guardado y el usuario lo autoriza explícitamente.
// El lease se crea y se consume dentro de esta misma acción: un solo uso,
// ligado al análisis vigente, sin transferencia silenciosa y sin ceros.
// Si el análisis cambió desde que se emitió un lease anterior, ese lease
// sigue caducado y esta re-autorización explícita es la única vía.
function targetIslandManager(target) {
  return target === "journal" ? journalIslandManager
    : target === "ledger" ? ledgerIslandManager
      : target === "workpapers" ? workpapersIslandManager
        : target === "diot" ? diotIslandManager : null;
}

function deliverCfdiSnapshot(target, snapshot) {
  if (target === "journal") return acceptJournalCfdiHandoff(snapshot);
  if (target === "ledger") return acceptLedgerCfdiHandoff(snapshot);
  if (target === "workpapers") return acceptWorkpapersCfdiHandoff(snapshot);
  return acceptDiotCfdiHandoff(snapshot);
}

function setDestinationHandoffError(target, message) {
  if (target === "journal") journalState.error = message;
  else if (target === "diot") diotState.error = message;
  else if (target === "ledger") ledgerState.error = message;
  else if (target === "workpapers") workpapersState.notice = message;
}

function reauthorizeSavedAnalysis(target) {
  if (!["diot", "journal", "ledger", "workpapers"].includes(target)) return;
  try {
    sourceCapabilityBroker.clear();
    pendingJournalHandoff = null;
    pendingDiotHandoff = null;
    pendingLedgerHandoff = null;
    pendingWorkpapersHandoff = null;
    const lease = sourceCapabilityBroker.request({ owner: "cfdi", target, explicitUserAction: true, selection: "current-analysis" });
    const snapshot = sourceCapabilityBroker.consume(lease.token, { target, sessionEpoch: lease.sessionEpoch });
    if (!deliverCfdiSnapshot(target, snapshot)) throw new Error("La entrega CFDI no es válida para esta herramienta; selecciona las fuentes desde CFDI otra vez.");
    targetIslandManager(target)?.update();
  } catch (error) {
    setDestinationHandoffError(target, error instanceof CapabilityExpiredError
      ? "La capacidad de fuentes expiró. Vuelve al Analizador CFDI y pulsa la acción de nuevo."
      : (error?.message || "No se pudo reautorizar el análisis guardado."));
    targetIslandManager(target)?.update();
  }
}

function handleReconciliationSourceHandoff(sourceIds = null) {
  try {
    sourceCapabilityBroker.clear();
    pendingJournalHandoff = null;
    const lease = sourceCapabilityBroker.request({ owner: "reconciliation", target: "journal", sourceIds, explicitUserAction: true, selection: "analyzed-movements" });
    pendingJournalBankHandoff = lease;
    state.section = "journal";
    render();
    document.querySelector("#contenido")?.focus({ preventScroll: true });
  } catch (error) {
    const host = app.querySelector("[data-reconciliation-page]");
    const message = error instanceof CapabilityExpiredError ? "La selección bancaria expiró; vuelve a generar y entregar los movimientos." : (error?.message || "No se pudo entregar la selección bancaria.");
    if (host) {
      const notice = document.createElement("p");
      notice.className = "recon-error";
      notice.setAttribute("role", "alert");
      notice.textContent = message;
      host.prepend(notice);
    }
  }
}

async function syncCfdiIsland() {
  const syncId = ++cfdiIslandSyncId;
  const host = app.querySelector("[data-cfdi-island-host]");
  if (!host) {
    const previousManager = cfdiIslandManager;
    cfdiIslandManager = null;
    cfdiIslandHost = null;
    if (previousManager) {
      await previousManager.clearSession("route-change");
      previousManager.dispose();
    }
    return;
  }
  if (cfdiIslandManager && cfdiIslandHost === host) return;
  const previousManager = cfdiIslandManager;
  cfdiIslandManager = null;
  cfdiIslandHost = null;
  if (previousManager) {
    await previousManager.clearSession("host-replaced");
    previousManager.dispose();
  }
  if (syncId !== cfdiIslandSyncId || !app.contains(host)) return;
  const manager = createIslandManager({
    host,
    registry: cfdiIslandRegistry,
    initialSessionEpoch: 0,
    capabilitiesFor: () => ({
      onAskNora: handleCfdiAskNora,
      onHandoffSources: handleCfdiSourceHandoff,
      getAnalysis: () => analisisCfdiVisible(),
      onCfdiPlanner: requestAuthenticatedCfdiPlanner,
      registerSourceProvider: (owner, provider) => sourceCapabilityBroker.registerSourceProvider(owner, provider),
    }),
  });
  cfdiIslandManager = manager;
  cfdiIslandHost = host;
  try {
    await manager.navigate("cfdi", { reason: "navigation" });
  } catch (error) {
    if (cfdiIslandManager === manager) {
      cfdiIslandManager = null;
      cfdiIslandHost = null;
      host.innerHTML = `<p class="cfdi-error" role="alert">No se pudo montar la isla CFDI: ${escapeHtml(error?.message || "error de montaje")}</p>`;
      manager.dispose();
    }
  }
}

async function syncJournalIsland(mountAttempt = 0) {
  const syncId = ++journalIslandSyncId;
  const host = app.querySelector("[data-journal-island-host]");
  if (!host) {
    const previousManager = journalIslandManager;
    journalIslandManager = null;
    journalIslandHost = null;
    if (pendingJournalHandoff) {
      sourceCapabilityBroker.clear();
      pendingJournalHandoff = null;
    }
    if (pendingJournalBankHandoff) {
      sourceCapabilityBroker.clear();
      pendingJournalBankHandoff = null;
    }
    if (previousManager) {
      await previousManager.clearSession("route-change");
      previousManager.dispose();
    }
    return;
  }
  if (journalIslandManager && journalIslandHost === host) {
    // P0: una isla puede quedar marcada como montada con el host vacío
    // (una navegación sustituida tras pintar). Si no hay contenido, se
    // fuerza el remontaje en vez de dejar la página en blanco.
    if (host.querySelector("[data-journal-page]")) return;
    const staleManager = journalIslandManager;
    journalIslandManager = null;
    journalIslandHost = null;
    if (staleManager) {
      await staleManager.clearSession("host-replaced");
      staleManager.dispose();
    }
  }
  const previousManager = journalIslandManager;
  journalIslandManager = null;
  journalIslandHost = null;
  if (previousManager) {
    await previousManager.clearSession("host-replaced");
    previousManager.dispose();
  }
  if (syncId !== journalIslandSyncId || !app.contains(host)) return;
  const manager = createIslandManager({
    host,
    registry: journalIslandRegistry,
    initialSessionEpoch: 0,
    capabilitiesFor: () => ({
      onAssistantSend: (message) => { void sendJournalAssistantMessage(message); },
      onAssistantCancel: cancelJournalAssistant,
      getAnalysis: () => analisisCfdiVisible(),
      onUseSavedAnalysis: () => reauthorizeSavedAnalysis("journal"),
      // Punto 4: el perfil fiscal seleccionado en Herramientas (persistido
      // en la nube desde el PR #25) ata Pólizas a ese cliente y periodo.
      getFiscalProfile: () => {
        const profile = toolsWorkspace.profiles.find((item) => item.id === toolsWorkspace.selectedProfileId);
        return profile ? { id: profile.id, rfc: profile.rfc, name: profile.legal_name } : null;
      },
      consumeSourceHandoff: () => {
        const lease = pendingJournalHandoff;
        pendingJournalHandoff = null;
        if (!lease) return null;
        return sourceCapabilityBroker.consume(lease.token, { target: "journal", sessionEpoch: lease.sessionEpoch });
      },
      consumeBankHandoff: () => {
        const lease = pendingJournalBankHandoff;
        pendingJournalBankHandoff = null;
        if (!lease) return null;
        return sourceCapabilityBroker.consume(lease.token, { target: "journal", sessionEpoch: lease.sessionEpoch });
      },
    }),
  });
  journalIslandManager = manager;
  journalIslandHost = host;
  // Punto 4: si los perfiles aún no se cargaron, se cargan una vez y al
  // terminar se repinta la isla con el perfil seleccionado.
  if (!toolsWorkspace.loaded) {
    void loadToolsWorkspace().then(() => {
      if (journalIslandManager === manager) manager.update();
    });
  }
  try {
    await manager.navigate("journal", { reason: "navigation" });
    if (!manager.active || !host.querySelector("[data-journal-page]")) {
      // El montaje no dejó contenido visible: se reintenta una vez con
      // un gestor nuevo antes de mostrar el error.
      if (mountAttempt < 1) {
        journalIslandManager = null;
        journalIslandHost = null;
        await manager.clearSession("host-replaced");
        manager.dispose();
        return syncJournalIsland(mountAttempt + 1);
      }
      throw new Error("La isla de Pólizas no dejó contenido visible tras el montaje.");
    }
    if (manager.active.islandId === "journal") {
      manager.update();
    }
  } catch (error) {
    if (journalIslandManager === manager) {
      journalIslandManager = null;
      journalIslandHost = null;
      const currentHost = app.querySelector("[data-journal-island-host]");
      if (currentHost) {
        currentHost.innerHTML = `<div class="journal-mount-error" role="alert" data-journal-mount-error>
          <p class="eyebrow">PÓLIZAS CONTABLES SUGERIDAS</p>
          <h2>No se pudo abrir Pólizas</h2>
          <p>Algo falló al cargar esta herramienta. Tus datos no se tocaron: vuelve a intentarlo o regresa al centro de herramientas.</p>
          <p class="journal-mount-error-detail">${escapeHtml(error?.message || "error de montaje")}</p>
          <div class="journal-mount-error-actions">
            <button class="button button-primary" type="button" data-journal-mount-retry>Volver a intentarlo</button>
            <button class="button button-quiet" type="button" data-section="tools">Volver a Herramientas</button>
          </div>
        </div>`;
      }
      manager.dispose();
    }
  }
}

async function syncLedgerIsland() {
  const syncId = ++ledgerIslandSyncId;
  const host = app.querySelector("[data-ledger-island-host]");
  if (!host) {
    const previousManager = ledgerIslandManager;
    ledgerIslandManager = null;
    ledgerIslandHost = null;
    if (pendingLedgerHandoff) {
      sourceCapabilityBroker.clear();
      pendingLedgerHandoff = null;
    }
    if (previousManager) {
      await previousManager.clearSession("route-change");
      previousManager.dispose();
    }
    return;
  }
  if (ledgerIslandManager && ledgerIslandHost === host) return;
  const previousManager = ledgerIslandManager;
  ledgerIslandManager = null;
  ledgerIslandHost = null;
  if (previousManager) {
    await previousManager.clearSession("host-replaced");
    previousManager.dispose();
  }
  if (syncId !== ledgerIslandSyncId || !app.contains(host)) return;
  const manager = createIslandManager({
    host,
    registry: ledgerIslandRegistry,
    initialSessionEpoch: 0,
    capabilitiesFor: () => ({
      getAnalysis: () => analisisCfdiVisible(),
      onUseSavedAnalysis: () => reauthorizeSavedAnalysis("ledger"),
      consumeSourceHandoff: () => {
        const lease = pendingLedgerHandoff;
        pendingLedgerHandoff = null;
        if (!lease) return null;
        return sourceCapabilityBroker.consume(lease.token, { target: "ledger", sessionEpoch: lease.sessionEpoch });
      },
    }),
  });
  ledgerIslandManager = manager;
  ledgerIslandHost = host;
  try {
    await manager.navigate("ledger", { reason: "navigation" });
  } catch (error) {
    if (ledgerIslandManager === manager) {
      ledgerIslandManager = null;
      ledgerIslandHost = null;
      host.innerHTML = `<p class="journal-inline-error" role="alert">No se pudo montar la isla de Libro diario: ${escapeHtml(error?.message || "error de montaje")}</p>`;
      manager.dispose();
    }
  }
}

async function syncDiotIsland() {
  const syncId = ++diotIslandSyncId;
  const host = app.querySelector("[data-diot-island-host]");
  if (!host) {
    const previousManager = diotIslandManager;
    diotIslandManager = null;
    diotIslandHost = null;
    if (pendingDiotHandoff) {
      sourceCapabilityBroker.clear();
      pendingDiotHandoff = null;
    }
    if (previousManager) {
      await previousManager.clearSession("route-change");
      previousManager.dispose();
    }
    return;
  }
  if (diotIslandManager && diotIslandHost === host) return;
  const previousManager = diotIslandManager;
  diotIslandManager = null;
  diotIslandHost = null;
  if (previousManager) {
    await previousManager.clearSession("host-replaced");
    previousManager.dispose();
  }
  if (syncId !== diotIslandSyncId || !app.contains(host)) return;
  const manager = createIslandManager({
    host,
    registry: diotIslandRegistry,
    initialSessionEpoch: 0,
    capabilitiesFor: () => ({
      getAnalysis: () => analisisCfdiVisible(),
      onAssistantSend: (message) => { void sendDiotAssistantMessage(message); },
      onAssistantCancel: cancelDiotAssistant,
      onUseSavedAnalysis: () => reauthorizeSavedAnalysis("diot"),
      consumeCfdiHandoff: () => {
        const lease = pendingDiotHandoff;
        pendingDiotHandoff = null;
        if (!lease) return null;
        return sourceCapabilityBroker.consume(lease.token, { target: "diot", sessionEpoch: lease.sessionEpoch });
      },
    }),
  });
  diotIslandManager = manager;
  diotIslandHost = host;
  try {
    await manager.navigate("diot", { reason: "navigation" });
  } catch (error) {
    if (diotIslandManager === manager) {
      diotIslandManager = null;
      diotIslandHost = null;
      host.innerHTML = `<p class="diot-issue is-error" role="alert">No se pudo montar la isla DIOT: ${escapeHtml(error?.message || "error de montaje")}</p>`;
      manager.dispose();
    }
  }
}

async function syncWorkpapersIsland() {
  const syncId = ++workpapersIslandSyncId;
  const host = app.querySelector("[data-workpapers-island-host]");
  if (!host) {
    const previousManager = workpapersIslandManager;
    workpapersIslandManager = null;
    workpapersIslandHost = null;
    if (pendingWorkpapersHandoff) {
      sourceCapabilityBroker.clear();
      pendingWorkpapersHandoff = null;
    }
    if (previousManager) {
      await previousManager.clearSession("route-change");
      previousManager.dispose();
    }
    return;
  }
  if (workpapersIslandManager && workpapersIslandHost === host) return;
  const previousManager = workpapersIslandManager;
  workpapersIslandManager = null;
  workpapersIslandHost = null;
  if (previousManager) {
    await previousManager.clearSession("host-replaced");
    previousManager.dispose();
  }
  if (syncId !== workpapersIslandSyncId || !app.contains(host)) return;
  const manager = createIslandManager({
    host,
    registry: workpapersIslandRegistry,
    initialSessionEpoch: 0,
    capabilitiesFor: () => ({
      getAnalysis: () => analisisCfdiVisible(),
      onUseSavedAnalysis: () => reauthorizeSavedAnalysis("workpapers"),
      consumeSourceHandoff: () => {
        const lease = pendingWorkpapersHandoff;
        pendingWorkpapersHandoff = null;
        if (!lease) return null;
        return sourceCapabilityBroker.consume(lease.token, { target: "workpapers", sessionEpoch: lease.sessionEpoch });
      },
    }),
  });
  workpapersIslandManager = manager;
  workpapersIslandHost = host;
  try {
    await manager.navigate("workpapers", { reason: "navigation" });
  } catch (error) {
    if (workpapersIslandManager === manager) {
      workpapersIslandManager = null;
      workpapersIslandHost = null;
      host.innerHTML = `<p class="workpapers-notice" role="alert">No se pudo montar Papeles de trabajo: ${escapeHtml(error?.message || "error de montaje")}</p>`;
      manager.dispose();
    }
  }
}

function isLearningSection(section = state.section) {
  return ["course", "lab", "study"].includes(section);
}

async function syncMonitorIsland() {
  const syncId = ++monitorIslandSyncId;
  const host = app.querySelector("[data-monitor-island-host]");
  if (!host) {
    const previousManager = monitorIslandManager;
    monitorIslandManager = null;
    monitorIslandHost = null;
    if (previousManager) {
      await previousManager.clearSession("route-change");
      previousManager.dispose();
    }
    return;
  }
  if (monitorIslandManager && monitorIslandHost === host) return;
  const previousManager = monitorIslandManager;
  monitorIslandManager = null;
  monitorIslandHost = null;
  if (previousManager) {
    await previousManager.clearSession("host-replaced");
    previousManager.dispose();
  }
  if (syncId !== monitorIslandSyncId || !app.contains(host)) return;
  const manager = createIslandManager({
    host,
    registry: monitorIslandRegistry,
    initialSessionEpoch: 0,
    capabilitiesFor: () => ({}),
  });
  monitorIslandManager = manager;
  monitorIslandHost = host;
  try {
    await manager.navigate("monitor", { reason: "navigation" });
  } catch (error) {
    if (monitorIslandManager === manager) {
      monitorIslandManager = null;
      monitorIslandHost = null;
      host.innerHTML = `<p class="monitor-notice" role="alert">No se pudo montar el Monitor fiscal: ${escapeHtml(error?.message || "error de montaje")}</p>`;
      manager.dispose();
    }
  }
}

async function syncPayrollIsland() {
  const syncId = ++payrollIslandSyncId;
  const host = app.querySelector("[data-payroll-island-host]");
  if (!host) {
    const previousManager = payrollIslandManager;
    payrollIslandManager = null;
    payrollIslandHost = null;
    if (previousManager) {
      await previousManager.clearSession("route-change");
      previousManager.dispose();
    }
    return;
  }
  if (payrollIslandManager && payrollIslandHost === host) return;
  const previousManager = payrollIslandManager;
  payrollIslandManager = null;
  payrollIslandHost = null;
  if (previousManager) {
    await previousManager.clearSession("host-replaced");
    previousManager.dispose();
  }
  if (syncId !== payrollIslandSyncId || !app.contains(host)) return;
  const manager = createIslandManager({
    host,
    registry: payrollIslandRegistry,
    initialSessionEpoch: 0,
    capabilitiesFor: () => ({}),
  });
  payrollIslandManager = manager;
  payrollIslandHost = host;
  try {
    await manager.navigate("payroll", { reason: "navigation" });
  } catch (error) {
    if (payrollIslandManager === manager) {
      payrollIslandManager = null;
      payrollIslandHost = null;
      host.innerHTML = `<p class="payroll-issue is-error" role="alert">No se pudo montar Nómina: ${escapeHtml(error?.message || "error de montaje")}</p>`;
      manager.dispose();
    }
  }
}

async function syncPagosIsland() {
  const syncId = ++pagosIslandSyncId;
  const host = app.querySelector("[data-pagos-island-host]");
  if (!host) {
    const previousManager = pagosIslandManager;
    pagosIslandManager = null;
    pagosIslandHost = null;
    if (previousManager) {
      await previousManager.clearSession("route-change");
      previousManager.dispose();
    }
    return;
  }
  if (pagosIslandManager && pagosIslandHost === host) return;
  const previousManager = pagosIslandManager;
  pagosIslandManager = null;
  pagosIslandHost = null;
  if (previousManager) {
    await previousManager.clearSession("host-replaced");
    previousManager.dispose();
  }
  if (syncId !== pagosIslandSyncId || !app.contains(host)) return;
  const manager = createIslandManager({
    host,
    registry: pagosIslandRegistry,
    initialSessionEpoch: 0,
    capabilitiesFor: () => ({
      getAnalysis: () => analisisCfdiVisible(),
      onAssistantSend: (message) => { void sendPagosAssistantMessage(message); },
      onAssistantCancel: cancelPagosAssistant,
    }),
  });
  pagosIslandManager = manager;
  pagosIslandHost = host;
  try {
    await manager.navigate("pagos", { reason: "navigation" });
  } catch (error) {
    if (pagosIslandManager === manager) {
      pagosIslandManager = null;
      pagosIslandHost = null;
      host.innerHTML = `<p class="pagos-tabla-issue is-error" role="alert">No se pudo montar Tablas de complementos de pago: ${escapeHtml(error?.message || "error de montaje")}</p>`;
      manager.dispose();
    }
  }
}

// Reparación P (P1) — La sincronización vive en
// src/app/sincronizar-isla-hibrido.js, testeable con los módulos reales
// (main.js no es importable en Node: ejecuta render() a nivel superior).
// Aquí solo quedan las dependencias de la app y los envoltorios con los
// mismos nombres; los puntos de llamada no cambian.
const sincronizadorHibrido = crearSincronizadorIslaHibrido({
  consultarHost: () => document.querySelector("[data-hibrido-island-host]"),
  seccion: () => state.section,
  crearGestor: (host) => {
    const accountLabel = (accountId) => {
      const account = accountMap(journalState.catalog).get(accountId);
      return account ? `${account.codeText} · ${account.name}` : accountId;
    };
    return createIslandManager({
    host,
    registry: hibridoIslandRegistry,
    session: {
      storage: getSessionStorage(),
      hasSession: Boolean(state.session),
    },
    // La clave es capabilitiesFor (función): el IslandManager solo lee
    // esa clave; una capabilities: suelta se ignora en silencio y la isla
    // monta sin perfiles ni selección (fallo del Paso 8: el Creador se
    // quedaba en "Sin perfil fiscal" aunque Herramientas marcara el
    // perfil seleccionado). Todas las demás islas usan capabilitiesFor.
    capabilitiesFor: () => ({
      getAnalysis: () => analisisCfdiVisible(),
      getJournalDrafts: () => journalState.drafts,
      getLedgerEntries: () => ledgerState.savedEntries,
      getReconciliationResults: () => reconciliationState.results,
      getFiscalProfiles: () => toolsWorkspace.profiles.map((profile) => ({
        id: profile.id,
        name: profile.legal_name,
        rfc: profile.rfc,
        regimen: profile.tax_regime,
      })),
      getSelectedProfileId: () => toolsWorkspace.selectedProfileId,
      // Reparación C (Paso 8, "Usuario: pendiente"): la identidad del
      // usuario dueño para el breadcrumb de Pagos (Usuario > RFC >
      // Sesión). Es el mismo usuario de Supabase Auth que muestra la
      // cabecera; sin esta capacidad la isla nunca recibía ctx.usuario
      // y el nivel quedaba pendiente para siempre, con Detalle,
      // Resumen y Registro vacíos aunque hubiera una carga lista.
      getCurrentUser: () => currentUser(),
      getAccountLabel: accountLabel,
      // G1 — El modelo de IA configurado para la opción IA del panel
      // de Nora: el proveedor remoto que usaría onAssistantSend (el
      // elegido o el de por defecto), sin el proveedor local. Sin
      // remoto, null: la opción IA no etiqueta ningún modelo. La
      // etiqueta se lee de la config en vivo (/api/tutor/config),
      // nunca inventada.
      getTutorIa: () => {
        const id = state.tutor.provider || state.tutor.defaultProvider;
        const provider = Array.isArray(state.tutor.providers)
          ? state.tutor.providers.find((item) => item?.id === id)
          : null;
        if (!provider || provider.id === LOCAL_PROVIDER.id) return null;
        return {
          proveedor: provider.label || provider.id,
          modelo: typeof provider.model === "string" ? provider.model : "",
          estado: typeof provider.approvalStatus === "string" ? provider.approvalStatus : "",
        };
      },
      onAssistantSend: (message) => {
        void sendHibridoAssistantMessage(message);
      },
      onAssistantCancel: cancelHibridoAssistant,
      // Añadir perfil desde dentro de la isla: abre el formulario fiscal
      // de Herramientas (la creación y el guardado ya existen ahí). Al
      // cambiar de sección, syncHibridoIsland destruye la isla y hace
      // flush del borrador, así que no se pierde lo hecho.
      onAddFiscalProfile: () => {
        state.section = "tools";
        state.toolsNotice = "";
        openFiscalProfileForm();
        render();
        if (!toolsWorkspace.loaded) void loadToolsWorkspace();
        app.querySelector("[data-tools-profile-form] [name='legal_name']")?.focus({ preventScroll: true });
      },
      // Elegir el cliente en la isla es elegir el perfil fiscal global:
      // se persiste en la nube y lo siguen las demás herramientas.
      onSelectFiscalProfile: (id) => {
        void loadProfileConnections(id);
      },
      // Fase 6, Paso 6 — Token de Supabase Auth para que el Creador
      // llame a /api/pagos/borrador (migración de borradores al
      // abrir y autoguardado al cambiar de cliente). Sin sesión, ""
      // y el Creador espera sin llamar a la ruta.
      getAccessToken: async () => {
        try {
          return (await getAiRemoteCredentials()).accessToken || "";
        } catch {
          return "";
        }
      },
    }),
    });
  },
  perfilesCargados: () => toolsWorkspace.loaded,
  cargarPerfiles: loadToolsWorkspace,
  alFallarMontaje: (host, error) => {
    host.innerHTML = `<p class="th-issue is-error" role="alert">No se pudo montar Creador de tablas híbrido: ${escapeHtml(error?.message || "error de montaje")}</p>`;
  },
  repintar: render,
});

async function syncHibridoIsland() {
  return sincronizadorHibrido.sincronizar();
}

function renderLearningIslandContent() {
  if (state.section === "course") return renderCourse();
  if (state.section === "study") return renderStudy();
  const exercise = exercises.find((item) => item.id === state.current);
  return exercise ? renderExercise(exercise) : renderHome();
}

function resetLearningEphemeral() {
  state.glossary = null;
  state.glossaryOpen = false;
  state.demoModuleId = null;
  state.openCourseModuleId = null;
  state.studyQuery = "";
  state.studyKind = "all";
  state.studyVisibleCount = 60;
  state.studySelectedId = "";
  state.studyDraftNote = "";
}

async function syncLearningIsland() {
  const syncId = ++learningIslandSyncId;
  const host = app.querySelector("[data-learning-island-host]");
  if (!host) {
    const previousManager = learningIslandManager;
    learningIslandManager = null;
    learningIslandHost = null;
    if (previousManager) {
      await previousManager.clearSession("route-change");
      previousManager.dispose();
    }
    return;
  }
  if (learningIslandManager && learningIslandHost === host) return;
  // Bloque 56: el desmontaje de la isla destruye su HTML; el vídeo de
  // Anam se guarda y se re-ancla tras el nuevo montaje para no perder
  // la sesión en vivo.
  if (["live", "connecting"].includes(state.anam.status)) {
    const video = app.querySelector("[data-learning-island-host] [data-anam-video]");
    if (video) { preservedAnamVideo = video; video.remove(); }
  }
  const previousManager = learningIslandManager;
  learningIslandManager = null;
  learningIslandHost = null;
  if (previousManager) {
    await previousManager.clearSession("host-replaced");
    previousManager.dispose();
  }
  if (syncId !== learningIslandSyncId || !app.contains(host) || !isLearningSection()) return;
  const manager = createIslandManager({
    host,
    registry: learningIslandRegistry,
    initialSessionEpoch: 0,
    capabilitiesFor: () => ({
      renderContent: renderLearningIslandContent,
      onEvent: (type, event) => handleLearningEvent(type, event),
      onDestroy: resetLearningEphemeral,
    }),
  });
  learningIslandManager = manager;
  learningIslandHost = host;
  try {
    await manager.navigate(state.section, { reason: "navigation" });
    attachPreservedAnamVideo();
  } catch (error) {
    if (learningIslandManager === manager) {
      learningIslandManager = null;
      learningIslandHost = null;
      host.innerHTML = `<p class="progress-storage-note" role="alert">No se pudo montar la isla educativa: ${escapeHtml(error?.message || "error de montaje")}</p>`;
      manager.dispose();
    }
  }
}
const state = {
  exeSesion: null, // .exe Fase 3: sesión activa (Contador > RFC > Sesión); null en la web.
  section: "course",
  current: "home",
  toolsNotice: "",
  attempted: new Set(),
  completed: new Set(),
  revealed: new Set(),
  hints: new Set(),
  answers: new Map(),
  selections: new Map(),
  feedback: new Map(),
  tutor: {
    messages: [{ role: "assistant", text: "Hola, soy Nora. Te acompañaré desde los primeros conceptos hasta el proyecto final. ¿Qué te gustaría entender hoy?" }],
    collapsed: true, voiceEnabled: false, avatarState: "idle", providers: [], defaultProvider: "", provider: "",
    lastMode: "", lastFallback: false,
    configState: "loading", configError: "", pending: false, abortController: null,
    panelWidth: 430, panelHeight: 610, documentText: "", documentName: "", documentFile: null, documentTruncated: false,
    documentPageCount: null, documentError: "", documentLoading: false,
  },
  openAssistant: {
    messages: [{ role: "assistant", text: "Hola, soy Nora. Podemos repasar conceptos, explorar un procedimiento o razonar sobre una situación de tu entorno. Cuéntame qué necesitas; mi base es México y, si la duda es fiscal o normativa, dime el ejercicio o periodo." }],
    pending: false, abortController: null, documentText: "", documentName: "", documentFile: null, documentTruncated: false,
    documentPageCount: null, documentError: "", documentLoading: false, cfdiContext: null, draft: "", returnSection: "",
    // Bloque 33: reapertura bajo demanda del vídeo de presentación. Es
    // transitoria (se resetea al salir de la sección); la marca persistente
    // de "ya visto" vive en localStorage, no aquí.
    introVideoReopened: false,
  },
  // Bloque 56: panel flotante del Asistente. Vive en la cáscara (fuera
  // del contenido de cada vista) para sobrevivir a la navegación dentro
  // de la app; se cierra al entrar en la página completa del Asistente.
  assistantPanel: { open: false },
  // Reparación N2 (AV 141): la página puede haber cargado antes de un
  // despliegue y seguir corriendo código viejo (la SPA no vuelve a
  // pedir los módulos). Cuando el chequeo de versión detecta una más
  // nueva, este aviso ofrece recargar; no se recarga solo para no
  // perder ediciones en memoria.
  versionNueva: false,
  anam: { status: "idle", error: "", activity: "", client: null, abortController: null, lastUserMessageId: "", pendingTranscript: "" },
  activeModuleId: "modulo-01",
  coursePhaseIndex: 0,
  highestUnlockedPhase: 0,
  practiceStepIndex: 0,
  // Bloque B (38): huellas escritas y preguntas abiertas de las clases
  // (solo sesión) y las elecciones en memoria de la micro-acción del
  // concepto y del error productivo.
  classroomFootprints: {},
  classroomConceptChoice: null,
  classroomErrorChoice: null,
  // Bloque D (40): portada por actos y reentrada — la última acción
  // guardada del progreso (solo memoria en la sesión) y si la pantalla
  // de reentrada ya se descartó en esta vista.
  progressUpdatedAt: "",
  classroomReentryDismissed: false,
  // Aula (diseño Coursera): lección activa, pestaña, video, recorrido de
  // instrucciones y laboratorio. Las lecciones, notas y textos del laboratorio
  // se guardan solo en este dispositivo (véase la restauración más abajo).
  classroomLessonId: "modulo-01-apertura",
  classroomTab: "transcripcion",
  classroomWsSection: "instructions",
  classroomVideoOpen: false,
  classroomInsElapsed: 0,
  classroomInsPlaying: false,
  classroomInsFinished: false,
  classroomDone: {},
  classroomNotes: {},
  classroomLabText: {},
  classroomLabReview: null,
  classroomNoraGreetedModule: "",
  onboardingLevel: "",
  onboardingDraft: "",
  demoModuleId: null,
  glossary: null,
  glossaryOpen: false,
  studyDb: null,
  studyDbLoading: false,
  progressLoading: false,
  studyItems: [],
  studyNotes: [],
  studyQuery: "",
  studyKind: "all",
  studyVisibleCount: 60,
  studySelectedId: "",
  studyDraftNote: "",
  studyDbWarning: "",
  openCourseModuleId: null,
};

let progressStorage = null;
try { progressStorage = window.localStorage; } catch { /* El navegador puede bloquear el almacenamiento local. */ }
// Bloque 37: el ámbito activo arranca del valor guardado en la
// sesión (el usuario de la carga anterior), no de "anonymous": una
// recarga con el mismo usuario no es un cambio de usuario.
let activeStorageScope = readSessionScope(getSessionStorage());
const VIEW_STATE_KEY = "active-view.v1";
const RESTORABLE_SECTIONS = new Set(["course", "lab", "study", "advisor", "cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor", "pagos", "hibrido", "tools", "downloads"]);
const VIEW_HASHES = new Map([
  ["course", "clases"], ["lab", "practicas"], ["study", "estudio"], ["advisor", "nora"],
  ["cfdi", "cfdi"], ["reconciliation", "conciliacion"], ["journal", "polizas"], ["ledger", "libro-diario"],
  ["diot", "diot"], ["workpapers", "papeles-trabajo"], ["monitor", "monitor"], ["payroll", "nomina"], ["pagos", "tablas-pagos"], ["hibrido", "tablas-hibrido"], ["tools", "herramientas"],
  ["downloads", "descargas"],
]);
const SECTION_BY_VIEW_HASH = new Map([...VIEW_HASHES].map(([section, hash]) => [hash, section]));
let accountProgressReady = false;
let accountProgressQueue = Promise.resolve();
let pendingAnonymousProgress = null;
const scopedStorage = {
  getItem(key) { return progressStorage?.getItem(`contaia.session.${activeStorageScope}.${key}`) ?? null; },
  setItem(key, value) { progressStorage?.setItem(`contaia.session.${activeStorageScope}.${key}`, value); },
};

function viewStorage(scope = activeStorageScope) {
  return {
    getItem(key) { return progressStorage?.getItem(`contaia.session.${scope}.${key}`) ?? null; },
    setItem(key, value) { progressStorage?.setItem(`contaia.session.${scope}.${key}`, value); },
  };
}

function restoreViewState(scope = activeStorageScope) {
  try {
    const raw = viewStorage(scope).getItem(VIEW_STATE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved || !RESTORABLE_SECTIONS.has(saved.section)) return false;
    state.section = saved.section;
    state.current = typeof saved.current === "string" && (saved.current === "home" || exercises.some(({ id }) => id === saved.current))
      ? saved.current
      : "home";
    return true;
  } catch { return false; }
}

function restoreViewFromUrl() {
  if (location.pathname !== "/") return false;
  const hash = decodeURIComponent(location.hash.replace(/^#/, "")).trim().toLowerCase();
  const section = SECTION_BY_VIEW_HASH.get(hash);
  if (!section) return false;
  state.section = section;
  if (section !== "lab") state.current = "home";
  return true;
}

function persistViewInUrl() {
  if (!currentUser() || location.pathname !== "/" || getAuthDestination()) return;
  const hash = VIEW_HASHES.get(state.section);
  if (!hash) return;
  const nextUrl = `${location.pathname}${location.search}#${hash}`;
  if (`${location.pathname}${location.search}${location.hash}` !== nextUrl) window.history.replaceState(null, "", nextUrl);
}

function persistViewState() {
  try {
    viewStorage().setItem(VIEW_STATE_KEY, JSON.stringify({ section: state.section, current: state.current, updatedAt: new Date().toISOString() }));
  } catch { /* La vista se conserva durante la sesión aunque el almacenamiento esté bloqueado. */ }
}

restoreViewState("anonymous");
restoreViewFromUrl();
// Bloque 37: análisis CFDI guardado y borrador pendiente del
// Asistente. Ambos leen el ámbito ya guardado en la clave de sesión
// (el usuario de la carga anterior de esta pestaña); el arranque no
// escribe "anonymous", porque eso haría que la restauración no
// encontrara nada y que el evento de autenticación lo tomara por un
// cambio de usuario. El análisis restaurado queda en `cfdiState` para
// que `getAnalysis()` lo devuelva en todas las herramientas.
restoreCfdiSessionAnalysis();
restoreOpenAssistantDraft();
const restoredProgress = loadProgress(scopedStorage);
state.completedModules = new Set(restoredProgress.completedModules);
state.completed = new Set(restoredProgress.completedExercises);
const nextIncompleteModule = courseModules.find(({ id }) => !state.completedModules.has(id));
state.activeModuleId = restoredProgress.activeModuleId || nextIncompleteModule?.id || courseModules.at(-1)?.id || state.activeModuleId;
state.coursePhaseIndex = restoredProgress.coursePhaseIndex;
state.highestUnlockedPhase = restoredProgress.highestUnlockedPhase;
state.practiceStepIndex = restoredProgress.practiceStepIndex;
// Bloque D (40): la última acción guardada decide si al volver se
// muestra la pantalla de reentrada.
state.progressUpdatedAt = restoredProgress.updatedAt || "";
// Bloque B (38): las huellas de la sesión se restauran con el mismo
// ámbito que el análisis CFDI (Bloque 37).
state.classroomFootprints = loadClassroomFootprints(getSessionStorage(), { scope: activeStorageScope }) || {};
state.storageWarning = progressStorage ? "" : "El navegador no permite guardar el progreso; esta sesión seguirá en memoria.";
// Aula: lecciones completadas, notas por lección y textos del laboratorio.
// Se guardan aparte del progreso del curso, solo en este dispositivo.
const CLASSROOM_LESSONS_KEY = "contaia.classroom.lessons.v1";
const CLASSROOM_NOTES_KEY = "contaia.classroom.notes.v1";
const CLASSROOM_LAB_KEY = "contaia.classroom.lab.v1";
function readClassroomStore(key) {
  try {
    const parsed = JSON.parse(scopedStorage.getItem(key) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}
function writeClassroomStore(key, value) {
  try { scopedStorage.setItem(key, JSON.stringify(value)); } catch { /* Solo en memoria si el almacenamiento falla. */ }
}
{
  const knownLessons = new Set(flattenClassroomLessons(courseModules, exercises).map(({ lesson }) => lesson.id));
  const cleanIds = (store) => Object.fromEntries(Object.entries(store).filter(([id, value]) => knownLessons.has(id) && value));
  const cleanText = (store) => Object.fromEntries(Object.entries(store).filter(([, value]) => typeof value === "string"));
  state.classroomDone = cleanIds(readClassroomStore(CLASSROOM_LESSONS_KEY));
  state.classroomNotes = cleanText(readClassroomStore(CLASSROOM_NOTES_KEY));
  state.classroomLabText = Object.fromEntries(Object.entries(readClassroomStore(CLASSROOM_LAB_KEY)).filter(([id, value]) => courseModules.some((module) => module.id === id) && typeof value === "string"));
}
function saveClassroomLessons() { writeClassroomStore(CLASSROOM_LESSONS_KEY, state.classroomDone); }
function saveClassroomNotes() { writeClassroomStore(CLASSROOM_NOTES_KEY, state.classroomNotes); }
function saveClassroomLab() { writeClassroomStore(CLASSROOM_LAB_KEY, state.classroomLabText); }
try {
  state.onboardingLevel = scopedStorage.getItem("contaia.onboarding.v1") || "";
  state.onboardingDraft = state.onboardingLevel;
} catch { /* El diagnóstico se puede repetir sin almacenamiento. */ }

function persistProgress() {
  const snapshot = {
    completedModules: [...state.completedModules],
    completedExercises: [...state.completed],
    activeModuleId: state.activeModuleId,
    coursePhaseIndex: state.coursePhaseIndex,
    highestUnlockedPhase: state.highestUnlockedPhase,
    practiceStepIndex: state.practiceStepIndex,
    updatedAt: new Date().toISOString(),
    // F-01: las lecciones del aula hechas también se guardan en la cuenta.
    classroomLessons: Object.keys(state.classroomDone).filter((id) => state.classroomDone[id]),
  };
  const saved = saveProgress(snapshot, scopedStorage);
  state.progressUpdatedAt = snapshot.updatedAt;
  state.storageWarning = saved ? "" : "No se pudo guardar el progreso local; podrás continuar en memoria durante esta sesión.";
  if (saved && accountProgressReady) {
    const client = window.__contaiaAuth?.client;
    const userId = currentUser()?.id;
    accountProgressQueue = accountProgressQueue
      .catch(() => {})
      .then(() => {
        if (!accountProgressReady || currentUser()?.id !== userId) return null;
        return upsertAccountProgress(client, normalizeProgress(snapshot));
      })
      .catch(() => { state.storageWarning = "El progreso quedó guardado localmente, pero no se pudo sincronizar con tu cuenta."; });
  }
  return saved;
}

function applyProgress(progress) {
  const restored = normalizeProgress(progress);
  state.completedModules = new Set(restored.completedModules);
  state.completed = new Set(restored.completedExercises);
  state.progressUpdatedAt = restored.updatedAt || state.progressUpdatedAt || "";
  const nextIncompleteModule = courseModules.find(({ id }) => !state.completedModules.has(id));
  state.activeModuleId = restored.activeModuleId || nextIncompleteModule?.id || courseModules.at(-1)?.id || state.activeModuleId;
  state.coursePhaseIndex = restored.coursePhaseIndex;
  state.highestUnlockedPhase = restored.highestUnlockedPhase;
  state.practiceStepIndex = restored.practiceStepIndex;
  // F-01: las lecciones del aula hechas también se restauran desde la
  // cuenta. `null` significa "sin información" (snapshot anterior al
  // cambio): en ese caso se conservan las lecciones guardadas en este
  // dispositivo. Las notas y los textos del laboratorio no se sincronizan.
  if (restored.classroomLessons !== null) {
    const knownLessons = new Set(flattenClassroomLessons(courseModules, exercises).map(({ lesson }) => lesson.id));
    state.classroomDone = Object.fromEntries(restored.classroomLessons.filter((id) => knownLessons.has(id)).map((id) => [id, true]));
    saveClassroomLessons();
  }
  return restored;
}

async function synchronizeAccountProgress() {
  const client = window.__contaiaAuth?.client;
  if (!client || !currentUser()) return;
  state.progressLoading = true;
  render();
  const local = loadProgress(scopedStorage);
  const anonymous = pendingAnonymousProgress;
  pendingAnonymousProgress = null;
  const localCandidate = anonymous && !local.updatedAt ? anonymous : chooseNewestProgress(local, anonymous).progress;
  try {
    const remote = await fetchAccountProgress(client);
    const selection = chooseNewestProgress(localCandidate, remote);
    const chosen = selection.progress;
    applyProgress(chosen);
    saveProgress(chosen, scopedStorage);
    if (!remote || selection.source === "local") await upsertAccountProgress(client, chosen);
    accountProgressReady = true;
    state.progressLoading = false;
    if (isLearningSection()) refreshLearningIsland();
  } catch {
    applyProgress(localCandidate);
    accountProgressReady = true;
    state.storageWarning = "Progreso local activo; no se pudo conectar con la sincronización de la cuenta.";
    state.progressLoading = false;
    if (isLearningSection()) refreshLearningIsland();
  }
}

function clearLearningProgress() {
  state.completedModules.clear();
  state.completed.clear();
  state.classroomDone = {};
  state.classroomNotes = {};
  state.classroomLabText = {};
  state.classroomLabReview = null;
  state.classroomLessonId = "modulo-01-apertura";
  state.classroomTab = "transcripcion";
  state.classroomVideoOpen = false;
  state.classroomInsElapsed = 0;
  state.classroomInsPlaying = false;
  state.classroomInsFinished = false;
  stopClassroomInsTimer();
  saveClassroomLessons();
  saveClassroomNotes();
  saveClassroomLab();
  state.activeModuleId = courseModules[0]?.id || "modulo-01";
  state.coursePhaseIndex = 0;
  state.highestUnlockedPhase = 0;
  state.practiceStepIndex = 0;
  // Bloque B (38): borrar el avance local también borra las huellas de
  // la sesión; la próxima clase vuelve a empezar sin retoma.
  clearClassroomFootprints(getSessionStorage());
  state.classroomFootprints = {};
  state.classroomConceptChoice = null;
  state.classroomErrorChoice = null;
  // Bloque D (40): sin avance no hay reentrada que mostrar.
  state.progressUpdatedAt = "";
  state.classroomReentryDismissed = false;
  state.attempted.clear();
  state.hints.clear();
  state.revealed.clear();
  state.answers.clear();
  state.selections.clear();
  state.feedback.clear();
  persistProgress();
  resetTutor();
}

function persistOnboarding() {
  state.onboardingLevel = state.onboardingDraft;
  try { scopedStorage.setItem("contaia.onboarding.v1", state.onboardingLevel); } catch { /* El diagnóstico se puede repetir sin almacenamiento. */ }
}

let studyDbPromise = null;

async function initializeStudyDatabase() {
  if (state.studyDb) return state.studyDb;
  if (studyDbPromise) return studyDbPromise;
  studyDbPromise = (async () => {
    state.studyDbLoading = true;
    try {
      // Lazy-load: knowledge-data.js solo se descarga al abrir Estudio.
      const { KNOWLEDGE_ITEMS } = await import("./knowledge-data.js");
      state.studyDb = await openStudyDatabase({ modules: courseModules, exercises, glossary: GLOSSARY, knowledge: KNOWLEDGE_ITEMS });
      state.studyItems = await state.studyDb.listItems();
      state.studyNotes = await state.studyDb.listNotes();
      state.studyDbWarning = state.studyDb.persistent
        ? ""
        : "Este navegador no ofrece IndexedDB; la base seguirá disponible solo durante esta sesión.";
    } catch {
      state.studyDbWarning = "No se pudo abrir la base de estudio. Puedes seguir usando el curso y el laboratorio.";
    } finally {
      state.studyDbLoading = false;
    }
    if (state.section === "study") refreshLearningIsland();
    return state.studyDb;
  })();
  return studyDbPromise;
}

function selectedStudyNote(itemId) {
  return state.studyNotes.find((note) => note.itemId === itemId) ?? null;
}

async function downloadStudyDatabase() {
  if (!state.studyDb) return;
  const data = await state.studyDb.exportData();
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `base-estudio-contaia-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function downloadPortfolio() {
  const markdown = createPortfolioMarkdown({
    completedModules: [...state.completedModules],
    completedExercises: [...state.completed],
  }, courseModules, exercises, new Date());
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `portafolio-contaia-${new Date().toISOString().slice(0, 10)}.md`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));
const UI_ICON_PATHS = Object.freeze({
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5M9 21v-6h6v6"/>',
  book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 4.5v17M8 6h8M8 10h8"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  nora: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0M8 3l-2-2M16 3l2-2"/>',
  chevron: '<path d="m7 9 5 5 5-5"/>',
  arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  file: '<path d="M6 2h8l4 4v16H6z"/><path d="M14 2v5h5M9 12h6M9 16h6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-4L4 9M4 5v4h4M4 13a8 8 0 0 0 14 4l2-2M20 19v-4h-4"/>',
  send: '<path d="m21 3-7.5 18-3.5-7-7-3.5zM21 3 10 14"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
});
function uiIcon(name, label = "") {
  const path = UI_ICON_PATHS[name] || UI_ICON_PATHS.grid;
  return `<svg class="ui-icon ui-icon-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="${label ? "false" : "true"}"${label ? ` role="img" aria-label="${escapeHtml(label)}"` : ""}>${path}</svg>`;
}

function resetTutor() {
  state.tutor.abortController?.abort();
  tutorSpeaker.stop();
  state.tutor.pending = false;
  state.tutor.avatarState = "idle";
  clearMascotSettleTimer();
}

// Reacciones de Nora (Bloque 19, modo híbrido). Una reacción transitoria
// (saludo, explicación, celebración, atención, revisión) vuelve sola a
// reposo tras el gesto; "thinking" y "listening" no: duran lo que tarde
// el tutor o lo que dure la escritura/procesado.
let mascotSettleTimer = null;
function clearMascotSettleTimer() {
  if (mascotSettleTimer !== null) { clearTimeout(mascotSettleTimer); mascotSettleTimer = null; }
}
function scheduleMascotSettle() {
  clearMascotSettleTimer();
  mascotSettleTimer = setTimeout(() => {
    mascotSettleTimer = null;
    if (!isTransientMascotState(state.tutor.avatarState)) return;
    if (state.tutor.pending) return;
    if (state.anam.status === "live") return;
    // Con la voz activada, el final de la narración ya devuelve a reposo.
    if (tutorSpeaker.enabled && state.tutor.avatarState === "explaining") return;
    state.tutor.avatarState = "idle";
    refreshTutorPanel();
  }, NORA_MASCOT_SETTLE_MS);
}

// Anam en vivo: que el avatar diga una frase corta de plantilla local.
// No habla si el tutor está respondiendo (el audio en vivo ya es suyo) ni
// si no está conectado. Devuelve si llegó a hablar.
async function speakAnamPhrase(text, activity = "") {
  const client = state.anam.status === "live" ? state.anam.client : null;
  if (!client || tutorBusy()) return false;
  try {
    const stream = client.createTalkMessageStream?.();
    if (!stream) return false;
    await stream.streamMessageChunk(text, true);
    return true;
  } catch {
    return false;
  } finally {
    if (state.anam.status === "live" && activity && state.anam.activity === activity) {
      state.anam.activity = "";
      refreshTutorPanel();
    }
  }
}

// Gesto único en la tarjeta de Nora del analizador CFDI (la tarjeta solo
// existe cuando hay un resultado). Se pone una sola vez sobre el DOM ya
// renderizado; la clase se quita al terminar la animación para que un
// re-render posterior no la repita.
function animateCfdiNoraCard(mascotState) {
  const gesture = mascotState === "celebrating" ? "celebrating" : mascotState === "attention" ? "attention" : "";
  if (!gesture) return;
  const avatar = app.querySelector(".cfdi-nora-handoff .nora-context-avatar");
  if (!avatar) return;
  const className = `nora-context-avatar--${gesture}`;
  avatar.classList.add(className);
  avatar.addEventListener("animationend", () => avatar.classList.remove(className), { once: true });
}

// Dispara una reacción de Nora (tabla en src/tutor/nora-reactions.js).
// - Anam en vivo: la mascota está oculta; el avatar habla la frase local
//   y marca la actividad. La mascota no cambia de estado.
// - Mascota: cambia el estado del avatar y programa el regreso a reposo
//   si la reacción es transitoria. En el analizador, el gesto también se
//   ve en la tarjeta de Nora (una vez, tras el re-render de la isla).
function triggerNoraReaction(eventId) {
  const reaction = noraReactionFor(eventId);
  if (!reaction) return;
  if (state.anam.status === "live") {
    if (reaction.anamActivity) {
      state.anam.activity = reaction.anamActivity;
      refreshTutorPanel();
    }
    if (reaction.anamPhrase) void speakAnamPhrase(reaction.anamPhrase, reaction.anamActivity || "");
    return;
  }
  if (!reaction.mascotState) return;
  state.tutor.avatarState = reaction.mascotState;
  clearMascotSettleTimer();
  refreshTutorPanel();
  if (isTransientMascotState(reaction.mascotState)) scheduleMascotSettle();
  if (eventId === "analysis-clean" || eventId === "analysis-alerts") {
    queueMicrotask(() => animateCfdiNoraCard(reaction.mascotState));
  }
}

// Reacciones del analizador CFDI (Bloque 19). El workspace dispara
// "contaia:cfdi-updated" en cada cambio de estado; aquí solo importan
// las transiciones: procesando → listo (con o sin alertas) o → error.
// La isla CFDI se re-renderiza con el mismo evento, así que el gesto de
// la tarjeta se pone en un microtask, ya sobre el DOM nuevo.
let lastCfdiStatus = "";
function handleCfdiStatusChange() {
  const status = cfdiState.status;
  const previous = lastCfdiStatus;
  lastCfdiStatus = status;
  if (status === previous) return;
  if (status === "processing" && previous !== "processing") {
    triggerNoraReaction("file-received");
    return;
  }
  if (status === "ready" && previous === "processing") {
    triggerNoraReaction(cfdiReactionForAnalysis(cfdiState.analysis));
    return;
  }
  if (status === "error" && previous === "processing") {
    triggerNoraReaction("analysis-error");
  }
}

function narrateClassroomInstruction({ browserFallback = false } = {}) {
  const module = courseModules.find(({ id }) => id === state.activeModuleId) ?? courseModules[0];
  const narration = buildClassroomScene(module, state.coursePhaseIndex, state.practiceStepIndex).narration;
  const liveClient = state.anam.status === "live" ? state.anam.client : null;
  if (liveClient) {
    state.anam.activity = "Nora dicta la consigna. Tú realizas la acción y confirmas cuando termines.";
    refreshClassroomVisual();
    const stream = liveClient.createTalkMessageStream();
    void stream.streamMessageChunk(narration, true).catch(() => {
      state.anam.activity = "No se pudo reproducir la consigna. Puedes leerla o usar el chat.";
      refreshClassroomVisual();
    });
    return true;
  }
  if (browserFallback && tutorSpeaker.supported) {
    state.tutor.voiceEnabled = tutorSpeaker.setEnabled(true);
    tutorSpeaker.say(narration);
    return true;
  }
  return false;
}

function advanceClassroomPhase() {
  if (state.section !== "course" || state.coursePhaseIndex >= CLASSROOM_PHASES.length - 1 || state.coursePhaseIndex === 2) return;
  const nextPhase = state.coursePhaseIndex + 1;
  state.highestUnlockedPhase = Math.max(state.highestUnlockedPhase, nextPhase);
  state.coursePhaseIndex = nextPhase;
  if (nextPhase === 2) state.practiceStepIndex = 0;
  persistProgress();
  resetTutor();
  refreshLearningIsland();
  narrateClassroomInstruction();
}

function completePracticeInstruction() {
  if (state.section !== "course" || state.coursePhaseIndex !== 2) return;
  const module = courseModules.find(({ id }) => id === state.activeModuleId) ?? courseModules[0];
  const steps = Array.isArray(module.guide?.steps) ? module.guide.steps : [];
  if (state.practiceStepIndex + 1 < steps.length) {
    state.practiceStepIndex += 1;
  } else {
    state.highestUnlockedPhase = Math.max(state.highestUnlockedPhase, 3);
    state.coursePhaseIndex = 3;
  }
  persistProgress();
  resetTutor();
  refreshLearningIsland();
  narrateClassroomInstruction();
}

function handleAnamTranscript(transcript) {
  const command = transcript.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const confirmation = /^(?:listo|hecho|ya termine|termine|lo hice|ya lo hice|siguiente paso)[.!?,\s]*$/i.test(command);
  if (state.section === "course" && state.coursePhaseIndex === 2 && confirmation) {
    completePracticeInstruction();
    return;
  }
  // Bloque 56: con el panel flotante abierto, la transcripción de voz
  // va a su conversación, no a la del panel de la clase.
  void sendTutorMessage(transcript, { openMode: isAssistantPanelOpen() || state.section === "advisor" });
}

function tutorAvatarLabel() {
  return {
    thinking: "Nora está pensando.",
    explaining: "Nora está explicando.",
    celebrating: "Nora celebra el avance.",
    listening: "Nora te está escuchando.",
    greeting: "Nora te saluda.",
    attention: "Nora revisa las alertas.",
    review: "Nora revisa el archivo.",
  }[state.tutor.avatarState] || "Nora está lista para ayudarte.";
}

function getTutorContext() {
  if (state.section === "advisor") {
    const returnSection = state.openAssistant.returnSection || "";
    const mode = resolveNoraMode({ section: "advisor", context: {}, returnSection });
    return { section: "advisor", mode, origin: mode === "herramientas" ? "herramientas" : "aprende", returnSection };
  }
  const moduleId = state.activeModuleId || courseModules[0].id;
  const module = courseModules.find((item) => item.id === moduleId) ?? courseModules[0];
  if (state.section === "lab" && state.current !== "home") {
    const exercise = exercises.find((item) => item.id === state.current);
    if (exercise) {
      const linkedModule = courseModules.find((item) => item.exerciseIds.includes(exercise.id));
      return {
        section: "lab", mode: "educativo", origin: "aprende", exerciseId: exercise.id, moduleId: linkedModule?.id,
        stage: getGuidedStage({ attempted: state.attempted.has(exercise.id), hintSeen: state.hints.has(exercise.id), solutionSeen: state.revealed.has(exercise.id) }),
      };
    }
  }
  if (state.section === "course") {
    const coursePhase = CLASSROOM_PHASES[state.coursePhaseIndex]?.id ?? CLASSROOM_PHASES[0].id;
    return {
      section: "course", mode: "educativo", origin: "aprende",
      moduleId: module.id,
      coursePhase,
      ...(coursePhase === "practice" ? { courseInstruction: buildClassroomScene(module, state.coursePhaseIndex, state.practiceStepIndex).activeStep } : {}),
    };
  }
  return { section: "study", mode: "educativo", origin: "aprende", moduleId: module.id };
}
function assetPath(filename) {
  return new URL(`../assets/nora/${filename}`, import.meta.url).href;
}

function tutorBusy() {
  return state.tutor.pending || state.openAssistant.pending;
}

function activeTutorConversation(openMode = state.section === "advisor") {
  return openMode ? state.openAssistant : state.tutor;
}

function refreshTutorPanel() {
  const panel = app.querySelector('[data-testid="nora-panel"]');
  if (panel) {
    const template = document.createElement("template");
    template.innerHTML = renderTutorPanel(getTutorContext()).trim();
    const nextPanel = template.content.firstElementChild;
    panel.replaceWith(nextPanel);
    initNoraMascots(nextPanel);
    initNoraDemoCaptions(nextPanel);
  }
  refreshOpenAssistant();
  refreshClassroomVisual();
}

function refreshClassroomVisual() {
  const live = state.anam.status === "live";
  const connecting = state.anam.status === "connecting";
  // Bloque 56: el vídeo vive en un solo lugar. Con el panel flotante
  // abierto, el aula muestra la mascota y el panel muestra el vídeo; la
  // sesión sigue siendo la misma en ambos.
  const classroomLive = live && !isAssistantPanelOpen();
  const classroomStatusText = state.anam.error || state.anam.activity || (classroomLive ? "En vivo · el micrófono está activo." : connecting ? "Conectando con Nora…" : "Conecta a Nora cuando quieras iniciar voz y video.");
  const openStatusText = state.anam.error || state.anam.activity || (live ? "En vivo · puedes hablar o escribir." : connecting ? "Conectando con Nora…" : "El micrófono solo se solicita al conectar.");
  app.querySelectorAll("[data-open-anam-panel]").forEach((openPanel) => {
    openPanel.classList.toggle("is-live", live);
    const video = openPanel.querySelector("[data-anam-video]");
    if (video) video.hidden = !live;
    const placeholder = openPanel.querySelector("[data-anam-placeholder]");
    if (placeholder) placeholder.hidden = live;
  });
  app.querySelectorAll("[data-anam-status]").forEach((liveStatus) => {
    const inOpenPanel = liveStatus.closest("[data-floating-assistant], [data-open-assistant]");
    // Bloque 56: el error exacto se muestra visible (⚠ + clase is-error
    // + role="alert") en el panel, en la página completa y en el aula.
    liveStatus.textContent = state.anam.error ? `⚠ ${inOpenPanel ? openStatusText : classroomStatusText}` : inOpenPanel ? openStatusText : classroomStatusText;
    liveStatus.classList.toggle("is-error", Boolean(state.anam.error));
    liveStatus.setAttribute("role", state.anam.error ? "alert" : "status");
  });
  app.querySelectorAll("[data-action='anam-toggle']").forEach((liveButton) => {
    const inOpenPanel = liveButton.closest("[data-floating-assistant], [data-open-assistant]");
    // Bloque 56: tras un fallo el botón ofrece reintentar, no volver a
    // «conectar» como si nada hubiera pasado.
    const idleLabel = state.anam.error ? "Reintentar conexión" : inOpenPanel ? "Conectar avatar Anam" : "Conectar avatar en vivo";
    liveButton.disabled = connecting;
    liveButton.setAttribute("aria-pressed", String(live));
    liveButton.innerHTML = `${live ? "Desconectar avatar" : connecting ? "Conectando…" : idleLabel} <span aria-hidden="true">${live ? "Ⅱ" : connecting ? "…" : "◉"}</span>`;
  });
  const character = app.querySelector("[data-classroom-character]");
  if (!character) return;
  const label = classroomLive ? "Nora está impartiendo la clase en vivo." : tutorAvatarLabel();
  const image = character.querySelector("img");
  if (image) {
    // Solo existen imágenes de estado para idle/thinking/explaining/
    // celebrating (las cuatro son el mismo rediseño); los estados nuevos
    // de Bloque 19 (escucha, saludo, atención, revisión) usan la de reposo.
    const assetState = ["idle", "thinking", "explaining", "celebrating"].includes(state.tutor.avatarState) ? state.tutor.avatarState : "idle";
    image.src = assetPath(`nora-${assetState}.webp`);
    image.hidden = classroomLive;
  }
  const video = character.querySelector("[data-anam-video]");
  if (video) video.hidden = !classroomLive;
  // Mascota rediseñada (Bloques 7 y 19): el clip solo suena una vez por
  // estado de vídeo y nunca con el avatar Anam en vivo; la imagen fija
  // cubre el resto. El estado se sincroniza en el elemento para que el
  // vídeo sepa si debe sonar al cambiar (p. ej. saludo o celebración).
  const mascot = character.querySelector("[data-nora-mascot]");
  if (mascot) {
    mascot.hidden = classroomLive;
    mascot.dataset.mascotState = state.tutor.avatarState;
    const mascotVideo = mascot.querySelector("[data-nora-mascot-video]");
    if (mascotVideo) {
      const animated = !classroomLive && shouldAnimateMascot(state.tutor.avatarState, { reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false });
      mascotVideo.hidden = !animated;
      // Se llama siempre: con un estado de vídeo suena una vez; al salir
      // de él se olvida, para que un regreso posterior vuelva a sonar.
      syncMascotVideo(mascot);
    }
  }
  character.classList.toggle("is-live", classroomLive);
  character.setAttribute("aria-label", label);
  character.classList.toggle("is-speaking", state.tutor.avatarState === "explaining" && state.tutor.voiceEnabled);
  const characterStatus = character.querySelector("[data-classroom-avatar-status]");
  if (characterStatus) characterStatus.textContent = classroomLive ? "Nora está en vivo." : label;
  const voiceLabel = app.querySelector("[data-classroom-voice-label]");
  const voiceIcon = app.querySelector("[data-classroom-voice-icon]");
  const classroomVoiceButton = app.querySelector("[data-classroom-voice-button]");
  const isSpeaking = state.tutor.avatarState === "explaining" && state.tutor.voiceEnabled;
  if (voiceLabel) voiceLabel.textContent = isSpeaking ? "Detener narración" : "Repetir consigna";
  if (voiceIcon) voiceIcon.textContent = isSpeaking ? "Ⅱ" : "▶";
  if (classroomVoiceButton) classroomVoiceButton.disabled = !tutorSpeaker.supported && !live;
}

const tutorSpeaker = createSpeechSpeaker({
  onStateChange: (voiceState) => {
    if (voiceState === "speaking") state.tutor.avatarState = "explaining";
    else if (state.tutor.avatarState === "explaining") state.tutor.avatarState = "idle";
    refreshTutorPanel();
  },
});

// El usuario elige cómo responde Nora, no un proveedor: las etiquetas
// internas ("OpenAI", "Claude", "AI Gateway · Kimi K2", "Local · sin
// modelo") no se muestran en el chat. "En este navegador" es el tutor
// local; "En línea" es cualquier proveedor remoto. Si hubiera dos
// remotos configurados, la segunda opción se distingue para no tener
// dos opciones idénticas en el desplegable.
function tutorProviderPlainLabel(provider) {
  return provider?.id === LOCAL_PROVIDER.id ? "En este navegador" : "En línea";
}

function tutorProviderOptions(providers, selectedId) {
  const used = new Set();
  return providers.map((item) => {
    let label = tutorProviderPlainLabel(item);
    if (used.has(label)) label = `${label} (otra opción)`;
    used.add(label);
    return `<option value="${escapeHtml(item.id)}" ${selectedId === item.id ? "selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
}

function renderTutorPanel(context) {
  const provider = state.tutor.providers.find(({ id }) => id === state.tutor.provider);
  // Bloque 20: el estado y la insignia reflejan el modo real que respondió
  // (lastMode), no el proveedor seleccionado. Sin respuesta aún, muestran
  // el proveedor seleccionado.
  const effectiveMode = state.tutor.lastMode || state.tutor.provider;
  const effectiveLabel = tutorModeLabel(effectiveMode);
  const status = state.tutor.pending ? "Nora está pensando…"
    : state.tutor.configState === "loading" ? "Conectando con la tutora…"
      : state.tutor.configError ? "Revisa la conexión de Nora"
        : effectiveLabel ? effectiveLabel
        : provider ? `Tutora IA activa · ${tutorProviderPlainLabel(provider)}` : "IA sin configurar en el servidor";
  const modeBadge = tutorModeBadgeHTML(effectiveMode);
  const fallbackNote = state.tutor.lastFallback
    ? `<p class="tutor-fallback-note" role="status">La respuesta en línea no llegó; Nora respondió solo con las reglas fiscales de tu computadora.</p>` : "";
  const messages = state.tutor.configState === "loading" ? skeletonTutorPanel()
    : state.tutor.messages.map((message) => message.streaming && !message.text ? skeletonChatBubble()
      : `<div class="tutor-message tutor-message-${message.role}" data-testid="nora-message"><span class="tutor-message-label">${message.role === "assistant" ? "NORA · TUTORA IA" : "TÚ"}</span><p ${message.streaming ? 'data-tutor-stream="true"' : ""}>${escapeHtml(message.text || (message.streaming ? "Nora está pensando…" : ""))}</p></div>`).join("");
  const bodyId = "tutor-panel-body";
  const providerPicker = state.tutor.providers.length > 1 ? `<label class="tutor-provider-label" for="tutor-provider">Nora responde con reglas fiscales y, si hace falta, con IA <select id="tutor-provider" data-tutor-provider>${tutorProviderOptions(state.tutor.providers, state.tutor.provider)}</select></label>` : "";
  const phaseLabel = CLASSROOM_PHASES.find(({ id }) => id === context.coursePhase)?.label;
  const collapsed = state.tutor.collapsed;
  const width = Math.max(340, Math.min(state.tutor.panelWidth, window.innerWidth - 24));
  const height = Math.max(420, Math.min(state.tutor.panelHeight, window.innerHeight - 28));
  const panelStyle = collapsed ? "" : `style="width:${width}px;height:${height}px"`;
  const contextNote = context.section === "lab" ? "Práctica activa · tú haces cada acción"
    : context.section === "study" ? "Base de estudio · tus notas no se comparten"
      : `Aula · ${phaseLabel || "aprendizaje paso a paso"}${context.coursePhase === "practice" ? " · tú ejecutas la práctica" : ""}`;
  const noraModeLabel = context.mode === "herramientas" ? "Nora · Herramientas" : "Nora · Aprende";
  const noraModeNote = context.mode === "herramientas" ? "Apoyo operativo para clientes reales · revisión humana requerida" : "Tutora del curso · datos ficticios";
  const documentSummary = state.tutor.documentText
    ? `<div class="tutor-document-ready"><span><b>${escapeHtml(state.tutor.documentName)}</b> · ${state.tutor.documentText.length.toLocaleString("es-MX")} caracteres${state.tutor.documentPageCount ? ` · ${state.tutor.documentPageCount} páginas` : ""}${state.tutor.documentTruncated ? " · extracto limitado" : ""}</span><button type="button" class="tutor-document-remove" data-action="tutor-document-remove" ${state.tutor.pending ? "disabled" : ""}>Quitar</button></div>`
    : "";
  return `<section class="tutor-panel ${collapsed ? "is-collapsed" : "is-open"}" ${panelStyle} data-testid="nora-panel" aria-labelledby="tutor-heading" data-tutor-context="${escapeHtml(context.section)}">
    <header class="tutor-header">
      <div class="tutor-identity"><div class="tutor-avatar tutor-avatar-${escapeHtml(state.tutor.avatarState)}" role="img" aria-label="${escapeHtml(tutorAvatarLabel())}">${noraMascotHTML({ state: state.tutor.avatarState })}</div><div><p class="tutor-kicker">TUTORA DEL RECORRIDO</p><h2 id="tutor-heading">Nora</h2><span class="tutor-status" data-testid="nora-status"><i aria-hidden="true"></i>${escapeHtml(status)}</span>${modeBadge}${fallbackNote}</div></div>
      <div class="tutor-controls">${providerPicker}<button class="tutor-control tutor-voice" data-testid="nora-voice" type="button" data-action="tutor-voice" aria-label="${state.tutor.voiceEnabled ? "Desactivar voz de Nora" : "Activar voz de Nora"}" aria-pressed="${state.tutor.voiceEnabled}" ${tutorSpeaker.supported ? "" : "disabled"}>${state.tutor.voiceEnabled ? "Voz activa" : "Voz"}</button>${collapsed ? "" : `<button class="tutor-control tutor-resize-control" type="button" data-action="tutor-resize" data-size="smaller" aria-label="Reducir tamaño del panel">−</button><button class="tutor-control tutor-resize-control" type="button" data-action="tutor-resize" data-size="larger" aria-label="Ampliar tamaño del panel">＋</button>`}<button class="tutor-control tutor-toggle" data-testid="nora-toggle" type="button" data-action="tutor-toggle" aria-label="${collapsed ? "Abrir asesoría de Nora" : "Cerrar asesoría de Nora"}" aria-expanded="${!collapsed}" aria-controls="${bodyId}">${collapsed ? "Asesoría" : "Cerrar"}</button></div>
    </header>
    <div id="${bodyId}" class="tutor-body" ${collapsed ? "hidden" : ""}>
      ${noraDemoCaptionHTML({ variant: "compact", context: "app", reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false })}
      <div class="tutor-context-note">${escapeHtml(contextNote)}</div>
      <div class="tutor-mode-badge" data-testid="nora-mode-badge" aria-label="${escapeHtml(noraModeLabel)}"><b>${escapeHtml(noraModeLabel)}</b><span>${escapeHtml(noraModeNote)}</span></div>
      <div class="tutor-log" data-testid="nora-log" role="log" aria-live="polite" aria-relevant="additions text">${messages}</div>
      ${state.tutor.configError ? `<p class="tutor-error" role="status">${escapeHtml(state.tutor.configError)}</p>` : ""}
      <section class="tutor-document" aria-label="Consulta de documento"><div class="tutor-document-heading"><b>APOYO CON DOCUMENTO</b><span>PDF · TXT · CSV</span></div><label class="tutor-document-select" for="tutor-document">${state.tutor.documentLoading ? "Leyendo en este navegador…" : state.tutor.documentText ? "Cambiar documento" : "Adjuntar documento"}<input id="tutor-document" type="file" data-tutor-document accept=".pdf,.txt,.csv,application/pdf,text/plain,text/csv" ${state.tutor.pending || state.tutor.documentLoading ? "disabled" : ""}/></label>${documentSummary}<p class="tutor-document-note">${provider?.id === LOCAL_PROVIDER.id ? "En modo local el documento no se envía ni se lee: el tutor local responde solo con su base de conocimiento y sus calculadoras." : "El archivo se procesa localmente. Su texto solo se envía al backend y al proveedor IA cuando envías una pregunta escrita desde aquí; el nombre no se comparte."}</p>${state.tutor.documentError ? `<p class="tutor-error tutor-document-error" role="status">${escapeHtml(state.tutor.documentError)}</p>` : ""}</section>
      <form class="tutor-form" data-testid="nora-form" data-tutor-form>
        <label class="sr-only" for="tutor-input">Pregunta a Nora, tu tutora IA</label><input id="tutor-input" data-testid="nora-input" data-tutor-input maxlength="2000" autocomplete="off" placeholder="Pregunta sobre el paso o documento…" ${state.tutor.pending || !provider || state.tutor.documentLoading ? "disabled" : ""}/><button class="button button-primary" type="submit" ${state.tutor.pending || !provider || state.tutor.documentLoading ? "disabled" : ""}>Enviar <span aria-hidden="true">→</span></button>
      </form>
      ${state.tutor.pending ? '<button type="button" class="tutor-stop" data-action="tutor-cancel">Detener respuesta</button>' : ""}
      <p class="tutor-disclaimer">No compartas datos reales, personales ni confidenciales. Tus notas y el progreso guardado no se envían. Las conversaciones y el texto del documento no se guardan en ContaIA.</p>
    </div>
  </section>`;
}

function renderOpenAssistantMessages() {
  if (state.tutor.configState === "loading") return skeletonTutorPanel();
  return state.openAssistant.messages.map((message, index) => message.streaming && !message.text ? skeletonChatBubble()
    : `<article class="open-message open-message-${message.role}" data-testid="open-assistant-message"><span class="open-message-label">${message.role === "assistant" ? "NORA" : "TÚ"}</span><p ${message.streaming ? 'data-open-stream="true"' : ""}>${escapeHtml(message.text || (message.streaming ? "Nora está pensando…" : ""))}</p>${message.accionCreador ? `<button type="button" class="open-creador-boton" data-action="nora-ir-creador">Ir al Creador de Pagos</button>` : ""}${message.artifact ? `<button type="button" class="open-document-download" data-open-artifact="${index}">Descargar ${escapeHtml(message.artifact.name)}</button>` : ""}</article>`).join("");
}

function openAssistantDocumentSummary() {
  const doc = state.openAssistant;
  if (!doc.documentFile) return "";
  const details = doc.documentText ? ` · ${doc.documentText.length.toLocaleString("es-MX")} caracteres${doc.documentPageCount ? ` · ${doc.documentPageCount} páginas` : ""}${doc.documentTruncated ? " · extracto limitado" : ""}` : " · listo para leer, reparar o generar";
  return `<div class="open-document-ready"><span><b>${escapeHtml(doc.documentName)}</b>${details}</span><button type="button" data-action="open-document-remove" ${tutorBusy() ? "disabled" : ""}>Quitar</button></div>`;
}

// Bloque 56: el vídeo de Anam se conserva entre re-renderizados de la
// isla de aprendizaje (que recrea su HTML). Cuando el vídeo no tiene
// hueco en la vista nueva (por ejemplo, el panel flotante se cerró) se
// guarda aquí y se re-ancla en el siguiente [data-anam-video].
let preservedAnamVideo = null;
function attachPreservedAnamVideo() {
  if (!preservedAnamVideo) return;
  const placeholder = app.querySelector("[data-anam-video]");
  if (!placeholder) return;
  placeholder.replaceWith(preservedAnamVideo);
  preservedAnamVideo = null;
}

// Bloque 56: el panel flotante está abierto y visible (no en la página
// completa del Asistente, donde el chat ya está abierto a pantalla
// completa, ni sin sesión, donde no hay panel).
function isAssistantPanelOpen() {
  return Boolean(state.assistantPanel.open) && state.section !== "advisor" && Boolean(currentUser());
}

// Estado de conexión del chat abierto (página completa y panel flotante
// comparten el mismo texto). Bloque 20: refleja el modo real que
// respondió, no el configurado.
function openAssistantStatusText() {
  const provider = state.tutor.providers.find(({ id }) => id === state.tutor.provider);
  const busy = tutorBusy();
  const effectiveMode = state.tutor.lastMode || state.tutor.provider;
  const effectiveLabel = tutorModeLabel(effectiveMode);
  return busy ? "Nora está respondiendo…"
    : state.tutor.configState === "loading" ? "Conectando con Nora…"
    : state.tutor.configError ? "Revisa la conexión de Nora"
    : effectiveLabel ? effectiveLabel
    : provider ? `Disponible · ${tutorProviderPlainLabel(provider)}` : "IA sin configurar en el servidor";
}

// Propiedades del panel Anam compartidas por la página completa y el
// panel flotante (misma figura, mismo botón, mismo estado). El `error`
// viaja tal cual para mostrarse visible bajo el botón (Bloque 56).
function anamPanelProps() {
  const live = state.anam.status === "live";
  const connecting = state.anam.status === "connecting";
  return {
    live,
    connecting,
    error: state.anam.error,
    statusText: state.anam.error || state.anam.activity || (live ? "En vivo · puedes hablar o escribir." : connecting ? "Conectando con Nora…" : "El micrófono solo se solicita al conectar."),
  };
}

// Bloque 56: el panel flotante del Asistente. Se monta en la cáscara
// (fuera del contenido de cada vista) y comparte la conversación
// `state.openAssistant` con la página completa.
function renderFloatingAssistant() {
  if (!isAssistantPanelOpen()) return "";
  return renderFloatingAssistantPanel({
    open: true,
    messagesHtml: renderOpenAssistantMessages(),
    draft: state.openAssistant.draft || "",
    cfdiContext: Boolean(state.openAssistant.cfdiContext),
    statusText: openAssistantStatusText(),
    anam: anamPanelProps(),
  });
}

// Refresca el panel flotante en su sitio (mismo patrón que
// refreshOpenAssistant): log, estado, entrada, botón de detener.
function refreshFloatingAssistant() {
  const panel = app.querySelector("[data-floating-assistant]");
  if (!panel) return;
  const log = panel.querySelector("[data-floating-log]");
  if (log) {
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
    log.innerHTML = renderOpenAssistantMessages();
    if (nearBottom) log.scrollTop = log.scrollHeight;
  }
  const status = panel.querySelector("[data-floating-status]");
  if (status) status.textContent = openAssistantStatusText();
  const busy = tutorBusy();
  const provider = state.tutor.providers.find(({ id }) => id === state.tutor.provider);
  const input = panel.querySelector("[data-floating-input]");
  if (input) input.disabled = busy || !provider || state.openAssistant.documentLoading;
  const submit = panel.querySelector("[data-floating-form] button[type=submit]");
  if (submit) submit.disabled = busy || !provider || state.openAssistant.documentLoading;
  const stop = panel.querySelector(".floating-stop");
  if (stop) stop.hidden = !busy;
}

function renderOpenAssistant() {
  const provider = state.tutor.providers.find(({ id }) => id === state.tutor.provider);
  const busy = tutorBusy();
  const connectionStatus = openAssistantStatusText();
  const openMode = resolveNoraMode({ section: "advisor", context: {}, returnSection: state.openAssistant.returnSection || "" });
  const openModeLabel = openMode === "herramientas" ? "Nora · Herramientas" : "Nora · Aprende";
  const openModeNote = openMode === "herramientas" ? "Apoyo operativo para clientes reales · revisión humana requerida" : "Tutora del curso · datos ficticios";
  const providerPicker = state.tutor.providers.length > 1 ? `<label class="open-provider-label" for="open-tutor-provider">Nora responde con reglas fiscales y, si hace falta, con IA <select id="open-tutor-provider" data-tutor-provider>${tutorProviderOptions(state.tutor.providers, state.tutor.provider)}</select></label>` : "";
  const anamProps = anamPanelProps();
  const voiceLabel = state.tutor.voiceEnabled ? "Voz activada" : "Activar voz";
  const cfdiContextNotice = state.openAssistant.cfdiContext ? assistantCfdiNoticeHTML() : "";
  // Bloque 33: el vídeo de presentación solo la primera vez en este
  // navegador (marca en localStorage) o al reabrirlo bajo demanda.
  const showIntroVideo = resolveIntroVideoVisible({ storage: progressStorage, reopened: state.openAssistant.introVideoReopened });
  return `<main id="contenido" class="content open-assistant-content" data-open-assistant tabindex="-1">
    <header class="open-assistant-heading"><div><p class="eyebrow">CONVERSACIÓN ABIERTA · MÉXICO</p><h1>Resuelve tu duda<br/><em>con Nora.</em></h1><p>Repasa un concepto, explora un procedimiento o encuentra pasos concretos para una situación de tu entorno contable.</p></div><aside class="open-jurisdiction-card"><span>JURISDICCIÓN BASE</span><strong><i aria-hidden="true">MX</i> México</strong><small>Si tu consulta corresponde a otro país, indícalo.</small></aside></header>
    <section class="open-assistant-layout" aria-label="Chat abierto y avatar de Nora">
      <section class="open-chat-panel" aria-labelledby="open-chat-title">
        <header class="open-chat-header"><div><p class="eyebrow">CONTABILIDAD · ASESORÍA ABIERTA</p><h2 id="open-chat-title">Conversación con Nora</h2><span class="tutor-mode-badge" data-testid="open-nora-mode-badge"><b>${escapeHtml(openModeLabel)}</b><span>${escapeHtml(openModeNote)}</span></span><span class="open-chat-status" data-open-status role="status" aria-live="polite">${escapeHtml(connectionStatus)}</span></div><div class="open-chat-controls">${providerPicker}${showIntroVideo ? "" : introVideoReopenButtonHTML()}${state.openAssistant.returnSection ? `<button class="tutor-control" type="button" data-action="open-assistant-close" aria-label="Cerrar chat con Nora">Cerrar ✕</button>` : ""}<button class="tutor-control tutor-voice" type="button" data-action="tutor-voice" aria-label="${state.tutor.voiceEnabled ? "Desactivar voz de Nora" : "Activar voz de Nora"}" aria-pressed="${state.tutor.voiceEnabled}" ${tutorSpeaker.supported ? "" : "disabled"}>${voiceLabel}</button></div></header>
        ${showIntroVideo ? introVideoCardHTML() : ""}
        <div class="open-chat-log" data-open-log data-testid="open-assistant-log" role="log" aria-live="polite" aria-relevant="additions text">${renderOpenAssistantMessages()}</div>
        ${cfdiContextNotice}
        <div class="open-starters" aria-label="Ideas para iniciar"><button type="button" data-open-prompt="Explícame cómo revisar una conciliación bancaria y qué diferencias conviene investigar primero.">Revisar una conciliación</button><button type="button" data-open-prompt="Ayúdame a plantear un procedimiento contable para este proceso; primero pregúntame qué información necesitas.">Diseñar un procedimiento</button><button type="button" data-open-prompt="Tengo un descuadre entre estos totales. Ayúdame a calcular la diferencia y proponer verificaciones: ">Analizar un descuadre</button><button type="button" data-section="cfdi">Abrir Analizador CFDI</button></div>
        <form class="open-chat-form" data-tutor-form data-open-form><label class="sr-only" for="open-assistant-input">Pregunta abierta a Nora</label><input id="open-assistant-input" data-tutor-input data-open-input data-testid="open-assistant-input" maxlength="2000" autocomplete="off" value="${escapeHtml(state.openAssistant.draft || "")}" placeholder="Escribe tu pregunta contable…" ${busy || !provider || state.openAssistant.documentLoading ? "disabled" : ""}/><button class="button button-primary" type="submit" ${busy || !provider || state.openAssistant.documentLoading ? "disabled" : ""}>Enviar <span aria-hidden="true">→</span></button></form>
        <section class="open-document-box" aria-label="Asesoría documental"><div class="open-document-heading"><div><b>LEER · REPARAR · GENERAR</b><span>XML · CSV · XLSX · PDF · DOCX</span></div><label class="open-document-select" for="open-assistant-document">${state.openAssistant.documentLoading ? "Leyendo localmente…" : state.openAssistant.documentFile ? "Cambiar archivo" : "Adjuntar archivo"}<input id="open-assistant-document" type="file" data-open-document accept=".xml,.csv,.xlsx,.pdf,.docx,.txt,application/xml,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" ${busy || state.openAssistant.documentLoading ? "disabled" : ""}/></label></div><div data-open-document-summary>${openAssistantDocumentSummary()}</div><p>Adjunta un archivo y escribe una instrucción como “lee”, “repara” o “genera un XLSX”. El archivo solo se envía a la ruta de documentos cuando la instrucción pide una operación.</p><p data-open-document-error class="open-error" role="status" hidden></p></section>
        <p class="open-config-error" data-open-config-error role="status" ${state.tutor.configError ? "" : "hidden"}>${escapeHtml(state.tutor.configError)}</p>
        <button type="button" class="tutor-stop open-stop" data-action="tutor-cancel" ${busy ? "" : "hidden"}>Detener respuesta</button>
        <p class="open-chat-privacy">El chat y los documentos no se guardan en ContaIA. No compartas claves, identificadores personales ni datos confidenciales; puedes describir el proceso sin incluirlos. Tus notas y progreso del curso no se envían.</p>
      </section>
      <aside class="open-nora-panel" aria-labelledby="open-nora-title"><header><div><p class="eyebrow">AVATAR EN VIVO · ANAM</p><h2 id="open-nora-title">Nora</h2><span>Tu asistente contable</span></div><span class="open-live-dot" aria-hidden="true"></span></header>
        ${anamPanelHTML(anamProps)}
        <details class="open-sources"><summary>Fuentes oficiales de México</summary><nav aria-label="Fuentes normativas oficiales"><a href="https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/normatividad_rmf_rgce2026.html" target="_blank" rel="noopener noreferrer">SAT · RMF y RGCE 2026 ↗</a><a href="https://www.dof.gob.mx/" target="_blank" rel="noopener noreferrer">Diario Oficial de la Federación ↗</a><a href="https://www.diputados.gob.mx/LeyesBiblio/ref/cff.htm" target="_blank" rel="noopener noreferrer">Cámara de Diputados · CFF ↗</a><a href="https://www.diputados.gob.mx/LeyesBiblio/ref/lisr.htm" target="_blank" rel="noopener noreferrer">Cámara de Diputados · LISR ↗</a><a href="https://www.diputados.gob.mx/LeyesBiblio/ref/liva.htm" target="_blank" rel="noopener noreferrer">Cámara de Diputados · LIVA ↗</a><a href="https://www.cinif.org.mx/normatividad_NIF2026.php" target="_blank" rel="noopener noreferrer">CINIF · NIF 2026 ↗</a></nav><p>Consulta la publicación y el periodo aplicable. Nora no verifica cambios normativos en tiempo real; puedes adjuntar una fuente oficial para analizarla.</p></details>
      </aside>
    </section>
  </main>`;
}

function refreshOpenAssistant() {
  // Bloque 56: el panel flotante comparte la conversación y se refresca
  // aunque la página completa no esté montada.
  refreshFloatingAssistant();
  const panel = app.querySelector("[data-open-assistant]");
  if (!panel) return;
  const log = panel.querySelector("[data-open-log]");
  if (log) {
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
    log.innerHTML = renderOpenAssistantMessages();
    if (nearBottom) log.scrollTop = log.scrollHeight;
  }
  const busy = tutorBusy();
  const provider = state.tutor.providers.find(({ id }) => id === state.tutor.provider);
  const status = panel.querySelector("[data-open-status]");
  if (status) status.textContent = openAssistantStatusText();
  const input = panel.querySelector("[data-open-input]");
  if (input) input.disabled = busy || !provider || state.openAssistant.documentLoading;
  const submit = panel.querySelector("[data-open-form] button[type=submit]");
  if (submit) submit.disabled = busy || !provider || state.openAssistant.documentLoading;
  const fileInput = panel.querySelector("[data-open-document]");
  if (fileInput) fileInput.disabled = busy || state.openAssistant.documentLoading;
  const documentLabel = panel.querySelector(".open-document-select");
  if (documentLabel) documentLabel.firstChild.textContent = state.openAssistant.documentLoading ? "Leyendo localmente…" : state.openAssistant.documentFile ? "Cambiar archivo" : "Adjuntar archivo";
  const documentSummary = panel.querySelector("[data-open-document-summary]");
  if (documentSummary) documentSummary.innerHTML = openAssistantDocumentSummary();
  const documentError = panel.querySelector("[data-open-document-error]");
  if (documentError) {
    documentError.textContent = state.openAssistant.documentError;
    documentError.hidden = !state.openAssistant.documentError;
  }
  const configError = panel.querySelector("[data-open-config-error]");
  if (configError) {
    configError.textContent = state.tutor.configError;
    configError.hidden = !state.tutor.configError;
  }
  const stop = panel.querySelector(".open-stop");
  if (stop) stop.hidden = !busy;
  const voice = panel.querySelector(".tutor-voice");
  if (voice) {
    voice.textContent = state.tutor.voiceEnabled ? "Voz activada" : "Activar voz";
    voice.setAttribute("aria-pressed", String(state.tutor.voiceEnabled));
    voice.setAttribute("aria-label", state.tutor.voiceEnabled ? "Desactivar voz de Nora" : "Activar voz de Nora");
  }
}

async function loadTutorDocument(file, { openMode = false } = {}) {
  if (!file) return;
  const conversation = openMode ? state.openAssistant : state.tutor;
  conversation.documentText = "";
  conversation.documentName = "";
  conversation.documentFile = file;
  conversation.documentTruncated = false;
  conversation.documentPageCount = null;
  conversation.documentError = "";
  conversation.documentLoading = true;
  refreshTutorPanel();
  try {
    conversation.documentName = String(file.name).slice(0, 160);
    if (["pdf", "txt", "csv"].includes(String(file.name).toLowerCase().split(".").pop())) {
      const { extractDocumentText } = await import("/vendor/document-reader.js");
      const extracted = await extractDocumentText(file);
      conversation.documentText = extracted.text;
      conversation.documentTruncated = extracted.truncated;
      conversation.documentPageCount = extracted.pageCount;
    }
  } catch (error) {
    conversation.documentError = error instanceof Error ? error.message : "No se pudo leer el archivo.";
  } finally {
    conversation.documentLoading = false;
    refreshTutorPanel();
  }
}

function documentOperationRequested(question) {
  return /\b(?:lee|leer|extrae|resume|resumir|analiza|analizar|repara|reparar|corrige|corregir|arregla|arreglar|limpia|normaliza|genera|generar|crea|crear|elabora|exporta|exportar|convierte|convertir)\b/i.test(question);
}

async function processOpenAssistantDocument(question) {
  const conversation = state.openAssistant;
  const file = conversation.documentFile;
  if (!file || !documentOperationRequested(question) || tutorBusy()) return false;
  const assistantMessage = { role: "assistant", text: "Procesando el documento…", processingDocument: true };
  conversation.messages.push({ role: "user", text: question }, assistantMessage);
  conversation.messages = conversation.messages.slice(-20);
  conversation.pending = true;
  refreshTutorPanel();
  try {
    const payload = await processDocumentFile(file, question);
    if (payload.result?.kind === "file") {
      assistantMessage.text = `${payload.action === "repair" ? "Reparé" : "Generé"} ${payload.result.name}. Puedes descargarlo desde este mensaje.`;
      assistantMessage.artifact = payload.result;
    } else {
      assistantMessage.text = `Lectura completada de ${payload.input?.name || file.name}:\n\n${payload.result?.text || "No se obtuvo texto legible."}${payload.result?.truncated ? "\n\n[El extracto fue limitado por seguridad.]" : ""}`;
    }
  } catch (error) {
    assistantMessage.text = error instanceof Error ? error.message : "No se pudo procesar el documento.";
  } finally {
    assistantMessage.processingDocument = false;
    conversation.pending = false;
    refreshTutorPanel();
  }
  return true;
}

function rememberTutorPanelSize() {
  const panel = app.querySelector(".tutor-panel.is-open");
  if (!panel) return;
  const rect = panel.getBoundingClientRect();
  if (rect.width >= 320 && rect.height >= 380) {
    state.tutor.panelWidth = Math.round(rect.width);
    state.tutor.panelHeight = Math.round(rect.height);
  }
}

// Bloque 20: registra el modo que respondió de verdad (gateway, local u
// otro proveedor) para que la insignia y el estado lo reflejen. Con
// fallback, además, marca que la respuesta vino del tutor local.
function recordTutorReplyMode(mode, info = {}) {
  state.tutor.lastMode = typeof mode === "string" ? mode : "";
  state.tutor.lastFallback = Boolean(info?.fallback);
}

function buildPagosContextForNora({ section = "", openMode = false, returnSection = "", pregunta = "", desdeIsla = false } = {}) {
  // Reparación C: el asistente de la isla híbrida (el Creador) es
  // superficie de Pagos aunque state.section sea "hibrido": sus
  // preguntas son consultas sobre la sesión activa, no propuestas de
  // tabla. El perímetro no cambia: el contexto se construye solo
  // desde la sesión activa y su modelo cargado en memoria.
  // Reparación chat flotante (AV 146): el predicado vive en
  // src/app/nora-flotante-creacion.js para poder probarlo en Node
  // (main.js no es importable) e incluye "hibrido": el flotante
  // abierto desde el Creador también es superficie de Pagos.
  const desdePagos = esSuperficiePagosNora({ section, openMode, returnSection, desdeIsla });
  if (!desdePagos) return undefined;
  const sesion = tablasHibridoState.pagosSesion;
  // Reparación H (Nora cita el UUID como RFC): el `rfc` guardado
  // en la sesión de Pagos es el id del perfil fiscal (UUID), no el
  // RFC — las sesiones se crean con `rfc: clientId`. Pasar el UUID
  // tal cual hacía que Nora lo citara como RFC en cada respuesta
  // ("sesión ... del RFC 9aea21fd-..."). `resolverRfcPagos` devuelve
  // el RFC de la sesión cuando es válido y, si no, el del perfil;
  // sin sesión el RFC sigue siendo "" como hasta ahora.
  const rfc = sesion
    ? resolverRfcPagos({
      sesion,
      clientId: toolsWorkspace.selectedProfileId,
      profiles: toolsWorkspace.profiles,
    })
    : "";
  const nombre = typeof sesion?.nombre === "string" ? sesion.nombre : "";
  const carga = tablasHibridoState.pagosCarga;
  if (carga?.estado !== "lista" || !carga?.modelo) return contextoPagosVacio({ rfc, sesion: nombre });
  const contexto = buildNoraPagosContext(carga.modelo, {
    rfc,
    sesion: nombre,
    // Fase 5, Paso 8 — Los hallazgos de V1–V8 viajan en el contexto
    // solo cuando la pregunta es por una anomalía, como el libro del
    // Paso 7: con la configuración de validaciones activas de la
    // sesión, la misma del panel, para que la explicación y la
    // validación digan lo mismo. Sin pregunta por una anomalía no se
    // adjunta nada: el tope de tamaño del contexto no se gasta en
    // datos que la pregunta no necesita.
    hallazgos: esPreguntaAnomalia(pregunta),
    validacionesActivas: tablasHibridoState.pagosValidacionesActivas,
  });
  // Fase 5, Paso 7 — El libro diario viaja en el contexto solo
  // cuando la pregunta es por el libro: ya derivado y filtrado por
  // el periodo pedido, con la misma derivación que usa el tutor
  // local (una sola fuente). El servidor lo sanea campo a campo y
  // su instrucción lo lee, no lo compone. Sin pregunta por el libro
  // no se adjunta nada: el tope de tamaño del contexto no se gasta
  // en datos que la pregunta no necesita.
  // N1 — El archivo adjunto a Nora (isla) viaja en el contexto de
  // Pagos de la ruta remota: solo su contenido acotado, sin su nombre
  // de archivo. El servidor lo sanea campo a campo y su instrucción
  // lo lee, no lo compone.
  let contextoFinal = contexto;
  const archivoAdjunto = tablasHibridoState.pagosArchivoNora;
  if (archivoAdjunto) {
    const fragmentoArchivo = contextoArchivoNora(archivoAdjunto);
    if (fragmentoArchivo) contextoFinal = { ...contexto, archivo: fragmentoArchivo };
  }
  if (!esPreguntaLibroDiario(pregunta)) return contextoFinal;
  return {
    ...contextoFinal,
    libroDiario: libroDiarioEnContexto(contextoFinal, extraerPeriodoLibro(pregunta, contextoFinal)),
  };
}

async function sendTutorMessage(text, { includeDocument = false, openMode = state.section === "advisor" } = {}) {
  const question = text.trim();
  const conversation = activeTutorConversation(openMode);
  if (!question || tutorBusy()) return;
  // Fase 5, Paso 4 — Perímetro de Nora: el contexto de Pagos que
  // recibe Nora se construye solo desde la sesión activa (RFC y
  // sesión de `tablasHibridoState`, modelo cargado en memoria) y solo
  // cuando la pregunta se hace desde Pagos: el panel del tutor en la
  // sección "pagos" o el panel flotante abierto desde ahí
  // (`returnSection === "pagos"`). Sin sesión o sin carga, el
  // contexto vacío es la señal de "sin datos" (Nora lo dice, no
  // inventa); fuera de Pagos no se construye nada y Nora responde
  // como antes, sin datos de Pagos. El usuario no está en el cliente,
  // así que la jerarquía aquí es RFC → sesión. Los asistentes de las
  // islas (Pagos-tabla e híbrido) no reciben este contexto: sus
  // preguntas son propuestas de tabla, no consultas sobre la sesión.
  const pagosContext = buildPagosContextForNora({ section: state.section, openMode, returnSection: state.openAssistant.returnSection, pregunta: question });
  // Reparación chat flotante de Nora (AV 146) — Rotura A: el dispatch
  // de creación solo existía en el panel inline de la isla (propose()
  // en workspace.js); el flotante iba directo a requestTutorReply y el
  // tema «balanza» del tutor local secuestraba «catálogo de cuentas».
  // La creación es determinista y no necesita al tutor local ni a la
  // ruta remota: se atiende aquí, antes de ambas, solo desde superficie
  // Pagos/Creador y solo con sesión activa; sin sesión se le dice al
  // usuario que abra el Creador con sesión, en vez de la explicación
  // de balanza. La propuesta queda en tablasHibridoState.propuestaRejilla
  // y se revisa/aplica en el Creador (el botón «Ir al Creador de Pagos»
  // del mensaje lleva ahí); el flotante no renderiza vista previa.
  // Va antes del chequeo de proveedor: crear no necesita IA.
  if (await atenderCreacionFlotanteNora({
    pregunta: question,
    enSuperficiePagos: esSuperficiePagosNora({ section: state.section, openMode, returnSection: state.openAssistant.returnSection }),
    haySesionActiva: Boolean(tablasHibridoState.pagosSesion),
    detectar: detectarCreacionNora,
    ejecutar: (creadorId) => ejecutarCreacionNora(creadorId),
    publicar: (role, text, extra = {}) => {
      conversation.messages.push({ role, text, ...extra });
      conversation.messages = conversation.messages.slice(-20);
      refreshTutorPanel();
    },
  })) return;
  const asksForCfdiAnalysis = openMode && !state.openAssistant.cfdiContext
    && /\b(?:cfdi|xml|complemento(?:s)? de pago|comprobante(?:s)?)\b/i.test(question)
    && /\b(?:analiz\w*|concili\w*|valid\w*|proces\w*|relacion\w*|cruz\w*|carg\w*|sub\w*)\b/i.test(question);
  if (asksForCfdiAnalysis) {
    state.openAssistant.messages.push(
      { role: "user", text: question },
      { role: "assistant", text: "Esta solicitud requiere leer comprobantes. Abrí el Analizador CFDI: los XML se procesan en tu navegador y no se envían al chat. Cuando termine, podrás elegir si compartes con Nora un resumen numérico sin identificadores." },
    );
    state.openAssistant.messages = state.openAssistant.messages.slice(-20);
    cfdiState.pendingRequest = question;
    state.section = "cfdi";
    render();
    document.querySelector("#contenido")?.focus({ preventScroll: true });
    return;
  }
  if (openMode && await processOpenAssistantDocument(question)) return;
  if (!state.tutor.providers.length) {
    state.tutor.configError = "Configura un proveedor y su modelo en el servidor Vercel para habilitar las respuestas de Nora.";
    if (!openMode) state.tutor.collapsed = false;
    refreshTutorPanel();
    return;
  }
  const history = conversation.messages.slice(-8).map(({ role, text: content }) => ({ role, content }));
  const assistantMessage = { role: "assistant", text: "", streaming: true };
  conversation.messages.push({ role: "user", text: question }, assistantMessage);
  conversation.messages = conversation.messages.slice(-20);
  conversation.pending = true;
  if (!openMode) state.tutor.collapsed = false;
  state.tutor.avatarState = "thinking";
  clearMascotSettleTimer();
  // Anam en vivo: la mascota está oculta; el avatar marca que está pensando.
  if (state.anam.status === "live") state.anam.activity = noraReactionFor("send")?.anamActivity || "Nora está pensando…";
  const requestSection = openMode ? "advisor" : state.section;
  const controller = new AbortController();
  conversation.abortController = controller;
  const liveClient = state.anam.status === "live" ? state.anam.client : null;
  const talkStream = liveClient?.createTalkMessageStream?.() ?? null;
  let talkQueue = Promise.resolve();
  let talkStreamFailed = false;
  refreshTutorPanel();
  try {
    const cfdiContext = openMode ? state.openAssistant.cfdiContext : undefined;
    const remoteCredentials = cfdiContext ? await getAiRemoteCredentials() : {};
    const reply = await requestTutorReply({
      message: question,
      context: getTutorContext(),
      history,
      documentText: includeDocument ? conversation.documentText : "",
      cfdiContext,
      pagosContext,
      provider: state.tutor.provider || state.tutor.defaultProvider,
      signal: controller.signal,
      ...remoteCredentials,
      onMode: recordTutorReplyMode,
      onToken: (token) => {
        assistantMessage.text += token;
        // Bloque 56: el panel flotante sigue recibiendo el streaming
        // aunque el usuario haya cambiado de sección (el panel no navega).
        if (state.section === requestSection || isAssistantPanelOpen()) {
          const streamed = app.querySelector(openMode ? "[data-open-stream]" : "[data-tutor-stream]");
          if (streamed) streamed.textContent = assistantMessage.text;
        }
        if (talkStream && !talkStreamFailed) {
          talkQueue = talkQueue.then(() => talkStream.streamMessageChunk(token, false)).catch(() => { talkStreamFailed = true; });
        }
      },
    });
    await talkQueue;
    if (talkStream?.isActive()) await talkStream.endMessage();
    assistantMessage.streaming = false;
    state.tutor.avatarState = talkStream || /\b(listo|completaste|correcto|muy bien)\b/i.test(reply) ? (talkStream ? "explaining" : "celebrating") : "explaining";
    // Bloque 19: la explicación o celebración es un gesto único; Nora
    // vuelve sola a reposo (salvo con la voz activada, que ya lo hace al
    // terminar la narración, o con Anam en vivo, donde la mascota no se ve).
    if (isTransientMascotState(state.tutor.avatarState)) scheduleMascotSettle();
    if (talkStreamFailed) state.anam.error = "La respuesta está en el chat, pero se interrumpió el audio en vivo.";
    if (state.tutor.voiceEnabled && !talkStream) tutorSpeaker.say(reply);
  } catch (error) {
    await talkQueue;
    if (talkStream?.isActive()) await talkStream.endMessage().catch(() => {});
    conversation.messages.pop();
    assistantMessage.streaming = false;
    assistantMessage.text = error.name === "AbortError" ? "Respuesta detenida. Puedes continuar cuando quieras." : "No pude obtener respuesta de la tutora. Revisa la conexión o vuelve a intentarlo.";
    state.tutor.configError = error.name === "AbortError" ? "" : error.message;
    state.tutor.avatarState = "idle";
    clearMascotSettleTimer();
  } finally {
    conversation.pending = false;
    conversation.abortController = null;
    if (state.anam.status === "live" && !state.anam.pendingTranscript) state.anam.activity = "En vivo · puedes hablar cuando quieras.";
    refreshTutorPanel();
    // Bloque 56: con el panel abierto, el foco vuelve a su entrada
    // aunque la sección de debajo haya cambiado.
    const focusTarget = openMode ? (isAssistantPanelOpen() ? "[data-floating-input]" : "[data-open-input]") : "[data-tutor-input]";
    if (state.section === requestSection || isAssistantPanelOpen()) app.querySelector(focusTarget)?.focus({ preventScroll: true });
    const pendingTranscript = state.anam.pendingTranscript;
    state.anam.pendingTranscript = "";
    if (pendingTranscript && state.anam.status === "live") queueMicrotask(() => handleAnamTranscript(pendingTranscript));
  }
}

function refreshJournalIsland() {
  if (state.section === "journal" && journalIslandManager) {
    journalIslandManager.update();
    return;
  }
  render();
}

async function sendJournalAssistantMessage(text) {
  const question = String(text || "").trim();
  const assistant = journalState.assistant;
  if (!question || assistant.pending) return;
  if (!state.tutor.providers.length) {
    assistant.error = "Nora no está configurada en este momento. Puedes revisar el catálogo y las validaciones localmente.";
    refreshJournalIsland();
    return;
  }
  const requestId = (assistant.requestId || 0) + 1;
  const controller = new AbortController();
  assistant.requestId = requestId;
  assistant.abortController = controller;
  assistant.error = "";
  assistant.open = true;
  assistant.messages.push({ role: "user", text: question }, { role: "assistant", text: "", streaming: true });
  assistant.messages = assistant.messages.slice(-20);
  assistant.pending = true;
  refreshJournalIsland();
  const responseMessage = assistant.messages.at(-1);
  const history = assistant.messages.slice(-10, -1).map(({ role, text: content }) => ({ role, content }));
  try {
    await requestTutorReply({
      message: question,
      context: { section: "advisor", mode: "herramientas", origin: "herramientas", toolKey: "journal", returnSection: "journal" },
      history,
      provider: state.tutor.provider || state.tutor.defaultProvider,
      signal: controller.signal,
      onMode: recordTutorReplyMode,
      onToken: (token) => {
        if (journalState.assistant.requestId !== requestId) return;
        responseMessage.text += token;
        const streamed = app.querySelector("[data-journal-assistant-stream]");
        if (streamed) streamed.textContent = responseMessage.text;
      },
    });
    if (journalState.assistant.requestId === requestId) responseMessage.streaming = false;
  } catch (error) {
    if (journalState.assistant.requestId !== requestId) return;
    responseMessage.streaming = false;
    responseMessage.text = error?.name === "AbortError" ? "Respuesta detenida. Puedes continuar cuando quieras." : "No pude obtener respuesta de Nora. Revisa la conexión o vuelve a intentarlo.";
    assistant.error = error?.name === "AbortError" ? "" : (error?.message || "No se pudo consultar a Nora.");
  } finally {
    if (journalState.assistant.requestId === requestId) {
      assistant.pending = false;
      assistant.abortController = null;
      refreshJournalIsland();
      app.querySelector("[data-journal-assistant-form] textarea")?.focus({ preventScroll: true });
    }
  }
}

function cancelJournalAssistant() {
  journalState.assistant.requestId += 1;
  journalState.assistant.abortController?.abort();
  journalState.assistant.abortController = null;
  journalState.assistant.pending = false;
  journalState.assistant.error = "";
  refreshJournalIsland();
}

function refreshLearningIsland() {
  if (isLearningSection() && learningIslandManager) {
    // Bloque 56: la actualización recrea el HTML de la isla; el vídeo
    // de Anam se guarda y se re-ancla para no perder la sesión en vivo.
    if (["live", "connecting"].includes(state.anam.status)) {
      const video = app.querySelector("[data-learning-island-host] [data-anam-video]");
      if (video) { preservedAnamVideo = video; video.remove(); }
    }
    learningIslandManager.update();
    attachPreservedAnamVideo();
    return;
  }
  render();
}

function refreshDiotIsland() {
  if (state.section === "diot" && diotIslandManager) {
    diotIslandManager.update();
    return;
  }
  render();
}

async function sendDiotAssistantMessage(text) {
  const question = String(text || "").trim();
  const assistant = diotState.assistant;
  if (!question || assistant.pending) return;
  if (!state.tutor.providers.length) {
    assistant.error = "Nora no está configurada en este momento. Puedes revisar el flujo y las incidencias localmente.";
    refreshDiotIsland();
    return;
  }
  const requestId = (assistant.requestId || 0) + 1;
  const controller = new AbortController();
  assistant.requestId = requestId;
  assistant.abortController = controller;
  assistant.error = "";
  assistant.open = true;
  assistant.messages.push({ role: "user", text: question }, { role: "assistant", text: "", streaming: true });
  assistant.messages = assistant.messages.slice(-20);
  assistant.pending = true;
  refreshDiotIsland();
  const responseMessage = assistant.messages.at(-1);
  const history = assistant.messages.slice(-10, -1).map(({ role, text: content }) => ({ role, content }));
  try {
    await requestTutorReply({
      message: question,
      context: { section: "advisor", mode: "herramientas", origin: "herramientas", toolKey: "diot", returnSection: "diot" },
      history,
      provider: state.tutor.provider || state.tutor.defaultProvider,
      signal: controller.signal,
      onMode: recordTutorReplyMode,
      onToken: (token) => {
        if (diotState.assistant.requestId !== requestId) return;
        responseMessage.text += token;
        const streamed = app.querySelector("[data-diot-assistant-stream]");
        if (streamed) streamed.textContent = responseMessage.text;
      },
    });
    if (diotState.assistant.requestId === requestId) responseMessage.streaming = false;
  } catch (error) {
    if (diotState.assistant.requestId !== requestId) return;
    responseMessage.streaming = false;
    responseMessage.text = error?.name === "AbortError" ? "Respuesta detenida. Puedes continuar cuando quieras." : "No pude obtener respuesta de Nora. Revisa la conexión o vuelve a intentarlo.";
    assistant.error = error?.name === "AbortError" ? "" : (error?.message || "No se pudo consultar a Nora.");
  } finally {
    if (diotState.assistant.requestId === requestId) {
      assistant.pending = false;
      assistant.abortController = null;
      refreshDiotIsland();
      app.querySelector("[data-diot-assistant-form] textarea")?.focus({ preventScroll: true });
    }
  }
}

function cancelDiotAssistant() {
  diotState.assistant.requestId += 1;
  diotState.assistant.abortController?.abort();
  diotState.assistant.abortController = null;
  diotState.assistant.pending = false;
  diotState.assistant.error = "";
  refreshDiotIsland();
}

function refreshPagosIsland() {
  if (state.section === "pagos" && pagosIslandManager) {
    pagosIslandManager.update();
    return;
  }
  render();
}

function refreshHibridoIsland() {
  sincronizadorHibrido.refrescar();
}

async function sendPagosAssistantMessage(text) {
  const question = String(text || "").trim();
  const assistant = pagosTablaState.assistant;
  if (!question || assistant.pending) return;
  if (!state.tutor.providers.length) {
    assistant.error = "Nora no está configurada en este momento. Puedes crear la tabla desde CFDI o a mano localmente.";
    refreshPagosIsland();
    return;
  }
  const requestId = (assistant.requestId || 0) + 1;
  const controller = new AbortController();
  assistant.requestId = requestId;
  assistant.abortController = controller;
  assistant.error = "";
  assistant.open = true;
  assistant.messages.push({ role: "user", text: question }, { role: "assistant", text: "", streaming: true });
  assistant.messages = assistant.messages.slice(-20);
  assistant.pending = true;
  refreshPagosIsland();
  const responseMessage = assistant.messages.at(-1);
  const history = assistant.messages.slice(-10, -1).map(({ role, text: content }) => ({ role, content }));
  try {
    await requestTutorReply({
      message: question,
      context: { section: "advisor", mode: "herramientas", origin: "herramientas", toolKey: "pagos-tabla", returnSection: "pagos" },
      history,
      provider: state.tutor.provider || state.tutor.defaultProvider,
      signal: controller.signal,
      onMode: recordTutorReplyMode,
      onToken: (token) => {
        if (pagosTablaState.assistant.requestId !== requestId) return;
        responseMessage.text += token;
        const streamed = app.querySelector("[data-pagos-assistant-stream]");
        if (streamed) streamed.textContent = responseMessage.text;
      },
    });
    if (pagosTablaState.assistant.requestId === requestId) responseMessage.streaming = false;
  } catch (error) {
    if (pagosTablaState.assistant.requestId !== requestId) return;
    responseMessage.streaming = false;
    responseMessage.text = error?.name === "AbortError" ? "Respuesta detenida. Puedes continuar cuando quieras." : "No pude obtener respuesta de Nora. Revisa la conexión o vuelve a intentarlo.";
    assistant.error = error?.name === "AbortError" ? "" : (error?.message || "No se pudo consultar a Nora.");
  } finally {
    if (pagosTablaState.assistant.requestId === requestId) {
      assistant.pending = false;
      assistant.abortController = null;
      refreshPagosIsland();
      app.querySelector("[data-pagos-assistant-form] textarea")?.focus({ preventScroll: true });
    }
  }
}

function cancelPagosAssistant() {
  pagosTablaState.assistant.requestId += 1;
  pagosTablaState.assistant.abortController?.abort();
  pagosTablaState.assistant.abortController = null;
  pagosTablaState.assistant.pending = false;
  pagosTablaState.assistant.error = "";
  refreshPagosIsland();
}

async function sendHibridoAssistantMessage(text) {
  const question = String(text || "").trim();
  const assistant = tablasHibridoState.assistant;
  if (!question || assistant.pending) return;
  if (!state.tutor.providers.length) {
    assistant.error = "Nora no está configurada en este momento. Puedes seguir trabajando en Pagos 2.0: elige un RFC y una sesión y sube el ZIP con los complementos.";
    refreshHibridoIsland();
    return;
  }
  const requestId = (assistant.requestId || 0) + 1;
  const controller = new AbortController();
  assistant.requestId = requestId;
  assistant.abortController = controller;
  assistant.error = "";
  assistant.open = true;
  assistant.messages.push({ role: "user", text: question }, { role: "assistant", text: "", streaming: true });
  assistant.messages = assistant.messages.slice(-20);
  assistant.pending = true;
  refreshHibridoIsland();
  const responseMessage = assistant.messages.at(-1);
  const history = assistant.messages.slice(-10, -1).map(({ role, text: content }) => ({ role, content }));
  // Reparación C — Nora en el Creador preguntaba sin contexto de
  // Pagos: el asistente de la isla no recibía pagosContext (sus
  // preguntas se tomaban por propuestas de tabla), así que el tutor
  // local respondía con conocimiento genérico y el remoto sin los
  // datos de la sesión. El contexto se construye desde la sesión
  // activa y su modelo cargado, como en el Asistente principal; el
  // token viaja para que el registro de uso y la exención de límite
  // puedan resolver la cuenta.
  const pagosContext = buildPagosContextForNora({ pregunta: question, desdeIsla: true });
  const remoteCredentials = await getAiRemoteCredentials().catch(() => ({}));
  const noraContext = { section: "advisor", mode: "herramientas", origin: "herramientas", toolKey: "tablas-hibrido", returnSection: "hibrido" };
  const onTokenHibrido = (token) => {
    if (tablasHibridoState.assistant.requestId !== requestId) return;
    responseMessage.text += token;
    const streamed = app.querySelector("[data-hibrido-assistant-stream]");
    if (streamed) streamed.textContent = responseMessage.text;
  };
  try {
    await requestTutorReply({
      message: question,
      context: noraContext,
      history,
      pagosContext,
      provider: state.tutor.provider || state.tutor.defaultProvider,
      signal: controller.signal,
      ...remoteCredentials,
      onMode: recordTutorReplyMode,
      onToken: onTokenHibrido,
    });
    if (tablasHibridoState.assistant.requestId === requestId) responseMessage.streaming = false;
  } catch (error) {
    if (tablasHibridoState.assistant.requestId !== requestId) return;
    // Reparación C — Si la vía remota falla antes de entregar nada,
    // la pregunta de Pagos se responde con el tutor local y el mismo
    // contexto de la sesión (las preguntas del Paso 8 se responden
    // por reglas desde el modelo cargado). Sin este repliegue, un
    // proveedor remoto sin fallback propio dejaba el chat sin
    // ninguna respuesta ("Revisa la conexión"). La cancelación del
    // usuario nunca dispara el repliegue.
    let respondidoLocal = false;
    if (error?.name !== "AbortError" && !responseMessage.text) {
      try {
        await requestLocalTutorReply({ message: question, context: noraContext, pagosContext, onToken: onTokenHibrido });
        respondidoLocal = true;
      } catch {
        respondidoLocal = false;
      }
    }
    responseMessage.streaming = false;
    if (respondidoLocal) {
      recordTutorReplyMode(LOCAL_PROVIDER.id, { fallback: true });
    } else {
      responseMessage.text = error?.name === "AbortError" ? "Respuesta detenida. Puedes continuar cuando quieras." : "No pude obtener respuesta de Nora. Revisa la conexión o vuelve a intentarlo.";
      assistant.error = error?.name === "AbortError" ? "" : (error?.message || "No se pudo consultar a Nora.");
    }
  } finally {
    if (tablasHibridoState.assistant.requestId === requestId) {
      assistant.pending = false;
      assistant.abortController = null;
      refreshHibridoIsland();
    }
  }
}

function cancelHibridoAssistant() {
  tablasHibridoState.assistant.requestId += 1;
  tablasHibridoState.assistant.abortController?.abort();
  tablasHibridoState.assistant.abortController = null;
  tablasHibridoState.assistant.pending = false;
  tablasHibridoState.assistant.error = "";
  refreshHibridoIsland();
}

async function stopAnamSession({ silent = false } = {}) {
  const controller = state.anam.abortController;
  state.anam.abortController = null;
  controller?.abort();
  const client = state.anam.client;
  state.anam.client = null;
  state.anam.status = "idle";
  state.anam.error = "";
  state.anam.activity = "";
  state.anam.lastUserMessageId = "";
  state.anam.pendingTranscript = "";
  state.tutor.abortController?.abort();
  state.openAssistant.abortController?.abort();
  try { await client?.stopStreaming?.(); } catch { /* El cliente pudo cerrarse por pérdida de red. */ }
  if (!silent) refreshClassroomVisual();
}

async function startAnamSession() {
  if (state.anam.status === "connecting" || state.anam.status === "live") return;
  state.anam.status = "connecting";
  state.anam.error = "";
  state.anam.activity = "";
  const controller = new AbortController();
  state.anam.abortController = controller;
  tutorSpeaker.stop();
  refreshClassroomVisual();
  try {
    const response = await fetch("/api/tutor/anam-session", {
      method: "POST",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => ({}));
    // Bloque 56: el límite (8 intentos/10 min) se responde con su causa
    // y su espera, no con el genérico del servidor: cada intento fallido
    // también cuenta, y reintentar sin esperar solo alarga el bloqueo.
    if (response.status === 429) throw new Error("Se alcanzó el límite de intentos (8 en 10 minutos). Espera unos minutos antes de reintentar: cada intento cuenta, incluso los fallidos.");
    if (!response.ok || typeof payload.sessionToken !== "string") throw new Error(payload.error || "No se pudo iniciar la sesión de Nora en vivo.");
    if (controller.signal.aborted) return;
    const { createClient, AnamEvent } = await import("/vendor/anam-sdk.js");
    const client = createClient(payload.sessionToken);
    state.anam.client = client;
    client.addListener(AnamEvent.CONNECTION_ESTABLISHED, () => {
      if (state.anam.client !== client) return;
      state.anam.status = "live";
      state.anam.activity = state.section === "course" ? "Nora está preparando la primera consigna." : "En vivo · puedes hablar o escribir a Nora.";
      refreshClassroomVisual();
      if (state.section === "course") narrateClassroomInstruction();
    });
    client.addListener(AnamEvent.MESSAGE_HISTORY_UPDATED, (messages) => {
      // Bloque 56: la transcripción también llega con el panel flotante
      // abierto, en cualquier sección.
      if (state.anam.client !== client || (!["course", "advisor"].includes(state.section) && !isAssistantPanelOpen()) || !Array.isArray(messages)) return;
      if (messages.at(-1)?.role === "persona" && !tutorBusy()) {
        state.anam.activity = "En vivo · puedes hablar cuando quieras.";
        refreshClassroomVisual();
      }
      const latestUser = [...messages].reverse().find((message) => message?.role === "user" && typeof message.content === "string");
      if (!latestUser || !latestUser.content.trim() || latestUser.id === state.anam.lastUserMessageId) return;
      state.anam.lastUserMessageId = latestUser.id;
      const transcript = latestUser.content.trim().slice(0, 2000);
      state.anam.activity = "Consulta recibida · Nora está preparando una respuesta.";
      if (tutorBusy()) {
        state.anam.pendingTranscript = transcript;
        const pendingConversation = state.tutor.pending ? state.tutor : state.openAssistant;
        pendingConversation.abortController?.abort();
      } else {
        handleAnamTranscript(transcript);
      }
    });
    client.addListener(AnamEvent.USER_SPEECH_STARTED, () => {
      if (state.anam.client !== client) return;
      state.anam.activity = "Te escucho. No compartas datos reales, personales o confidenciales.";
      refreshClassroomVisual();
    });
    client.addListener(AnamEvent.USER_SPEECH_ENDED, () => {
      if (state.anam.client !== client) return;
      state.anam.activity = "Procesando tu pregunta…";
      refreshClassroomVisual();
    });
    client.addListener(AnamEvent.MIC_PERMISSION_DENIED, () => {
      if (state.anam.client !== client) return;
      state.anam.client = null;
      state.anam.error = "No se concedió el micrófono. Puedes continuar por el chat o permitirlo en la configuración del navegador.";
      state.anam.status = "error";
      void client.stopStreaming().catch(() => {});
      refreshClassroomVisual();
    });
    client.addListener(AnamEvent.TALK_STREAM_INTERRUPTED, () => activeTutorConversation().abortController?.abort());
    client.addListener(AnamEvent.CONNECTION_CLOSED, () => {
      if (state.anam.client !== client) return;
      state.anam.client = null;
      state.anam.status = "idle";
      state.anam.activity = "La conexión en vivo terminó. Puedes volver a conectarte o seguir por chat.";
      refreshClassroomVisual();
    });
    await client.streamToVideoElement("nora-live-video");
    if (state.anam.client === client && state.anam.status === "connecting") {
      state.anam.status = "live";
      state.anam.activity = "En vivo · el micrófono está activo.";
      refreshClassroomVisual();
    }
  } catch (error) {
    if (error?.name === "AbortError") return;
    const client = state.anam.client;
    state.anam.client = null;
    try { await client?.stopStreaming?.(); } catch { /* Limpieza tras error de conexión. */ }
    state.anam.status = "error";
    state.anam.error = describeAnamStartError(error);
    refreshClassroomVisual();
  } finally {
    if (state.anam.abortController === controller) state.anam.abortController = null;
  }
}

// Bloque 56: el error de inicio se muestra tal cual en el panel (y en
// el aula y la página completa); cada causa conocida lleva su mensaje
// con el remedio, no un genérico. Causas cubiertas: micrófono denegado,
// límite de intentos (429), fallo de red al contactar el servidor y
// fallo de WebRTC en el teléfono (ICE / peer connection / inicio de la
// sesión del SDK). Los mensajes del servidor que ya son específicos
// (configuración, Anam no disponible) pasan tal cual.
function describeAnamStartError(error) {
  const message = typeof error?.message === "string" ? error.message : "";
  if (error?.name === "NotAllowedError" || /permission|permiso/i.test(message)) return "No se concedió el micrófono. Puedes continuar por el chat o permitirlo en la configuración del navegador.";
  if (message.startsWith("Se alcanzó el límite")) return message;
  if (message.startsWith("La sesión en vivo") || message.startsWith("Anam ") || message.startsWith("No se pudo conectar")) return message;
  if (error?.name === "TypeError" || /failed to fetch|network|load failed/i.test(message)) return "No se pudo contactar con el servidor de Nora en vivo. Revisa tu conexión a internet e inténtalo de nuevo.";
  if (/ice|peer connection|failed to start session|streamtovideo|video element/i.test(message)) return "No se pudo establecer la conexión de video en este teléfono. Revisa que el navegador tenga permiso de micrófono y que la red permita videollamadas (algunas redes Wi-Fi las bloquean); si sigue fallando, usa el chat escrito.";
  return "No se pudo conectar el avatar en vivo. Puedes continuar con el chat de Nora.";
}

// Bloque 56: el botón «Conectar avatar Anam» estaba definido pero sin
// manejador en ningún sitio: pulsarlo no hacía nada. Ahora alterna la
// sesión en el aula, en la página completa del Asistente y en el panel
// flotante (el vídeo vive en un solo lugar del DOM, el que esté visible).
async function toggleAnamSession() {
  if (state.anam.status === "live" || state.anam.status === "connecting") {
    await stopAnamSession();
    return;
  }
  await startAnamSession();
}

function logoMark() {
  return `<svg class="brand-mark" viewBox="0 0 48 48" aria-hidden="true"><path d="M7 15a3 3 0 0 1 3-3h10l4 4h14a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3z" fill="currentColor"/><path d="M15 23h18M15 28h18M15 33h9" stroke="#fffaf3" stroke-width="2" stroke-linecap="round"/><circle cx="35" cy="34" r="5" fill="#d8b26e"/><path d="M33 34h4" stroke="#7a2e3a" stroke-width="1.6" stroke-linecap="round"/></svg>`;
}

function sidebar() {
  const groupMarkup = categories.map((category) => {
    const items = exercises.filter((exercise) => exercise.category === category);
    if (!items.length) return "";
    return `<section class="nav-group" aria-label="${escapeHtml(category)}"><p class="nav-label">${escapeHtml(category)}</p>${items.map((exercise, index) => `
      <button class="nav-item ${state.section === "lab" && state.current === exercise.id ? "is-active" : ""}" type="button" data-nav="${exercise.id}" aria-current="${state.section === "lab" && state.current === exercise.id ? "page" : "false"}">
        <span class="nav-index">${String(index + 1).padStart(2, "0")}</span><span>${escapeHtml(exercise.title)}</span>${state.completed.has(exercise.id) ? '<span class="nav-done" aria-label="Completado">✓</span>' : ""}
      </button>`).join("")}</section>`;
  }).join("");

  return `<aside class="sidebar">
    <button class="brand-button" type="button" data-nav="home" aria-label="Ir al panel principal">
      ${logoMark()}<span class="brand-copy"><strong>ContaIA</strong><b>Aprende</b></span>
    </button>
    <div class="sidebar-divider"></div>
    <p class="nav-label sidebar-section-label">SECCIÓN 02 · CONTAIA APRENDE</p>
    <button class="nav-item nav-home ${state.section === "lab" && state.current === "home" ? "is-active" : ""}" type="button" data-nav="home" aria-current="${state.section === "lab" && state.current === "home" ? "page" : "false"}">
      <span class="home-glyph">${uiIcon("home")}</span><span>Inicio · Aprende</span>
    </button>
    <button class="nav-item ${state.section === "study" ? "is-active" : ""}" type="button" data-section="study" aria-current="${state.section === "study" ? "page" : "false"}">
      <span class="home-glyph">${uiIcon("book")}</span><span>Base de estudio</span>
    </button>
    ${groupMarkup}
    <div class="sidebar-bottom">
      <div class="folio-stamp"><span class="stamp-dot"></span><div><b>CASOS FICTICIOS</b><small>Sin datos de clientes</small></div></div>
      <a class="data-link" href="/data/transacciones-ficticias.csv" download>↓ Descargar datos de ejemplo</a>
    </div>
  </aside>`;
}

function mobileNavigation() {
  return `<nav class="mobile-bottom-nav" aria-label="Navegación móvil">
    <button type="button" class="mobile-nav-item ${state.section === "lab" ? "is-active" : ""}" data-nav="home" aria-current="${state.section === "lab" ? "page" : "false"}">${uiIcon("home")}<small>Inicio</small></button>
    <button type="button" class="mobile-nav-item ${state.section === "course" ? "is-active" : ""}" data-section="course" aria-current="${state.section === "course" ? "page" : "false"}">${uiIcon("book")}<small>Aprende</small></button>
    <button type="button" class="mobile-nav-item ${state.section === "study" ? "is-active" : ""}" data-section="study" aria-current="${state.section === "study" ? "page" : "false"}">${uiIcon("book")}<small>Estudio</small></button>
    <button type="button" class="mobile-nav-item ${["tools", "cfdi", "reconciliation", "journal", "diot", "workpapers", "monitor", "payroll", "downloads"].includes(state.section) ? "is-active" : ""}" data-section="tools" aria-current="${["tools", "cfdi", "reconciliation", "journal", "diot", "workpapers", "monitor", "payroll", "downloads"].includes(state.section) ? "page" : "false"}">${uiIcon("grid")}<small>Herramientas</small></button>
    <button type="button" class="mobile-nav-item ${state.section === "advisor" ? "is-active" : ""}" data-section="advisor" aria-current="${state.section === "advisor" ? "page" : "false"}">${uiIcon("nora")}<small>Nora</small></button>
  </nav>`;
}

function topbar() {
  const done = state.completed.size;
  const pageLabel = state.section === "course" ? "ContaIA Aprende · Aula" : state.section === "advisor" ? "Nora · Asistente" : state.section === "cfdi" ? "ContaIA Herramientas · CFDI" : state.section === "reconciliation" ? "ContaIA Herramientas · Conciliación" : state.section === "journal" ? "ContaIA Herramientas · Pólizas sugeridas" : state.section === "ledger" ? "ContaIA Herramientas · Libro diario" : state.section === "diot" ? "ContaIA Herramientas · DIOT asistida" : state.section === "workpapers" ? "ContaIA Herramientas · Papeles de trabajo IA" : state.section === "monitor" ? "ContaIA Herramientas · Monitor fiscal" : state.section === "pagos" ? "ContaIA Herramientas · Tablas de complementos de pago" : state.section === "hibrido" ? "ContaIA Herramientas · Creador de tablas híbrido" : state.section === "downloads" ? "ContaIA Herramientas · Descargas" : state.section === "tools" ? "ContaIA Herramientas" : state.section === "study" ? "Aprende · Base de estudio" : state.current === "home" ? "Aprende · Inicio" : "Aprende · Ejercicio";
  const activeClassIndex = Math.max(0, courseModules.findIndex(({ id }) => id === state.activeModuleId));
  const activeClassComplete = state.completedModules.has(courseModules[activeClassIndex]?.id);
  const nextClassIndex = activeClassComplete
    ? courseModules.findIndex(({ id }) => !state.completedModules.has(id))
    : courseModules.findIndex(({ id }, index) => index > activeClassIndex && !state.completedModules.has(id));
  const classOptions = courseModules.map((module, index) => {
    const isComplete = state.completedModules.has(module.id);
    const isActive = module.id === state.activeModuleId;
    const status = isComplete ? "Completada" : isActive ? "En curso" : index === nextClassIndex ? "Siguiente" : "Por empezar";
    const actionLabel = isActive ? isComplete ? "Revisar clase" : "Continuar clase" : "Abrir";
    return `<button type="button" class="class-menu-item ${isActive ? "is-active" : ""} ${isComplete ? "is-complete" : ""} ${index === nextClassIndex ? "is-next" : ""}" data-class-module="${escapeHtml(module.id)}" aria-current="${isActive ? "step" : "false"}"><span>${String(index + 1).padStart(2, "0")}</span><b>${escapeHtml(module.title)}</b><small class="class-menu-status">${status}</small><small class="class-menu-action">${actionLabel}</small><i aria-hidden="true">${isComplete ? "✓" : index === nextClassIndex ? "→" : ""}</i></button>`;
  }).join("");
  const sesionCrumb = state.exeSesion ? breadcrumbSesion(state.exeSesion) : null;
  const sesionBar = sesionCrumb ? `<span class="exe-sesion-breadcrumb" aria-label="Sesión activa"><span>${escapeHtml(sesionCrumb.contador)}</span><i aria-hidden="true">›</i><span>${escapeHtml(sesionCrumb.rfc)}</span><i aria-hidden="true">›</i><strong>${escapeHtml(sesionCrumb.sesion)}</strong><button type="button" class="exe-sesion-cambiar" data-action="exe-cambiar-sesion">Cambiar de sesión</button></span>` : "";
  const toolsActive = ["tools", "advisor", "cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor", "lab", "study", "downloads"].includes(state.section);
  const isToolsProduct = ["tools", "cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor", "downloads"].includes(state.section);
  // Desplegable de Herramientas en orden de flujo (Bloque 5):
  // CFDI → Pregunta a Nora → Conciliación → Pólizas → Libro diario → DIOT → Papeles → Monitor.
  const tools = [
    ["tools", "ContaIA Herramientas", "grid"],
    ["cfdi", "Analizador CFDI", "file"],
    ["advisor", "Pregunta a Nora", "nora"],
    ["reconciliation", "Conciliación bancaria", "grid"],
    ["journal", "Pólizas sugeridas", "check"],
    ["ledger", "Libro diario", "book"],
    ["diot", "DIOT asistida", "file"],
    ["workpapers", "Papeles de trabajo IA", "file"],
    ["monitor", "Monitor fiscal", "grid"],
    ["downloads", "Descargas", "upload"],
    ["lab", "Laboratorio práctico", "check"],
    ["study", "Base de estudio", "book"],
  ].map(([section, label, icon]) => `<button class="section-tab ${state.section === section ? "is-active" : ""}" type="button" data-section="${section}" aria-current="${state.section === section ? "page" : "false"}">${uiIcon(icon)}<span>${label}</span></button>`);
  const advisorToggle = state.section === "advisor" ? "" : `<button class="section-tab advisor-tab" type="button" data-action="tutor-toggle" aria-expanded="${!state.tutor.collapsed}" aria-controls="tutor-panel-body">${uiIcon("nora")}<span>Asesoría</span></button>`;
  return `<header class="topbar"><div class="breadcrumb"><button type="button" class="topbar-brand" data-nav="home" aria-label="ContaIA, ir a inicio"><img class="topbar-brand-logo" src="/brand/contaia-logo-64.png" alt="" aria-hidden="true" /><span>CONTAIA</span></button><i aria-hidden="true">/</i><strong>${pageLabel}</strong></div>${sesionBar}
    <nav class="section-tabs" aria-label="Secciones principales">
      <button class="section-tab ${state.section === "course" ? "is-active" : ""}" type="button" data-section="course" aria-current="${state.section === "course" ? "page" : "false"}"><b>01</b>${uiIcon("book")}<span>ContaIA Aprende</span></button>
      <details class="class-menu"><summary class="section-tab ${state.section === "course" ? "is-active" : ""}" aria-label="Abrir lista de clases" aria-expanded="false" aria-controls="section-classes"><b>02</b>${uiIcon("menu")}<span>Clases</span>${uiIcon("chevron")}</summary><div class="class-menu-popover" id="section-classes" role="group" aria-label="Ruta de las ${courseModules.length} clases">${classOptions}<p>${state.completedModules.size} de ${courseModules.length} clases completadas · clase actual ${String(activeClassIndex + 1).padStart(2, "0")} · ${currentUser() ? "avance guardado en tu cuenta" : "avance guardado localmente"}</p></div></details>
      <details class="tools-menu"><summary class="section-tab ${toolsActive ? "is-active" : ""}" aria-label="${toolsActive ? `Abrir herramientas; sección actual: ${pageLabel}` : "Abrir herramientas"}" aria-expanded="false" aria-controls="section-tools"><b>03</b>${uiIcon("grid")}<span>Herramientas</span>${uiIcon("chevron")}</summary><div class="tools-menu-popover" id="section-tools" aria-label="Secciones de ContaIA"><section class="tools-menu-group" role="group" aria-label="Herramientas de ContaIA"><p class="tools-menu-label">HERRAMIENTAS DE CONTAIA</p>${tools.slice(0, 10).join("")}</section><section class="tools-menu-group" role="group" aria-label="Práctica y estudio"><p class="tools-menu-label">PRÁCTICA Y ESTUDIO</p>${tools.slice(10).join("")}${advisorToggle}</section></div></details>
    </nav>
    <div class="topbar-right"><span class="edition"><span class="edition-dot"></span>${isToolsProduct ? "ContaIA Herramientas" : state.section === "advisor" ? "Nora · apoyo transversal" : "ContaIA Aprende"}</span>${state.section === "lab" ? `<span class="progress-mini"><b>${done}</b> / ${exercises.length} prácticas</span>` : ""}${pwaInstallControlHTML()}<span class="auth-controls">${renderAuthControls()}</span></div>
  </header>`;
}

function renderHomeLearningDashboard() {
  if (state.progressLoading) {
    return `<section class="home-learning-dashboard" aria-label="Progreso de aprendizaje">${skeletonProgress({ slowNote: true })}</section>`;
  }
  // Fase 4: la tarjeta se resuelve desde el progreso real (módulos y
  // prácticas ya registrados); sin progreso, la siguiente parada es la
  // primera de la ruta.
  const card = resolveContinueCard({
    completedModules: [...state.completedModules],
    completedExercises: [...state.completed],
    activeModuleId: state.activeModuleId,
  }, courseModules, exercises);
  const completedCount = card.completedModules;
  const totalCount = card.totalModules;
  const percent = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;
  const nextModule = card.nextModule;
  const route = courseModules.map((module, index) => {
    const complete = state.completedModules.has(module.id);
    const current = module.id === nextModule?.id && !complete;
    const status = complete ? "Completado" : current ? "En curso" : "Pendiente";
    return `<li class="home-route-step ${complete ? "is-complete" : ""} ${current ? "is-current" : ""}"><button type="button" data-class-module="${escapeHtml(module.id)}" aria-label="Abrir módulo ${index + 1}: ${escapeHtml(module.title)} · ${status}"><span>${complete ? "✓" : String(index + 1).padStart(2, "0")}</span><small>${escapeHtml(module.title)}</small></button></li>`;
  }).join("");
  const homeNoraAvatar = completedCount === totalCount ? "celebrating" : "idle";
  const nextPractice = card.nextExercise
    ? `<div class="home-next-practice"><div><span>PRÁCTICA SIGUIENTE</span><b>${escapeHtml(card.nextExercise.title)}</b></div><button type="button" class="button button-quiet" data-nav="${escapeHtml(card.nextExercise.id)}">Abrir práctica <span aria-hidden="true">→</span></button></div>`
    : `<p class="home-course-progress-copy">Prácticas completadas: ${card.completedExercises} de ${card.totalExercises}.</p>`;
  // Examen: solo aparece cuando se termina el curso. La regla es
  // courseExamUnlocked: solo se registra el cambio del último módulo
  // (modulo-10) como completado, con los 10 módulos terminados. Las
  // prácticas no lo desbloquean. Al marcar modulo-10, persistProgress()
  // guarda y sincroniza el avance y refreshLearningIsland() vuelve a
  // pintar este panel, así el botón aparece en ese momento.
  const examUnlocked = courseExamUnlocked({ completedModules: [...state.completedModules] }, courseModules);
  const examBlock = examUnlocked
    ? `<div class="home-next-module"><div><span>EXAMEN INTERACTIVO · CURSO TERMINADO</span><b>10 módulos · 30 preguntas · Apruebas con 24 de 30</b></div><a class="button button-primary" href="https://examen.contaia.site/">Examen interactivo <span aria-hidden="true">→</span></a></div>`
    : `<p class="home-course-progress-copy">El examen interactivo se abre cuando terminas el curso: completa el último módulo (Módulo 10) con los 10 módulos terminados.</p>`;
  return `<section class="home-learning-dashboard" aria-label="Progreso de aprendizaje"><div class="home-learning-top"><div class="home-learning-progress"><div class="home-learning-heading"><div><p class="eyebrow">TU CURSO · ${currentUser() ? "AVANCE EN TU CUENTA" : "AVANCE LOCAL"}</p><h2>Continúa donde lo dejaste</h2></div><span class="home-learning-count">${completedCount} / ${totalCount}</span></div><div class="home-course-progress-track" role="progressbar" aria-label="Módulos del curso completados" aria-valuenow="${completedCount}" aria-valuemin="0" aria-valuemax="${totalCount}"><span style="width:${percent}%"></span></div><p class="home-course-progress-copy">${completedCount === totalCount ? "Has completado los módulos disponibles; puedes volver a cualquiera para repasar." : `${completedCount} de ${totalCount} módulos completados · ${card.completedExercises} de ${card.totalExercises} prácticas completadas · ${currentUser() ? "tu avance se guarda en tu cuenta y en este dispositivo." : "este avance permanece en este navegador."}`}</p>${nextModule ? `<div class="home-next-module"><div><span>${completedCount === totalCount ? "REPASO RECOMENDADO" : "SIGUIENTE EN TU RUTA"}</span><b>${escapeHtml(nextModule.title)}</b></div><button type="button" class="button button-primary" data-class-module="${escapeHtml(nextModule.id)}">${completedCount === totalCount ? "Repasar módulo" : "Continuar módulo"} <span aria-hidden="true">→</span></button></div>` : `<p class="home-course-progress-copy">No hay módulos disponibles en esta vista.</p>`}${nextPractice}${examBlock}</div><aside class="home-nora-card"><img class="home-nora-avatar" src="/assets/nora/nora-${homeNoraAvatar}.webp" alt="" aria-hidden="true" loading="lazy"/><div><p class="eyebrow">NORA · GUÍA DE APRENDIZAJE</p><h3>¿Quieres aclarar el siguiente paso?</h3><p>Pregunta sobre un concepto o procedimiento; comparte información solo cuando tú quieras y evita datos fiscales identificables.</p><button type="button" class="home-nora-link" data-section="advisor">Consultar a Nora <span aria-hidden="true">↗</span></button></div></aside></div><ol class="home-course-route" aria-label="Ruta visual de módulos">${route}</ol></section>`;
}

function renderHome() {
  const done = state.completed.size;
  const percent = Math.round((done / exercises.length) * 100);
  const first = exercises.find((exercise) => !state.completed.has(exercise.id)) ?? exercises[0];
  return `<main id="contenido" class="content home-content" tabindex="-1">
    <div class="hero-kicker"><span class="kicker-rule"></span><span>APRENDER · PRACTICAR · VERIFICAR</span></div>
    <section class="hero-panel">
      <div class="hero-copy">
        <p class="eyebrow">IA aplicada a la contaduría · México</p>
        <h1>Primero intenta.<br><em>Luego verifica.</em></h1>
        <p class="hero-lede">Un laboratorio para practicar criterio contable con IA, usando ejercicios seguros y datos inventados. Sin atajos mágicos; con explicaciones que sí sirven.</p>
        <button class="button button-primary" type="button" data-nav="${first.id}">Empezar una práctica <span aria-hidden="true">↗</span></button>
      </div>
      <div class="hero-art hero-brand-art">
        <div class="hero-logo-card"><img src="/brand/contaia-logo-home.jpg" alt="ContaIA Herramientas fiscales" width="622" height="549" fetchpriority="high" decoding="async" /></div>
        <div class="hero-orbit hero-orbit-one" aria-hidden="true"></div><div class="hero-orbit hero-orbit-two" aria-hidden="true"></div><div class="hero-index" aria-hidden="true">01—09</div>
      </div>
      <div class="hero-footer"><span><i>01</i> Prueba con casos ficticios</span><span><i>02</i> Recibe pistas y retroalimentación</span><span><i>03</i> Revisa una solución modelo</span></div>
    </section>
    ${renderHomeLearningDashboard()}
    <section class="notice-strip" aria-label="Aviso de confidencialidad"><span class="notice-icon" aria-hidden="true">!</span><p><strong>Expediente seguro.</strong> No pegues información real, personal o confidencial. Los casos son educativos y no constituyen asesoría contable ni fiscal.</p><button type="button" data-nav="isr" class="notice-link">Ver el alcance <span aria-hidden="true">→</span></button></section>
    <section class="overview-row">
      <div class="section-heading"><div><p class="eyebrow">TU RECORRIDO</p><h2>Práctica en curso</h2></div><span class="count-pill">${done} de ${exercises.length} completadas</span></div>
      <div class="progress-track" role="progressbar" aria-label="Prácticas completadas" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${exercises.length}"><span style="width:${percent}%"></span></div>
      <div class="module-list">${exercises.map((exercise, index) => `<button class="module-row" type="button" data-nav="${exercise.id}">
        <span class="module-number">${String(index + 1).padStart(2, "0")}</span><span class="module-info"><small>${escapeHtml(exercise.category)} · práctica ficticia</small><strong>${escapeHtml(exercise.title)}</strong></span>
        <span class="module-status ${state.completed.has(exercise.id) ? "is-complete" : ""}">${state.completed.has(exercise.id) ? "Completada ✓" : "Abrir práctica →"}</span></button>`).join("")}</div>
    </section>
    <section class="method-note"><div class="method-label">MÉTODO DE TRABAJO <span>02 / 03</span></div><div><h2>La IA propone.<br/>Tu criterio dispone.</h2><p>Usa las respuestas de una herramienta como borrador. Confirma cálculos, evidencia y reglas aplicables antes de tomar decisiones o compartir conclusiones.</p></div><a href="/data/transacciones-ficticias.csv" download class="text-link">Explorar el conjunto de datos <span>↗</span></a></section>
    <p class="home-footnote">${escapeHtml(state.storageWarning || "Las respuestas y selecciones no se guardan; solo los módulos y prácticas completados permanecen en este navegador.")}</p>
  </main>`;
}

function cookieConsentStored() {
  try { return readCookieConsent() !== null; } catch { return false; }
}

function renderCookieBanner() {
  if (cookieConsentStored()) return "";
  return `<aside class="cookie-banner" role="region" aria-label="Aviso de cookies" data-cookie-banner>
    <p><strong>Usamos solo lo necesario.</strong> ContaIA no instala cookies de terceros ni de publicidad. Guardamos tu elección en este navegador. <a href="/cookies">Política de cookies</a></p>
    <div class="cookie-banner-actions"><button type="button" class="cookie-banner-accept" data-cookie-choice="accepted">Aceptar</button><button type="button" class="cookie-banner-reject" data-cookie-choice="rejected">Rechazar</button></div>
  </aside>`;
}

// Bloque 8: el flujo 1..7 como secciones grandes (estilo Resend), una
// por herramienta, con su icono animado, su ficha técnica del catálogo
// (misma fuente de verdad que el panel de Herramientas) y su enlace a
// la siguiente herramienta. El paso 7 agrupa Nómina y Monitor fiscal
// (ambos en revisión local).
function renderPublicToolFlow() {
  const sections = TOOL_FLOW_STEPS.map(({ toolIds }) => toolIds
    .map((toolId) => TOOL_DEFINITIONS.find((tool) => tool.id === toolId))
    .filter(Boolean)).flat().map((tool) => {
    const availability = TOOL_AVAILABILITY[tool.availability] ?? TOOL_AVAILABILITY.preparation;
    const nextTool = nextToolInFlow(tool.id);
    const nextLink = nextTool
      ? `<a class="public-flow-next" href="/descripcion/${escapeHtml(nextTool.descriptionSlug)}" aria-label="Siguiente paso: ${escapeHtml(nextTool.title)}">Siguiente herramienta: ${escapeHtml(nextTool.title)} <span aria-hidden="true">→</span></a>`
      : tool.id === "payroll"
        ? `<p class="public-flow-end">Es el último paso del flujo: Nómina ya calcula ISR e IMSS en revisión local.</p>`
        : `<p class="public-flow-end">Es el último paso del flujo: el Monitor ya muestra las alertas y vencimientos reales de esta sesión, y Nómina ya calcula ISR e IMSS en revisión local.</p>`;
    return `<section class="public-flow-section" data-reveal data-testid="public-flow-${escapeHtml(tool.id)}" aria-labelledby="public-flow-title-${escapeHtml(tool.id)}">
      <div class="public-flow-step-head">
        <span class="public-flow-icon" aria-hidden="true" data-reveal>${toolAnimatedIconHTML(tool.id)}</span>
        <p class="public-flow-eyebrow" data-reveal data-reveal-delay="60">${escapeHtml(tool.eyebrow)}</p>
        <h3 id="public-flow-title-${escapeHtml(tool.id)}" data-reveal data-reveal-delay="120">${escapeHtml(tool.title)}</h3>
        <p data-reveal data-reveal-delay="160"><span class="tools-card-step">Paso ${escapeHtml(tool.flowStep)} de 7</span> <span class="tools-card-status ${availability.className}">${escapeHtml(availability.label)}</span></p>
        <p class="public-flow-copy" data-reveal data-reveal-delay="200">${escapeHtml(tool.description)}</p>
        <small class="public-flow-detail" data-reveal data-reveal-delay="240">${escapeHtml(tool.detail)}</small>
      </div>
      <div data-reveal data-reveal-delay="120">${renderToolTechSheet(tool)}</div>
      <div class="public-flow-actions" data-reveal data-reveal-delay="200">
        <a class="public-card-cta" href="/descripcion/${escapeHtml(tool.descriptionSlug)}">Ver ficha completa <span aria-hidden="true">→</span></a>
        ${nextLink}
      </div>
    </section>`;
  }).join("");
  return `<section class="public-flow" aria-labelledby="public-flow-title" data-reveal>
    <p class="public-lead-eyebrow" data-reveal>RECORRIDO RECOMENDADO</p>
    <h2 id="public-flow-title" data-reveal data-reveal-delay="80">Siete pasos, once herramientas</h2>
    <p class="public-flow-copy" data-reveal data-reveal-delay="160">Once herramientas en siete pasos: el paso 2 reúne Asistente IA CFDI, Tablas de complementos de pago y Creador de tablas híbrido, el paso 4 reúne Pólizas y Libro diario, y el paso 7 reúne Nómina y Monitor. Empieza por tus CFDI, pregunta a Nora, arma tus tablas, concilia el banco, prepara pólizas y tu libro diario, y la DIOT, y cierra con papeles de trabajo y el Monitor. El Monitor ya muestra las alertas y vencimientos reales de esta sesión, y Nómina ya calcula ISR e IMSS en revisión local.</p>
    <div class="public-flow-steps">${sections}</div>
  </section>`;
}

// Contador de herramientas por estado, desde el catálogo (misma fuente
// que el panel de Herramientas y las fichas de /descripcion/*).
function renderPublicToolCounts() {
  return formatToolCounts();
}

// Demo CFDI en vivo de la landing (Bloque 8): ejecuta el analizador
// real sobre el ejemplo ficticio, sin re-renderizar toda la página
// (el resultado vive en el DOM hasta el siguiente render).
async function runPublicCfdiDemo() {
  const host = app.querySelector("[data-cfdi-demo-result]");
  if (!host) return;
  host.innerHTML = `<p class="public-demo-empty" role="status">Analizando el ejemplo ficticio…</p>`;
  try {
    const { runCfdiDemo, cfdiDemoResultHTML } = await import("./landing/cfdi-demo.js");
    host.innerHTML = cfdiDemoResultHTML(await runCfdiDemo());
  } catch {
    host.innerHTML = `<p class="public-demo-empty" role="status">No se pudo analizar el ejemplo en este navegador. El analizador con tus archivos se usa dentro de Herramientas, tras iniciar sesión.</p>`;
  }
}

// Feed público de avisos (Bloque 27): carga data/feed.json y rellena
// el hueco de la landing. Si el archivo falta o falla, la sección
// muestra el estado vacío honesto del módulo, nunca un error.
async function loadPublicFeed() {
  const host = app.querySelector("[data-feed-host]");
  if (!host || host.dataset.feedLoaded) return;
  host.dataset.feedLoaded = "true";
  try {
    const { loadFeedItems, renderFeedSection } = await import("./landing/feed.js");
    host.innerHTML = renderFeedSection(await loadFeedItems());
    initPublicReveal(app);
  } catch {
    host.innerHTML = `<p class="public-feed-empty" role="status">No se pudieron cargar los avisos en este momento. Intenta recargar la página.</p>`;
  }
}

// Bloque 45: un visitante que llega con #cfdi, #nora, #clases o
// #herramientas veía solo la portada, sin saber que esa sección vive
// dentro de la app y requiere iniciar sesión. El aviso lo explica sin
// muro agresivo y enlaza a la ficha pública de esa sección.
const PUBLIC_HASH_TARGETS = Object.freeze({
  cfdi: ["el analizador CFDI", "/descripcion/cfdi"],
  nora: ["el Asistente de Nora", "/descripcion/asistente"],
  clases: ["las clases de Aprende", "/descripcion/curso"],
  herramientas: ["las herramientas", "/descripcion/cfdi"],
});

function renderPublicHashNotice() {
  const hash = (location.hash || "").replace(/^#/, "").toLowerCase();
  const target = PUBLIC_HASH_TARGETS[hash];
  if (!target) return "";
  const [label, href] = target;
  return `<p class="public-hash-notice" role="status">Buscabas ${escapeHtml(label)}: esa sección vive dentro de la app y requiere iniciar sesión. Puedes ver <a href="${href}">su ficha pública</a> o <a href="/registro">crear una cuenta</a>.</p>`;
}

function renderPublicLanding() {
  // Bloque 8: landing oscura estilo Resend (petróleo casi negro, serif
  // grande, secciones con reveal). Solo la landing cambia: las páginas
  // /descripcion/* y la app interna mantienen el sistema claro.
  const trustDoes = TOOL_DEFINITIONS.filter((tool) => ["ready", "local-review"].includes(tool.availability))
    .map((tool) => `<li><b>${escapeHtml(tool.title)}:</b> ${escapeHtml(tool.verifies)}</li>`).join("");
  const trustNot = TOOL_DEFINITIONS
    .map((tool) => `<li><b>${escapeHtml(tool.title)}:</b> ${escapeHtml(tool.notDoes)}</li>`).join("");
  return `<div class="public-landing public-landing--dark">
    ${landingBackgroundHTML()}
    <header class="public-header">
      <a class="public-brand" href="/" aria-label="ContaIA, inicio">${brandLogoHTML()}<span>Conta<span>IA</span></span></a>
      <nav class="public-nav" aria-label="Productos de ContaIA"><a href="#aprende">Aprende</a><a href="#herramientas">Herramientas</a><a href="#nora">Nora</a></nav>
      <button class="public-login" type="button" data-action="auth-toggle">Iniciar sesión</button>
    </header>
    <main id="contenido" class="public-main" tabindex="-1">
      ${renderPublicHashNotice()}
      <section class="public-hero" aria-labelledby="public-title" data-reveal>
        <p class="public-kicker" data-reveal><i aria-hidden="true"></i> CONTAIA · APRENDIZAJE Y HERRAMIENTAS FISCALES</p>
        <div class="hero-title-neon" data-testid="hero-title-neon" data-reveal data-reveal-delay="80"><h1 id="public-title"><span class="hero-title-word">Dos maneras</span> de avanzar con <span class="hero-title-word hero-title-word--late">ContaIA</span>.</h1></div>
        <p class="public-lede" data-reveal data-reveal-delay="160">Aprende con una ruta guiada o entra a herramientas para trabajar con CFDI. Cada producto tiene un propósito claro; Nora acompaña la experiencia donde necesites orientación.</p>
        <div class="public-hero-actions" data-reveal data-reveal-delay="240">
          <a class="public-primary-cta" href="#productos">Conoce los productos <span aria-hidden="true">↓</span></a>
          <a class="public-secondary-cta" href="#demo-cfdi">Probar el analizador <span aria-hidden="true">→</span></a>
        </div>
        <button type="button" class="hero-title-neon-toggle" data-action="hero-title-neon-toggle" aria-pressed="false" aria-label="Pausar la animación neón del título">Pausar animación ❚❚</button>
        <div class="public-hero-art" data-reveal data-reveal-delay="200">${promoVideoHTML()}</div>
      </section>
      <section class="public-signup-card" id="crear-cuenta" aria-labelledby="public-signup-title" data-reveal>
        <div class="public-signup-copy" data-reveal><p class="public-lead-eyebrow">EMPIEZA GRATIS</p><h2 id="public-signup-title">Crea tu cuenta gratis</h2><p>Déjanos tu correo y elige por dónde empezar. Te llevamos al registro con esa ruta seleccionada.</p></div>
        <div data-reveal data-reveal-delay="120">${renderInterestForm()}</div>
      </section>
      <section id="productos" class="public-card-grid public-product-grid" aria-label="Los dos productos de ContaIA" data-reveal>
        <article id="herramientas" class="public-card public-card-cfdi public-product-card" data-reveal>
          <div class="public-card-top"><span class="public-card-icon" aria-hidden="true">${uiIcon("file")}</span><span class="public-card-label">PRODUCTO 01 · OPERACIÓN</span></div>
          <p class="public-product-name">ContaIA</p><h2>Herramientas</h2>
          <p class="public-card-copy">Analiza CFDI XML y ZIP en tu navegador, revisa relaciones de pagos y consulta hallazgos para decidir qué verificar.</p>
          <p class="public-card-note"><span aria-hidden="true">◈</span> CFDI y su Asistente IA están listos. Pólizas, Conciliación, Libro diario, DIOT y Papeles son revisión local y se guardan en tu cuenta con sesión. El Monitor agrega las señales de esta sesión. Nómina ya calcula ISR e IMSS en revisión local.</p>
          <a class="public-card-cta" href="/descripcion/cfdi">Explorar ContaIA Herramientas <span aria-hidden="true">→</span></a>
        </article>
        <article id="aprende" class="public-card public-card-course public-product-card" data-reveal data-reveal-delay="120">
          <div class="public-card-top"><span class="public-card-icon" aria-hidden="true">${uiIcon("book")}</span><span class="public-card-label">PRODUCTO 02 · FORMACIÓN</span></div>
          <p class="public-product-name">ContaIA</p><h2>Aprende</h2>
          <p class="public-card-copy">Desarrolla criterio con diez módulos semanales, práctica guiada con casos ficticios y una ruta de 40 horas acompañada por Nora.</p>
          <p class="public-card-note"><span aria-hidden="true">✦</span> Retoma el recorrido y consulta ${currentUser() ? "tu avance, guardado en tu cuenta." : "el avance guardado localmente en este navegador."}</p>
          <a class="public-card-cta" href="/descripcion/curso">Explorar ContaIA Aprende <span aria-hidden="true">→</span></a>
        </article>
      </section>
      <section id="demo-cfdi" class="public-demo" aria-labelledby="public-demo-title" data-reveal>
        <p class="public-lead-eyebrow" data-reveal>PRUÉBALO SIN REGISTRO</p>
        <h2 id="public-demo-title" data-reveal data-reveal-delay="80">El analizador, en vivo</h2>
        <p class="public-demo-copy" data-reveal data-reveal-delay="160">Una demostración con un CFDI 4.0 ficticio, analizado aquí mismo con el mismo analizador de Herramientas. Nada se envía al servidor. El analizador con tus archivos se usa dentro de Herramientas, tras iniciar sesión.</p>
        <button class="public-primary-cta" type="button" data-action="cfdi-demo-run" data-reveal data-reveal-delay="240">Analizar ejemplo ficticio <span aria-hidden="true">→</span></button>
        <div data-cfdi-demo-result aria-live="polite" data-reveal data-reveal-delay="280"><p class="public-demo-empty">Pulsa el botón para ver el resultado real del análisis.</p></div>
        <p class="public-demo-copy" data-reveal data-reveal-delay="320">¿Te convence? <a href="/registro">Crea tu cuenta para analizar tus propios CFDI y guardar tu historial</a></p>
        ${cfdiDemoVideoHTML()}
      </section>
      <section class="public-feed" id="avisos" aria-labelledby="public-feed-title" data-reveal>
        <div data-feed-host>${skeletonStudyList(2, { slowNote: true })}</div>
      </section>
      ${renderPublicToolFlow()}
      <section class="public-trust" aria-labelledby="public-trust-title" data-reveal>
        <p class="public-lead-eyebrow" data-reveal>CONFIANZA FISCAL</p>
        <h2 id="public-trust-title" data-reveal data-reveal-delay="80">Lo que hace, y lo que no hace</h2>
        <p class="public-trust-count" data-reveal data-reveal-delay="160">${renderPublicToolCounts()}</p>
        <div class="public-trust-grid">
          <div data-reveal data-reveal-delay="200"><h3>Qué hace ContaIA</h3><ul>${trustDoes}</ul></div>
          <div data-reveal data-reveal-delay="280"><h3>Qué NO hace</h3><ul>${trustNot}</ul></div>
        </div>
      </section>
      <p class="public-product-support" id="nora" data-reveal>Nora acompaña el aprendizaje y también puede responder preguntas abiertas. <a href="/descripcion/asistente">Conoce el Asistente de Nora <span aria-hidden="true">↗</span></a></p>
      <p class="public-privacy-note" data-reveal>Aprende y prueba con responsabilidad. Usa ejemplos ficticios y revisa los resultados antes de aplicarlos a tu trabajo.</p>
      <aside class="public-disclaimer" role="note" aria-label="Aviso importante" data-reveal><strong>ContaIA es un proyecto educativo.</strong> Su contenido, cálculos y respuestas de Nora <strong>no son asesoría fiscal, contable ni legal</strong>: son orientación para practicar con casos ficticios. Verifica siempre en las fuentes oficiales, como el SAT, antes de aplicar algo a una situación real. <a href="/terminos">Lee los Términos de uso</a></aside>
      <section class="public-lead-reminder" aria-label="Crear una cuenta" data-reveal>
        <p data-reveal><b>¿Ya sabes por dónde empezar?</b> Crea tu cuenta y elige tu ruta.</p>
        <a class="public-primary-cta" href="#crear-cuenta" data-reveal data-reveal-delay="120">Crear tu cuenta <span aria-hidden="true">→</span></a>
      </section>
      <section class="public-faq" aria-labelledby="public-faq-title" data-reveal>
        <div class="public-faq-heading" data-reveal><p class="public-lead-eyebrow">CONOCE CONTAIA</p><h2 id="public-faq-title">Preguntas frecuentes</h2><p>Qué puedes hacer y cómo empezar.</p></div>
        <div class="public-faq-list">
          <details class="public-faq-item" data-reveal><summary>¿Qué incluye ContaIA Herramientas?</summary><div class="public-faq-answer"><p>El analizador CFDI lee archivos XML o ZIP, organiza facturas, pagos y conceptos, relaciona complementos de pago con facturas y señala diferencias o alertas aritméticas para revisar. El procesamiento del XML ocurre localmente en tu navegador. A petición puedes validar el estado de cada CFDI ante el SAT (Vigente o Cancelado); esa consulta confirma el estado del folio, no que los importes estén bien, y no es un dictamen profesional.</p></div></details>
          <details class="public-faq-item" data-reveal data-reveal-delay="80"><summary>¿Cómo se integra Anam en el aprendizaje?</summary><div class="public-faq-answer"><p>Anam es un acompañamiento opcional con voz y video para apoyar la experiencia formativa junto a Nora. Se activa solo cuando tú lo decides y concedas los permisos necesarios; no sustituye las prácticas ni el criterio profesional.</p></div></details>
          <details class="public-faq-item" data-reveal data-reveal-delay="160"><summary>¿Qué incluye ContaIA Aprende?</summary><div class="public-faq-answer"><p>El curso tiene diez módulos semanales y 40 horas. Cada clase alterna activación, explicación, práctica guiada con casos ficticios, revisión y cierre. Nora acompaña el recorrido; Anam puede integrarse de forma opcional. Avanza paso a paso y revisa tu progreso${currentUser() ? " en tu cuenta." : " en este navegador."}</p></div></details>
          <details class="public-faq-item" data-reveal data-reveal-delay="240"><summary>¿Qué módulos están disponibles hoy?</summary><div class="public-faq-answer"><p>CFDI y su Asistente están listos. Pólizas, Conciliación, Libro diario, DIOT y Papeles son revisión local: con sesión se guardan en tu cuenta y sin sesión solo viven en esta pestaña. El Monitor fiscal agrega las señales de esta sesión. Papeles está en Fase 2 real, con exportación XLSX. Nómina ya calcula el neto mensual con ISR, subsidio e IMSS en revisión local, y su borrador se guarda en tu cuenta con sesión. El Centro de herramientas indica la disponibilidad de cada herramienta.</p></div></details>
          <details class="public-faq-item" data-reveal data-reveal-delay="320"><summary>¿Dónde puedo consultar a Nora?</summary><div class="public-faq-answer"><p>Nora acompaña el aprendizaje y también está disponible en el Asistente de Nora para preguntas fuera de una clase. Requiere cuenta. Comparte solo casos ficticios o información anonimizada; no es asesoría profesional.</p></div></details>
        </div>
      </section>
    </main>
    <footer class="public-footer"><span>© 2026 ContaIA</span><a href="/terminos">Términos</a><a href="/privacidad">Privacidad</a><a href="/cookies">Cookies</a><a href="/contacto">Contacto</a><a href="/ayuda">Ayuda</a><a href="/registro">Crear una cuenta</a></footer>
    ${renderCookieBanner()}
    ${renderAuthPanel()}
  </div>`;
}

const PUBLIC_FEATURES = Object.freeze({
  cfdi: {
    eyebrow: "CONTAIA HERRAMIENTAS · CFDI",
    title: "Revisa tus comprobantes con más claridad y control.",
    summary: "Lee archivos XML o ZIP, relaciona complementos de pago con facturas y localiza diferencias para revisar. El análisis se realiza localmente en tu navegador.",
    icon: "file",
    bullets: ["Analiza uno o varios XML, o un archivo ZIP, localmente en el navegador.", "Consulta resúmenes de facturas, pagos y conceptos.", "Usa el Asistente IA CFDI después del análisis para revisar alertas y siguientes pasos; otros módulos se habilitarán cuando estén listos."],
    note: "El análisis del XML es local y no es un dictamen profesional. A petición puedes validar el estado de cada CFDI ante el SAT (Vigente o Cancelado); esa consulta confirma el estado del folio, no que los importes estén bien. El XML no se envía al servidor; si eliges guardar un resultado, algunos datos identificatorios pueden quedar en tu cuenta privada.",
    cta: "Crear cuenta y explorar Herramientas",
  },
  asistente: {
    eyebrow: "ASISTENTE · NORA",
    title: "Conversa con Nora sobre tus dudas contables.",
    summary: "Usa este espacio para explorar preguntas de contabilidad y temas fiscales con México como contexto, sin seguir una práctica predeterminada. Requiere cuenta.",
    icon: "nora",
    bullets: ["Plantea preguntas abiertas de contabilidad y fiscalidad.", "Pide explicaciones, ejemplos y puntos que conviene verificar.", "Usa respuestas como orientación; conserva tu propio criterio profesional."],
    note: "Las preguntas se procesan mediante el proveedor de IA configurado. No incluyas información personal, fiscal ni confidencial.",
    cta: "Crear cuenta y explorar el asistente",
  },
  curso: {
    eyebrow: "CONTAIA APRENDE · RUTA GUIADA",
    title: "Aprende IA aplicada a la práctica contable.",
    summary: "Recorre diez módulos semanales —40 horas en total— con conceptos, prácticas guiadas, revisión y cierre. Anam puede integrarse como acompañamiento opcional durante el aprendizaje.",
    icon: "book",
    bullets: ["Diez módulos organizados en una ruta de diez semanas.", "Prácticas contables guiadas con apoyo de Nora.", "Integra Anam de forma opcional y consulta tu avance en este navegador."],
    note: "Es un curso educativo, no asesoría profesional, contable, fiscal, laboral ni legal. Anam es opcional y requiere que concedas los permisos de audio o video que decidas usar.",
    cta: "Crear cuenta y empezar Aprende",
  },
  conciliacion: {
    eyebrow: "CONTAIA HERRAMIENTAS · BANCOS",
    title: "Concilia el banco sin conectar tu cuenta.",
    summary: "Carga CSV o Excel en el navegador y revisa candidatos provisionales contra facturas o pagos CFDI ya analizados.",
    icon: "file",
    bullets: ["Carga un extracto CSV o Excel y mapea sus columnas.", "Revisa sugerencias contra CFDI por importe, fecha y signo.", "Confirma o rechaza cada candidata y descarga las decisiones en CSV.", "El archivo no se envía ni conecta una cuenta bancaria."],
    note: "Es revisión local: el extracto se guarda en tu cuenta; las decisiones, solo en esta pestaña. No solicita credenciales bancarias.",
    cta: "Crear cuenta y abrir la conciliación",
  },
  polizas: {
    eyebrow: "CONTAIA HERRAMIENTAS · CONTABILIDAD",
    title: "Pólizas sugeridas para revisar y contabilizar con control.",
    summary: "Genera borradores locales desde CFDI y movimientos seleccionados, configura cuentas y revisa cargos = abonos antes de aprobar.",
    icon: "file",
    bullets: ["Genera borradores desde CFDI y movimientos de la sesión.", "Audita el ciclo CFDI y que cargos = abonos en centavos.", "La aprobación es local: nada se contabiliza automáticamente; al pulsar Contabilizar se crea el asiento en Libro diario."],
    note: "Contabilizar crea el asiento en Libro diario. Se guarda en tu cuenta. Requiere aprobación humana.",
    cta: "Crear cuenta y abrir las pólizas",
  },
  "libro-diario": {
    eyebrow: "CONTAIA HERRAMIENTAS · CONTABILIDAD",
    title: "Crea asientos de diario a mano, con la balanza en vivo.",
    summary: "Elige el origen, agrega líneas de debe y haber con cuentas del catálogo, revisa la balanza Debe = Haber y las cuentas T, y guarda el borrador en tu cuenta.",
    icon: "file",
    bullets: ["Asistente en 4 pasos: origen, líneas, revisión y confirmación.", "La barra Debe/Haber se mueve en vivo y solo deja confirmar cuando cuadra al centavo.", "La página de diario y las cuentas T muestran el mismo asiento."],
    note: "Revisión local: el borrador se guarda en tu cuenta. No contabiliza ni exporta asientos.",
    cta: "Crear cuenta y abrir el libro diario",
  },
  diot: {
    eyebrow: "CONTAIA HERRAMIENTAS · IVA",
    title: "Prepara tu DIOT en 5 pasos, en local.",
    summary: "Prepara localmente operaciones con terceros e IVA desde CFDI seleccionados y descarga el archivo oficial en formato del SAT para presentarlo en su portal.",
    icon: "file",
    bullets: ["Selecciona CFDI con IVA de operaciones con terceros.", "Clasifica y revisa faltantes en 5 pasos.", "Descarga el archivo oficial .txt (54 campos) para el portal del SAT."],
    note: "Genera el archivo; la presentación la haces tú en el portal del SAT. No valida el archivo ante el SAT ni presenta la declaración por ti.",
    cta: "Crear cuenta y preparar la DIOT",
  },
  "papeles-trabajo": {
    eyebrow: "CONTAIA HERRAMIENTAS · REPORTES",
    title: "Papeles de trabajo: IVA, auditoría y caja ya son reales.",
    summary: "Construye papeles de IVA, auditoría y caja con tus CFDI autorizados, con cálculo en centavos, fórmulas reales y exportación XLSX; la demo ficticia sigue disponible como modo «Práctica».",
    icon: "file",
    bullets: ["Construye papeles de IVA, auditoría y caja con tus CFDI autorizados.", "Cálculo en centavos con procedencia por celda y fórmulas reales.", "Descarga el XLSX y confirma el papel en tu cuenta. La demo ficticia sigue disponible como modo «Práctica», separada del papel real."],
    note: "Fase 2 real con guardado en tu cuenta: no contabiliza.",
    cta: "Crear cuenta y abrir Papeles de trabajo",
  },
  nomina: {
    eyebrow: "CONTAIA HERRAMIENTAS · REVISIÓN LOCAL",
    title: "Nómina: el neto mensual ya se calcula en revisión local.",
    summary: "Calcula el neto mensual de un trabajador: ISR con la tarifa 2026, subsidio para el empleo y cuota obrera IMSS, con el desglose completo y el borrador guardado en tu cuenta.",
    icon: "file",
    bullets: ["Calcula ISR, subsidio para el empleo y cuota obrera IMSS en centavos.", "Muestra el desglose por renglón de la tarifa y por ramo del IMSS, con el neto a pagar.", "Guarda el borrador en tu cuenta; sin sesión solo vive en esta pestaña."],
    note: "Solo cálculo: no timbra recibos ni genera CFDI de nómina, y no aplica las exenciones de ley a prima vacacional ni a horas extras.",
    cta: "Crear cuenta y calcular la nómina",
  },
  monitor: {
    eyebrow: "CONTAIA HERRAMIENTAS · REVISIÓN LOCAL",
    title: "Monitor fiscal: alertas y vencimientos reales de esta sesión.",
    summary: "El Monitor agrega las alertas reales de CFDI, Pólizas, Conciliación, DIOT y Papeles, con su severidad y su herramienta de origen, más los vencimientos del calendario fiscal general.",
    icon: "file",
    bullets: ["Alertas reales de las cinco herramientas, con severidad y origen.", "Tablero de contadores por severidad y vencimientos próximos.", "Sin datos cargados muestra «Sin datos»: no inventa alertas."],
    note: "Es revisión local: no valida ante el SAT, no presenta declaraciones y no contabiliza. Con sesión iniciada, las alertas se guardan en tu cuenta y se restauran al volver.",
    cta: "Crear cuenta y abrir el Monitor",
  },
  "tablas-pagos": {
    eyebrow: "CONTAIA HERRAMIENTAS · REVISIÓN LOCAL",
    title: "Tablas de complementos de pago: tu Excel con diferencia aritmética.",
    summary: "Crea la tabla Excel de complementos de pago (CFDI tipo P) desde el análisis CFDI, a mano o con Nora: revisa la diferencia aritmética de cada fila y descarga el Excel con fórmulas.",
    icon: "file",
    bullets: ["Columnas de la foto: emisión, emisor, pago, IVA 16%, documento relacionado con serie y folio, parcialidad y saldos.", "Diferencia aritmética por fila (saldo anterior − pagado − insoluto) con estado OK/Revisar.", "Excel (.xlsx) con fórmulas reales, hoja de resumen e instrucciones; CSV de respaldo."],
    note: "Hoja de trabajo local: no es declaración ni presentación ante el SAT. Nora propone filas y tú confirmas antes de exportar.",
    cta: "Crear cuenta y armar la tabla",
  },
  "tablas-hibrido": {
    eyebrow: "CONTAIA HERRAMIENTAS · REVISIÓN LOCAL",
    title: "Creador de Pagos 2.0: elige RFC y sesión, sube el ZIP y revisa tus pagos.",
    summary: "Elige tu RFC y tu sesión, sube el ZIP de complementos de pago (CFDI tipo P) y trabaja las cuatro vistas — Resumen, Detalle, Registro y Catálogo — con validaciones V1–V8, libro diario derivado y Excel con fórmulas vivas. Nora responde solo con los datos de tu sesión activa.",
    icon: "file",
    bullets: ["Elige RFC y sesión o clasificación, sube el ZIP y revisa el Resumen con sus indicadores y la distribución por forma de pago.", "Detalle con saldos e insolutos, Registro de pagos y Catálogo de escenarios, con validaciones V1–V8 fila por fila.", "Pregúntale a Nora por saldos, formas de pago, el libro diario de un periodo o una anomalía, y descarga el Excel (.xlsx) con fórmulas vivas."],
    note: "Hoja de trabajo local: no es declaración ni presentación ante el SAT. Sin sesión activa no se muestra ningún dato de pagos y Nora no inventa cifras. Aviso: en la Fase 6, las plantillas CFDI, Conciliación, Pólizas, Libro diario y En blanco se retiran del Creador y Pagos 2.0 queda como único flujo.",
    cta: "Crear cuenta y abrir Pagos 2.0",
  },
});

function renderPublicFeaturePage(featureId) {
  const feature = PUBLIC_FEATURES[featureId];
  if (!feature) return "";
  // Bloque 6: cada página /descripcion/<herramienta> muestra la ficha técnica
  // completa del catálogo (misma fuente de verdad que el panel de Herramientas),
  // no solo la versión corta. Las de curso no son herramientas: enlazan a su
  // sección real en la página principal.
  const toolSlug = FEATURE_TOOL[featureId];
  const tool = toolSlug ? toolByDescriptionSlug(toolSlug) : null;
  const featureSheet = tool ? renderToolFeatureSheet(tool) : "";
  const courseLink = featureId === "curso"
    ? `<p class="public-description-bottom"><a href="/#aprende">Ver la ruta de Aprende en la página principal</a></p>`
    : "";
  const bullets = feature.bullets.map((item) => `<li><span aria-hidden="true">✓</span>${escapeHtml(item)}</li>`).join("");
  const destination = encodeURIComponent(featureId);
  return `<div class="public-landing public-feature-page">
    <header class="public-header">
      <a class="public-brand" href="/" aria-label="ContaIA, inicio">${brandLogoHTML()}<span>Conta<span>IA</span></span></a>
      <nav class="public-nav" aria-label="Productos de ContaIA"><a href="/#aprende">Aprende</a><a href="/#herramientas">Herramientas</a><a href="/#nora">Nora</a></nav>
      <button class="public-login" type="button" data-action="auth-toggle">Iniciar sesión</button>
    </header>
    <main id="contenido" class="public-main public-description-main" tabindex="-1">
      <a class="public-back-link" href="/">← Volver a ContaIA</a>
      <section class="public-description-hero" aria-labelledby="feature-title">
        <span class="public-description-icon" aria-hidden="true">${uiIcon(feature.icon)}</span>
        <p class="public-kicker">${escapeHtml(feature.eyebrow)}</p>
        <h1 id="feature-title">${escapeHtml(feature.title)}</h1>
        <p class="public-lede">${escapeHtml(feature.summary)}</p>
        <a class="public-primary-cta" href="/registro?destino=${destination}">${escapeHtml(feature.cta)} <span aria-hidden="true">→</span></a>
      </section>
      <section class="public-description-grid" aria-label="Detalles de la ruta">
        <div class="public-description-list"><p class="public-description-label">QUÉ ENCONTRARÁS</p><h2>Una ruta clara para empezar.</h2><ul>${bullets}</ul></div>
        <aside class="public-description-note"><span class="public-note-shield" aria-hidden="true">◈</span><b>Privacidad y alcance</b><p>${escapeHtml(feature.note)}</p></aside>
      </section>
      ${featureSheet}
      ${courseLink}
      <p class="public-description-bottom"><a href="/">Explora ambos productos de ContaIA</a></p>
    </main>
    <footer class="public-footer"><span>© 2026 ContaIA</span><a href="/terminos">Términos</a><a href="/privacidad">Privacidad</a><a href="/cookies">Cookies</a><a href="/contacto">Contacto</a><a href="/ayuda">Ayuda</a><a href="/registro?destino=${destination}">Crear una cuenta</a></footer>
    ${renderCookieBanner()}
    ${renderAuthPanel()}
  </div>`;
}

// Página pública /descripcion/<slug> → ficha del catálogo (Bloque 6).
// "anam" comparte la ficha del Asistente; "curso" no es una herramienta.
const FEATURE_TOOL = Object.freeze({
  cfdi: "cfdi",
  asistente: "asistente",
  anam: "asistente",
  conciliacion: "conciliacion",
  polizas: "polizas",
  "libro-diario": "libro-diario",
  diot: "diot",
  "papeles-trabajo": "papeles-trabajo",
  nomina: "nomina",
  monitor: "monitor",
  "tablas-pagos": "tablas-pagos",
  "tablas-hibrido": "tablas-hibrido",
});

const PUBLIC_INFO_PAGES = Object.freeze({
  privacidad: {
    eyebrow: "CONFIANZA · CONTAIA", title: "Aprende con claridad sobre tus datos.",
    summary: "ContaIA separa los casos educativos, el procesamiento local y el historial privado para que sepas qué ocurre antes de cada acción.", icon: "check",
    cards: [["Procesamiento local", "El analizador CFDI lee XML y ZIP en tu navegador. El archivo original no se sube por el solo hecho de analizarlo."], ["Historial privado", "Si eliges guardar un resultado, se conserva en tu cuenta y puede incluir datos normalizados del análisis."], ["Tu criterio primero", "La plataforma ofrece apoyo educativo y no sustituye una asesoría profesional. La validación ante el SAT, cuando la pides, confirma el estado del folio, no que los importes estén bien."]],
    primary: ["Crear una cuenta", "/registro"], secondary: ["Volver al inicio", "/"],
  },
  ayuda: {
    eyebrow: "CENTRO DE AYUDA · CONTAIA", title: "Una ruta clara cuando algo no sale como esperabas.",
    summary: "Encuentra el siguiente paso para entrar, practicar, analizar CFDI o entender el alcance de Nora y Anam.", icon: "nora",
    cards: [["No puedes entrar", "Comprueba tu correo o alias, revisa que la contraseña tenga al menos 8 caracteres y usa la recuperación si la olvidaste."], ["Tu CFDI no aparece", "Usa XML o ZIP válidos, revisa el estado del análisis y confirma que los complementos de pago estén dentro de la selección."], ["Necesitas orientación", "Abre a Nora desde el Asistente de Nora. Comparte solo casos ficticios o información previamente anonimizada."]],
    primary: ["Recuperar contraseña", "/recuperar-contrasena"], secondary: ["Explorar el CFDI", "/descripcion/cfdi"],
  },
  "recuperar-contrasena": {
    eyebrow: "ACCESO SEGURO · CONTAIA", title: "Recupera tu acceso sin perder tu recorrido.",
    summary: "Escribe el correo con el que creaste tu cuenta y te enviaremos un enlace para restablecer la contraseña.", icon: "refresh", recovery: true,
    cards: [["01 · Escribe tu correo", "Usa la misma dirección con la que te registraste en ContaIA."], ["02 · Revisa tu bandeja", "El enlace llega por correo. Si no lo ves, revisa spam y espera unos minutos."], ["03 · Vuelve a practicar", "Después de confirmar la nueva contraseña podrás continuar con tus módulos y tu historial privado."]],
    primary: ["Volver a iniciar sesión", "/"], secondary: ["Abrir ayuda", "/ayuda"],
  },
  terminos: {
    eyebrow: "LEGAL · CONTAIA", title: "Términos de uso.",
    summary: "Las reglas para usar ContaIA: qué es, qué ofrece y qué no ofrece, tus cuentas y los límites de un proyecto educativo. Última actualización: noviembre de 2026.", icon: "file",
    cards: [["Proyecto educativo", "ContaIA enseña IA aplicada a la contaduría con casos ficticios. No es asesoría fiscal, contable ni legal."], ["Tu criterio primero", "Verifica siempre los cálculos y las respuestas en las fuentes oficiales, como el SAT, antes de aplicarlos."], ["Ley aplicable", "Estos términos se rigen por las leyes de México. Lee también la Privacidad y la Política de cookies."]],
    sections: TERMS_SECTIONS,
    primary: ["Volver al inicio", "/"], secondary: ["Leer la privacidad", "/privacidad"],
  },
  cookies: {
    eyebrow: "LEGAL · CONTAIA", title: "Política de cookies.",
    summary: "ContaIA no usa cookies de terceros ni de publicidad. Aquí explicamos qué se guarda en tu navegador y cómo cambiar tu elección.", icon: "check",
    cards: [["Sin publicidad", "No hay cookies de terceros con fines publicitarios ni rastreadores entre sitios."], ["Solo lo necesario", "Se guarda tu sesión, tu avance, tus notas y tu elección de cookies, en tu propio navegador."], ["Tú decides", "Puedes aceptar, rechazar o cambiar tu elección cuando quieras desde esta página."]],
    sections: COOKIE_SECTIONS, cookieChoice: true,
    primary: ["Volver al inicio", "/"], secondary: ["Leer los términos", "/terminos"],
  },
  contacto: {
    eyebrow: "CONTACTO · CONTAIA", title: "Escríbenos.",
    summary: "Cuéntanos qué necesitas: un problema de acceso, un error en el contenido o una duda sobre el curso y las herramientas.", icon: "nora",
    cards: [["Qué escribir", "Describe el problema, en qué página ocurrió y qué esperabas que pasara."], ["Qué no enviar", "No escribas datos reales, personales o fiscales: ni RFC, ni contraseñas, ni XML con datos reales."], ["Qué pasa con tu mensaje", "Hoy no hay un correo oficial de soporte publicado, así que tu mensaje se guarda solo en este navegador y no se envía a ningún servidor."]],
    contactForm: true,
    primary: ["Volver al inicio", "/"], secondary: ["Abrir ayuda", "/ayuda"],
  },
});

function renderPublicInfoPage(pageId) {
  const page = PUBLIC_INFO_PAGES[pageId];
  if (!page) return "";
  const cards = page.cards.map(([title, text], index) => `<article class="public-info-card"><span>${String(index + 1).padStart(2, "0")}</span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(text)}</p></article>`).join("");
  const recoveryTarget = getAuthDestinationTarget();
  const recoveryDisabled = authState.busy || !authState.ready || !window.__contaiaAuth?.client;
  const recoveryMessage = authState.message ? `<p class="public-recovery-message ${authState.error ? "is-error" : "is-success"}" role="status">${escapeHtml(authState.message)}</p>` : "";
  const recovery = page.recovery
    ? authState.recoveryComplete
      ? `<div class="public-recovery-complete">${recoveryMessage}<a class="public-primary-cta" href="${recoveryTarget}">Continuar a ContaIA <span aria-hidden="true">→</span></a></div>`
      : authState.recoveryMode
        ? `<form class="public-recovery-form" data-recovery-update-form><p class="public-recovery-kicker">ENLACE VERIFICADO</p><label for="recovery-new-password">Nueva contraseña</label><div><input id="recovery-new-password" name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128" ${recoveryDisabled ? "disabled" : ""}/><span aria-hidden="true"></span></div><label for="recovery-confirm-password">Confirma tu nueva contraseña</label><div><input id="recovery-confirm-password" name="passwordConfirmation" type="password" autocomplete="new-password" required minlength="8" maxlength="128" ${recoveryDisabled ? "disabled" : ""}/><button class="public-primary-cta" type="submit" ${recoveryDisabled ? "disabled" : ""}>${authState.busy ? "Guardando…" : "Actualizar contraseña"}<span aria-hidden="true">→</span></button></div><small>Usa al menos 8 caracteres. Esta contraseña reemplazará la anterior.</small>${recoveryMessage}</form>`
        : `<form class="public-recovery-form" data-recovery-form><label for="recovery-email">Correo electrónico</label>${captchaMarkup()}<div><input id="recovery-email" name="email" type="email" autocomplete="email" placeholder="tu@correo.com" required maxlength="254" value="${escapeHtml(authState.identifier)}" ${recoveryDisabled ? "disabled" : ""}/><button class="public-primary-cta" type="submit" ${recoveryDisabled ? "disabled" : ""}>${authState.busy ? "Enviando…" : "Enviar enlace"}<span aria-hidden="true">→</span></button></div>${recoveryMessage}${authInitErrorHTML()}</form>`
    : "";
  const sections = page.sections
    ? `<section class="public-legal-sections" aria-label="Texto completo">${page.sections.map((section) => `<article><h2>${escapeHtml(section.title)}</h2>${section.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}</article>`).join("")}</section>`
    : "";
  const cookieChoice = page.cookieChoice
    ? `<section class="public-cookie-choice" aria-label="Tu elección de cookies"><h2>Tu elección actual: ${cookieConsentStored() ? (readCookieConsent() === "accepted" ? "aceptada" : "rechazada") : "aún no elegiste"}</h2><p>Cambiarla solo afecta a este navegador.</p><div class="cookie-banner-actions"><button type="button" class="cookie-banner-accept" data-cookie-choice="accepted">Aceptar</button><button type="button" class="cookie-banner-reject" data-cookie-choice="rejected">Rechazar</button></div></section>`
    : "";
  const contactForm = page.contactForm
    ? `<section class="public-contact-section" aria-labelledby="contact-title"><h2 id="contact-title">Formulario de contacto</h2><p>Tu mensaje se guarda únicamente en este navegador. Todavía no hay un correo oficial de soporte, así que hoy no podemos responderte por correo; cuando se publique un canal oficial, se avisará en esta página.</p><form class="public-contact-form" data-contact-form><label for="contact-name">Nombre</label><input id="contact-name" name="name" type="text" autocomplete="name" required maxlength="120" placeholder="Tu nombre" /><label for="contact-email">Correo electrónico</label><input id="contact-email" name="email" type="email" autocomplete="email" required maxlength="254" placeholder="tu@correo.com" /><label for="contact-topic">Tema</label><select id="contact-topic" name="topic" required>${CONTACT_TOPICS.map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`).join("")}</select><label for="contact-message">Mensaje</label><textarea id="contact-message" name="message" rows="6" required minlength="10" maxlength="2000" placeholder="Cuéntanos qué necesitas…"></textarea><p class="public-contact-warning">No escribas datos reales, personales o fiscales: ni RFC, ni contraseñas, ni XML con datos reales.</p><button class="public-primary-cta" type="submit">Guardar mensaje <span aria-hidden="true">→</span></button><p class="public-contact-status" data-contact-status role="status" hidden></p></form></section>`
    : "";
  return `<div class="public-landing public-info-page public-info-${escapeHtml(pageId)}"><header class="public-header"><a class="public-brand" href="/" aria-label="ContaIA, inicio">${brandLogoHTML()}<span>Conta<span>IA</span></span></a><nav class="public-nav" aria-label="Productos de ContaIA"><a href="/descripcion/curso">Aprende</a><a href="/descripcion/cfdi">Herramientas</a><a href="/descripcion/asistente">Nora</a></nav><button class="public-login" type="button" data-action="auth-toggle">Iniciar sesión</button></header><main id="contenido" class="public-main public-info-main" tabindex="-1"><a class="public-back-link" href="/">← Volver a ContaIA</a><section class="public-info-hero"><div class="public-info-icon" aria-hidden="true">${uiIcon(page.icon)}</div><p class="public-kicker">${escapeHtml(page.eyebrow)}</p><h1>${escapeHtml(page.title)}</h1><p class="public-lede">${escapeHtml(page.summary)}</p>${recovery}<div class="public-info-actions"><a class="public-primary-cta" href="${page.primary[1]}">${escapeHtml(page.primary[0])}<span aria-hidden="true">→</span></a><a class="public-secondary-cta" href="${page.secondary[1]}">${escapeHtml(page.secondary[0])}</a></div></section><section class="public-info-grid" aria-label="Información de ContaIA">${cards}</section>${sections}${cookieChoice}${contactForm}</main><footer class="public-footer"><span>© 2026 ContaIA</span><a href="/terminos">Términos</a><a href="/privacidad">Privacidad</a><a href="/cookies">Cookies</a><a href="/contacto">Contacto</a><a href="/ayuda">Ayuda</a></footer>${renderCookieBanner()}${renderAuthPanel()}</div>`;
}

function renderModuleSessionFlow(module) {
  const guide = module.guide;
  const descriptions = [
    escapeHtml(guide.opening),
    escapeHtml(`${module.teachFirst?.why || "Presenta el concepto central."} ${module.demonstration?.why || "Observa qué cambia entre el antes y el después."}`),
    `<strong>Ruta en 3 pasos</strong><ol class="module-session-checklist">${guide.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>`,
    `<strong>Pregunta de control</strong><p>${escapeHtml(guide.checkpoint)}</p>`,
    `<strong>Evidencia de salida</strong><p>${escapeHtml(guide.deliverable)}</p>`,
  ];
  const sessions = courseSessionFlow.map((stage, index) => `<li class="module-session-step"><div class="module-session-meta"><span>FASE ${String(index + 1).padStart(2, "0")}</span></div><h4>${escapeHtml(stage.title)}</h4><div class="module-session-description">${descriptions[index]}</div></li>`).join("");
  const documents = module.context?.documents?.map((item) => `<li>${escapeHtml(item)}</li>`).join("") || "<li>Repasa las notas y materiales del módulo.</li>";
  return `<section class="module-session-flow" data-testid="module-session-flow-${escapeHtml(module.id)}" aria-label="Secuencia de la clase ${escapeHtml(module.title)}"><div class="module-session-flow-heading"><div><p class="eyebrow">SESIÓN GUIADA</p><h3>Así trabajaremos esta clase</h3></div><span class="count-pill">En este orden</span></div><ol class="module-session-steps">${sessions}</ol><aside class="module-independent-work"><span>PARA PROFUNDIZAR</span><div><b>Práctica independiente</b><p>Continúa con el producto de la semana usando un caso simulado. Material recomendado:</p><ul>${documents}</ul></div></aside></section>`;
}

function renderModuleGuide(module) {
  const moduleGuide = module.guide;
  if (!moduleGuide) return "";
  const foundation = module.teachFirst;
  const concepts = foundation?.concepts?.map(([term, meaning]) => `<li><button type="button" class="glossary-term" data-glossary-module="${escapeHtml(module.id)}" data-glossary-term="${escapeHtml(term)}">${escapeHtml(term)} <span aria-hidden="true">?</span></button><span>${escapeHtml(meaning)}</span></li>`).join("") || "";
  const tools = module.toolkit?.map((tool) => `<article class="module-tool-card"><div class="module-tool-top"><a href="${escapeHtml(tool.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(tool.name)} ↗</a><span>${escapeHtml(tool.role)}</span></div><p><b>Actividad:</b> ${escapeHtml(tool.activity)}</p><p class="module-tool-guardrail"><b>Límite:</b> ${escapeHtml(tool.guardrail)}</p></article>`).join("") || "";
  const demo = module.demonstration;
  const isDemoOpen = state.demoModuleId === module.id;
  const activeDefinition = state.glossary?.moduleId === module.id ? findGlossaryEntry(state.glossary.term) : null;
  const context = module.context;
  const contextDocuments = context?.documents?.map((item) => `<li>${escapeHtml(item)}</li>`).join("") || "";
  const contextFields = context?.mustContain?.map((item) => `<li>${escapeHtml(item)}</li>`).join("") || "";
  return `<aside class="module-nora-guide" data-testid="module-nora-${escapeHtml(module.id)}" aria-label="Guía de Nora para ${escapeHtml(module.title)}">
    <div class="module-nora-heading"><div class="module-nora-avatar" aria-hidden="true">N</div><div><p class="module-nora-kicker">NORA · GUÍA DEL MÓDULO</p><strong>Te acompaño a verificar, no a adivinar.</strong></div></div>
    <p class="module-nora-opening">${escapeHtml(moduleGuide.opening)}</p>
    ${renderModuleSessionFlow(module)}
    ${foundation ? `<div class="module-nora-foundation"><div><b>Aprende primero</b><p>${escapeHtml(foundation.why)}</p></div><ul>${concepts}</ul>${activeDefinition ? `<div class="glossary-definition" role="status"><b>Glosario · ${escapeHtml(activeDefinition.term)}</b><span>${escapeHtml(activeDefinition.definition)}</span><em><strong>Ejemplo:</strong> ${escapeHtml(activeDefinition.example)}</em><em><strong>Comprueba:</strong> ${escapeHtml(activeDefinition.check)}</em></div>` : ""}<p class="module-nora-example"><strong>Ejemplo sencillo:</strong> ${escapeHtml(foundation.example)}</p></div>` : ""}
    ${demo ? `<div class="module-demo-wrap"><button type="button" class="module-demo-button" data-action="module-demo" data-module-demo="${escapeHtml(module.id)}" aria-expanded="${isDemoOpen}">${isDemoOpen ? "Ocultar demostración" : "Nora demuestra: antes y después"} <span aria-hidden="true">${isDemoOpen ? "↑" : "→"}</span></button>${isDemoOpen ? `<div class="module-demo" data-testid="module-demo-${escapeHtml(module.id)}"><div><b>Antes</b><p>${escapeHtml(demo.before)}</p></div><div><b>Después</b><p>${escapeHtml(demo.after)}</p></div><p><strong>Qué observar:</strong> ${escapeHtml(demo.why)}</p></div>` : ""}</div>` : ""}
    ${context ? `<div class="module-context" data-testid="module-context-${escapeHtml(module.id)}"><div class="module-context-heading"><b>Contexto que puedes aportar</b><span>Solo usa datos ficticios; la IA no recibe tus notas locales</span></div><div class="module-context-grid"><div><b>Documento o material</b><ul>${contextDocuments}</ul></div><div><b>Debe contener</b><ul>${contextFields}</ul></div></div><p><b>Formato sugerido:</b> ${escapeHtml(context.format)}</p><p class="module-context-protect"><b>Antes de usarlo:</b> ${escapeHtml(context.protect)}</p></div>` : ""}
    ${tools ? `<div class="module-toolkit" data-testid="module-toolkit-${escapeHtml(module.id)}"><div class="module-toolkit-heading"><b>Herramientas para practicar</b><span>Opcionales · siempre con datos ficticios</span></div><div class="module-tool-grid">${tools}</div></div>` : ""}
  </aside>`;
}

function renderOnboarding() {
  if (state.onboardingLevel) return `<section class="onboarding-complete" data-testid="onboarding-complete"><span class="onboarding-check">✓</span><p><b>Ruta inicial seleccionada:</b> ${escapeHtml({ new: "Voy empezando", some: "Ya conozco algo", experienced: "Quiero ir más rápido" }[state.onboardingLevel] || "Ruta personalizada")}</p><button type="button" class="text-link" data-action="reset-onboarding">Cambiar</button></section>`;
  return `<section class="onboarding-card" data-testid="onboarding"><div><p class="eyebrow">NORA · PRIMER PASO</p><h2>Antes de empezar, dime cómo te acompaño.</h2><p>No es un examen. Solo ajusta el ritmo inicial para explicar los conceptos antes de pedirte una práctica.</p></div><fieldset><legend>¿Qué frase te describe mejor?</legend><label><input type="radio" name="onboarding-level" value="new" ${state.onboardingDraft === "new" ? "checked" : ""}/> Voy empezando: no conozco IA ni prompts.</label><label><input type="radio" name="onboarding-level" value="some" ${state.onboardingDraft === "some" ? "checked" : ""}/> Ya conozco algo, pero necesito ejemplos contables.</label><label><input type="radio" name="onboarding-level" value="experienced" ${state.onboardingDraft === "experienced" ? "checked" : ""}/> Ya he usado IA y quiero ir más rápido.</label><button type="button" class="button button-primary" data-action="complete-onboarding" ${state.onboardingDraft ? "" : "disabled"}>Elegir mi ruta <span aria-hidden="true">→</span></button></fieldset></section>`;
}

function renderGlossaryIndex() {
  const entries = GLOSSARY.map((entry) => `<article class="glossary-index-entry"><button type="button" data-glossary-module="global" data-glossary-term="${escapeHtml(entry.term)}">${escapeHtml(entry.term)}</button><p>${escapeHtml(entry.definition)}</p><small><b>Ejemplo:</b> ${escapeHtml(entry.example)}</small></article>`).join("");
  const selected = state.glossary?.moduleId === "global" ? findGlossaryEntry(state.glossary.term) : null;
  return `<section class="course-glossary" data-testid="glossary-index"><button type="button" class="course-glossary-toggle" data-action="toggle-glossary" aria-expanded="${state.glossaryOpen}"><span><b>GLOSARIO CONTEXTUAL</b><strong>Consulta los términos del recorrido con ejemplos contables.</strong></span><span aria-hidden="true">${state.glossaryOpen ? "−" : "+"}</span></button>${state.glossaryOpen ? `<div class="glossary-index-grid">${entries}</div>${selected ? `<div class="glossary-index-selected" role="status"><b>${escapeHtml(selected.term)}</b><p>${escapeHtml(selected.definition)}</p><span><strong>Ejemplo:</strong> ${escapeHtml(selected.example)}</span><span><strong>Comprueba:</strong> ${escapeHtml(selected.check)}</span></div>` : ""}` : ""}</section>`;
}

const studyKindLabels = { module: "Módulo", practice: "Práctica", concept: "Concepto", knowledge: "Conocimiento externo" };

function renderStudyResults() {
  if (state.studyDbLoading) return skeletonStudyList();
  if (!state.studyDb && !state.studyItems.length) {
    if (state.studyDbWarning.startsWith("No se pudo abrir")) {
      return `<div class="study-empty"><strong>No se pudo abrir la base de estudio.</strong><span>Puedes seguir usando el curso y el laboratorio.</span></div>`;
    }
    return `<div class="study-empty"><strong>Preparando la base de estudio…</strong><span>El catálogo se inicializa en este navegador, sin enviar contenido a un servicio externo.</span></div>`;
  }
  const results = searchStudyItems(state.studyItems, state.studyQuery, state.studyKind);
  if (!results.length) {
    return `<div class="study-empty"><strong>No encontramos coincidencias.</strong><span>Prueba con otra palabra o cambia el tipo de contenido.</span></div>`;
  }
  const visibleResults = results.slice(0, state.studyVisibleCount);
  return `<div class="study-results-list">${visibleResults.map((item) => {
    const note = selectedStudyNote(item.id);
    return `<article class="study-result-card ${state.studySelectedId === item.id ? "is-selected" : ""}">
      <div class="study-result-meta"><span>${escapeHtml(studyKindLabels[item.kind] ?? item.kind)}</span>${note ? "<b>Nota guardada</b>" : ""}</div>
      <button type="button" class="study-result-title" data-study-open="${escapeHtml(item.id)}">${escapeHtml(item.title)} <span aria-hidden="true">↗</span></button>
      <p>${escapeHtml(item.summary)}</p>
      <div class="study-result-footer"><span>${escapeHtml((item.tags ?? []).slice(0, 3).join(" · "))}</span><button type="button" class="study-note-link" data-study-open="${escapeHtml(item.id)}">${note ? "Editar nota" : "Tomar nota"}</button></div>
    </article>`;
  }).join("")}</div>${visibleResults.length < results.length ? `<button type="button" class="study-load-more" data-action="study-more">Mostrar más (${results.length - visibleResults.length} restantes)</button>` : ""}`;
}

function renderStudy() {
  const selected = state.studyItems.find((item) => item.id === state.studySelectedId);
  const note = selected ? selectedStudyNote(selected.id) : null;
  const detail = selected ? `<aside class="study-detail" aria-label="Detalle de estudio">
    <div class="study-detail-kicker">${escapeHtml(studyKindLabels[selected.kind] ?? "Registro")}</div>
    <h2>${escapeHtml(selected.title)}</h2>
    <p>${escapeHtml(selected.body)}</p>
    <div class="study-detail-actions">${selected.kind === "module" ? `<button type="button" class="button button-primary" data-study-navigate="${escapeHtml(selected.id)}">Ver módulo ↗</button>` : selected.kind === "practice" ? `<button type="button" class="button button-primary" data-study-navigate="${escapeHtml(selected.id)}">Abrir práctica ↗</button>` : selected.kind === "knowledge" ? `<button type="button" class="button button-primary" data-study-navigate="${escapeHtml(selected.id)}">Abrir fuente ↗</button>` : `<button type="button" class="button button-primary" data-study-navigate="${escapeHtml(selected.id)}">Ver concepto ↗</button>`}<button type="button" class="button button-quiet" data-action="study-close">Cerrar</button></div>
    ${selected.source ? `<div class="study-source"><b>Procedencia</b><span>${escapeHtml(selected.source.name)} · ${escapeHtml(selected.source.license)}</span><small>${escapeHtml(selected.source.jurisdiction)}${selected.source.synthetic ? " · datos sintéticos" : ""}</small></div>` : ""}
    <form class="study-note-form" data-study-note-form>
      <label for="study-note">Nota privada de estudio</label>
      <textarea id="study-note" data-study-note rows="6" maxlength="2000" placeholder="Escribe una idea, duda o ejemplo para repasar…">${escapeHtml(note?.content ?? state.studyDraftNote)}</textarea>
      <div class="study-note-form-footer"><span>Se guarda únicamente en esta base local.</span><button type="submit" class="button button-primary">Guardar nota</button></div>
    </form>
    ${note ? `<button type="button" class="study-delete-note" data-action="study-delete-note" data-note-id="${escapeHtml(note.id)}">Eliminar esta nota</button>` : ""}
  </aside>` : `<aside class="study-detail study-detail-empty" aria-label="Ayuda de la base de estudio"><span class="study-detail-mark">+</span><h2>Selecciona una ficha</h2><p>Abre un módulo, práctica o concepto para guardarlo como referencia de repaso.</p></aside>`;
  return `<main id="contenido" class="content study-content" tabindex="-1">
    <div class="hero-kicker"><span class="kicker-rule"></span><span>SECCIÓN 03 · BASE LOCAL DE ESTUDIO</span></div>
    <section class="study-hero"><div><p class="eyebrow">CATÁLOGO PRIVADO · INDEXEDDB</p><h1>Estudia con el contenido<br/><em>en un solo expediente.</em></h1><p>Busca módulos, prácticas y conceptos del curso. Añade notas de repaso sin crear una cuenta y sin subir información a internet.</p></div><div class="study-hero-stamp"><strong>${state.studyDbLoading ? '<span class="skeleton skeleton-line" style="--sk-w:48px" aria-hidden="true"></span>' : (state.studyItems.length || "—")}</strong><span>FICHAS<br/>DISPONIBLES</span></div></section>
    <div class="study-notice"><span class="notice-icon" aria-hidden="true">i</span><p><strong>Privacidad primero.</strong> La base se guarda en este navegador. No escribas datos reales, personales o confidenciales en tus notas.</p><button type="button" class="text-link" data-action="study-export">Descargar copia JSON <span>↓</span></button></div>
    <section class="study-layout"><div class="study-browser"><div class="section-heading"><div><p class="eyebrow">BÚSQUEDA</p><h2>Biblioteca del recorrido</h2></div><span class="count-pill">${searchStudyItems(state.studyItems, state.studyQuery, state.studyKind).length} resultados</span></div><div class="study-search-row"><label class="sr-only" for="study-search">Buscar en la base de estudio</label><input id="study-search" data-study-search type="search" value="${escapeHtml(state.studyQuery)}" placeholder="Busca por tema, práctica, concepto o fuente…" autocomplete="off"/><select data-study-filter aria-label="Filtrar por tipo"><option value="all" ${state.studyKind === "all" ? "selected" : ""}>Todo el catálogo</option><option value="module" ${state.studyKind === "module" ? "selected" : ""}>Módulos</option><option value="practice" ${state.studyKind === "practice" ? "selected" : ""}>Prácticas</option><option value="concept" ${state.studyKind === "concept" ? "selected" : ""}>Conceptos</option><option value="knowledge" ${state.studyKind === "knowledge" ? "selected" : ""}>Fuentes externas</option></select></div><div data-study-results>${renderStudyResults()}</div></div>${detail}</section>
    <p class="progress-storage-note" role="status">${escapeHtml(state.studyDbWarning || "La base incluye el catálogo del curso y tus notas privadas locales; no sincroniza con cuentas ni servicios externos.")}</p>
  </main>`;
}

function renderCourse() {
  // D-02: mientras se sincroniza el avance con la cuenta, el aula muestra
  // siluetas en vez de la clase con el avance anterior; la nota de espera
  // aparece solo si la carga sigue tras 5 s. El skeleton cede al
  // contenido (o al error) cuando la sincronización termina.
  if (state.progressLoading) {
    return `<main id="contenido" class="content classroom-content" tabindex="-1"><div class="classroom-course-progress">${skeletonProgress({ slowNote: true })}</div>${skeletonModuleList(5, { slowNote: true })}</main>`;
  }
  return renderClassroom({
    modules: courseModules,
    exercises,
    state,
    onboarding: renderOnboarding(),
    glossary: renderGlossaryIndex(),
    assetPath,
    avatarLabel: tutorAvatarLabel(),
    voiceSupported: tutorSpeaker.supported,
    anam: { ...state.anam, panelOpen: isAssistantPanelOpen() },
    classroomUi: {
      lessonId: state.classroomLessonId,
      tab: state.classroomTab,
      wsSection: state.classroomWsSection,
      videoOpen: state.classroomVideoOpen,
      insElapsed: state.classroomInsElapsed,
      insPlaying: state.classroomInsPlaying,
      insFinished: state.classroomInsFinished,
      done: state.classroomDone,
      notes: state.classroomNotes,
      labText: state.classroomLabText,
      labReview: state.classroomLabReview,
      // F-01: con sesión, el avance vive en la cuenta y en el dispositivo.
      cloudSync: Boolean(currentUser()),
    },
  });
}

function renderTable(title, rows) {
  return `<div class="ledger-card"><div class="ledger-head"><span>${escapeHtml(title)}</span><span>MXN · SIMULADO</span></div><table><thead><tr><th>FECHA</th><th>CONCEPTO</th><th>IMPORTE</th></tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell, index) => `<td class="${index === 2 ? "amount-cell" : ""}">${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function renderChoices(exercise) {
  const selected = state.selections.get(exercise.id) ?? "";
  return `<fieldset class="answer-options"><legend>${escapeHtml(exercise.question)}</legend>${exercise.choices.map((choice, index) => `<label class="answer-option ${selected === choice.id ? "is-selected" : ""}"><input type="radio" name="choice" value="${escapeHtml(choice.id)}" data-choice="${exercise.id}" ${selected === choice.id ? "checked" : ""}/><span class="option-marker">${String.fromCharCode(65 + index)}</span><span>${escapeHtml(choice.label)}</span></label>`).join("")}</fieldset>`;
}

function renderWritten(exercise) {
  const value = state.answers.get(exercise.id) ?? "";
  const rubric = exercise.rubric.map((criterion, index) => `<li><span>${String(index + 1).padStart(2, "0")}</span>${escapeHtml(criterion.label)}</li>`).join("");
  return `<div class="writing-prompt"><label for="written-answer">${exercise.kind === "prompt" ? "TU INSTRUCCIÓN PARA LA IA" : "TU BORRADOR DE REPORTE"}</label><textarea id="written-answer" data-answer="${exercise.id}" rows="7" maxlength="1600" placeholder="Escribe aquí tu propuesta. Trabaja solo con los datos ficticios del caso.">${escapeHtml(value)}</textarea><div class="field-meta"><span>No se envía ni se guarda fuera de esta sesión.</span><span>${value.length} / 1600</span></div></div>
    <div class="rubric-panel"><div class="rubric-heading"><span>RÚBRICA DE REVISIÓN</span><span>Al comprobar, verás qué elementos aparecen</span></div><ol>${rubric}</ol></div>`;
}

function renderFeedback(exercise) {
  const feedback = state.feedback.get(exercise.id);
  if (!feedback) return `<div class="feedback-placeholder" aria-hidden="true"><span>✳</span><p>Tu retroalimentación aparecerá aquí cuando compruebes la respuesta.</p></div>`;
  const style = feedback.status === "logrado" ? "feedback-good" : feedback.status === "incompleto" ? "feedback-neutral" : "feedback-revise";
  const checklist = feedback.checklist ? `<ul class="feedback-checklist">${feedback.checklist.map((item) => `<li class="${item.met ? "met" : "unmet"}"><span>${item.met ? "✓" : "○"}</span>${escapeHtml(item.label)}</li>`).join("")}</ul>` : "";
  const strengths = feedback.strengths?.length ? `<section class="feedback-section"><h3>Puntos fuertes</h3><ul>${feedback.strengths.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></section>` : "";
  const nextStep = feedback.nextStep ? `<section class="feedback-section feedback-next-step"><h3>Siguiente paso</h3><p>${escapeHtml(feedback.nextStep)}</p></section>` : "";
  const statusLabel = { logrado: "Logrado en este caso", revisar: "Para revisar", incompleto: "Intento incompleto" }[feedback.status] ?? "Retroalimentación";
  return `<div class="feedback-box ${style}" role="status" aria-live="polite"><div class="feedback-title"><span aria-hidden="true">${feedback.status === "logrado" ? "✓" : feedback.status === "incompleto" ? "i" : "↻"}</span><strong>${escapeHtml(feedback.title)}</strong></div><p class="feedback-status-label">Estado: ${statusLabel}</p><p>${escapeHtml(feedback.message)}</p>${strengths}${nextStep}${checklist}${feedback.explanation ? `<div class="explanation"><b>Por qué</b><p>${escapeHtml(feedback.explanation)}</p></div>` : ""}</div>`;
}

function renderGuidedProgress(stage) {
  const steps = ["Intento", "Pista", "Ejemplo", "Comparación"];
  const index = ["attempt", "hint", "example", "compare"].indexOf(stage);
  return `<ol class="guided-progress" aria-label="Etapas de esta práctica">${steps.map((label, stepIndex) => `<li class="guided-progress-step ${stepIndex < index ? "is-complete" : ""} ${stepIndex === index ? "is-current" : ""}" ${stepIndex === index ? 'aria-current="step"' : ""}><span>${stepIndex + 1}</span>${label}</li>`).join("")}</ol>`;
}

function renderExercise(exercise) {
  const isWritten = exercise.kind === "prompt" || exercise.kind === "written";
  const feedback = renderFeedback(exercise);
  const stage = getGuidedStage({ attempted: state.attempted.has(exercise.id), hintSeen: state.hints.has(exercise.id), solutionSeen: state.revealed.has(exercise.id) });
  const showHint = state.hints.has(exercise.id);
  const showSolution = state.revealed.has(exercise.id);
  const stageProgress = renderGuidedProgress(stage);
  const scenario = exercise.scenario ? `<div class="case-box"><span class="case-stamp">CASO FICTICIO</span><p>${escapeHtml(exercise.scenario)}</p></div>` : "";
  const tables = exercise.kind === "reconciliation" ? `<div class="ledger-grid">${renderTable("01 · EXTRACTO DE BANCO", exercise.bank)}${renderTable("02 · LIBRO AUXILIAR", exercise.ledger)}</div>` : "";
  const form = isWritten ? renderWritten(exercise) : renderChoices(exercise);
  const modelSolution = exercise.solution ?? exercise.explanation ?? "Revisa los datos del caso y contrasta tu razonamiento con la explicación del ejercicio.";
  const selectedChoice = exercise.choices?.find((choice) => choice.id === state.selections.get(exercise.id));
  const attemptText = isWritten ? (state.answers.get(exercise.id) ?? "").trim() : selectedChoice?.label ?? "";
  const solution = showSolution ? `<div class="comparison-panel" role="group" aria-label="Comparación entre tu intento y la respuesta modelo"><section class="comparison-column"><h3>Tu intento</h3><p class="comparison-answer">${escapeHtml(attemptText || "Sin respuesta escrita.")}</p></section><section class="comparison-column is-model"><h3>Modelo para contrastar</h3><p class="comparison-answer">${escapeHtml(modelSolution)}</p></section></div>` : "";
  const hint = showHint ? `<div class="hint-box"><span aria-hidden="true">↳</span><p><b>Pista:</b> ${escapeHtml(exercise.hint)}</p></div>` : "";
  const previousIndex = exercises.findIndex((item) => item.id === exercise.id);
  const nextExercise = exercises[previousIndex + 1];
  return `<main id="contenido" class="content exercise-content" tabindex="-1">
    <div class="exercise-topline"><button class="back-link" type="button" data-nav="home">← Volver al recorrido</button><span class="exercise-count">PRÁCTICA ${String(previousIndex + 1).padStart(2, "0")} <i>/</i> ${String(exercises.length).padStart(2, "0")}</span></div>
    <div class="exercise-heading"><div class="exercise-number">${String(previousIndex + 1).padStart(2, "0")}</div><div><p class="eyebrow">${escapeHtml(exercise.category)} · caso ficticio</p><h1>${escapeHtml(exercise.title)}</h1><p class="exercise-intro">${escapeHtml(exercise.intro)}</p></div><span class="case-tag">PRÁCTICA</span></div>
    ${scenario}${tables}${stageProgress}
    <div class="workbench"><section class="work-main" aria-label="Área de práctica">${form}<div class="exercise-actions">
      <button type="button" class="button button-primary" data-action="check" data-id="${exercise.id}">Comprobar mi respuesta <span aria-hidden="true">→</span></button>
      ${isWritten && state.attempted.has(exercise.id) && state.feedback.get(exercise.id)?.status !== "incompleto" && !state.completed.has(exercise.id) ? `<button type="button" class="button button-quiet" data-action="mark-reviewed" data-id="${exercise.id}">Terminé de revisar esta práctica</button>` : ""}
      <button type="button" class="button button-quiet" data-action="hint" data-id="${exercise.id}" ${stage === "hint" ? "" : "disabled"}>${stage === "hint" ? "Pedir una pista" : showHint ? "Pista consultada" : "Pista después del intento"}</button>
      <button type="button" class="button button-quiet" data-action="solution" data-id="${exercise.id}" ${stage === "example" ? "" : "disabled"}>${stage === "example" ? "Ver ejemplo y comparar" : showSolution ? "Comparación visible" : "Ejemplo después de la pista"}</button>
      <button type="button" class="button button-quiet advisor-practice-button" data-action="tutor-open">Preguntar a Nora · tú haces el ejercicio</button>
    </div></section><aside class="work-feedback" aria-label="Retroalimentación">${feedback}${hint}${solution}</aside></div>
    <footer class="exercise-footer"><span>${state.completed.has(exercise.id) ? '<b class="completed-mark">✓</b> Práctica completada en esta sesión' : "Tu respuesta se queda en este navegador durante la sesión"}</span>${nextExercise ? `<button type="button" class="next-link" data-nav="${nextExercise.id}">Siguiente práctica <span>→</span></button>` : `<button type="button" class="next-link" data-nav="home">Terminar recorrido <span>→</span></button>`}</footer>
    <p class="progress-storage-note" role="status">${escapeHtml(state.storageWarning || "Solo se conserva el estado de finalización; la respuesta escrita o seleccionada no se guarda.")}</p>
    <p class="disclaimer-inline">Material educativo con datos ficticios. No constituye asesoría profesional, contable o fiscal.</p>
  </main>`;
}

// Bloque 43: menús desplegables de la barra (Clases y Herramientas).
// Causa raíz: son <details> nativos dentro de .section-tabs, que a ≤1000 px
// tiene overflow-x: auto; el desplegable absoluto quedaba recortado por ese
// contenedor. Además no existía JS de cierre: Escape no cerraba, tocar fuera
// solo cerraba de forma incidental y elegir un elemento no cerraba el menú.
// A ≤1000 px el desplegable se ancla como fixed bajo su pestaña; a >1000 px
// manda el CSS absoluto habitual.
const NAV_MENU_SELECTOR = ".class-menu, .tools-menu";

function anchorNavMenu(menu) {
  const popover = menu.querySelector(":scope > div");
  const summary = menu.querySelector("summary");
  if (!popover || !summary || !menu.open) return;
  if (window.innerWidth > 1000) {
    popover.style.cssText = "";
    return;
  }
  const rect = summary.getBoundingClientRect();
  const width = Math.min(popover.offsetWidth || 360, window.innerWidth - 20);
  let left = menu.classList.contains("tools-menu") ? rect.right - width : rect.left;
  left = Math.max(10, Math.min(left, window.innerWidth - width - 10));
  popover.style.position = "fixed";
  popover.style.top = `${Math.round(rect.bottom + 7)}px`;
  popover.style.left = `${Math.round(left)}px`;
  popover.style.right = "auto";
  popover.style.width = `${Math.round(width)}px`;
  popover.style.maxHeight = `${Math.max(200, Math.round(window.innerHeight - rect.bottom - 20))}px`;
}

function closeNavMenus(focusSummary = false) {
  document.querySelectorAll(`${NAV_MENU_SELECTOR}[open]`).forEach((menu) => {
    menu.open = false;
    if (focusSummary) menu.querySelector("summary")?.focus({ preventScroll: true });
  });
}

function bindNavMenu(menu) {
  if (menu.dataset.navMenuBound) return;
  menu.dataset.navMenuBound = "true";
  menu.addEventListener("toggle", () => {
    const summary = menu.querySelector("summary");
    summary?.setAttribute("aria-expanded", String(menu.open));
    if (menu.open) {
      document.querySelectorAll(`${NAV_MENU_SELECTOR}[open]`).forEach((other) => {
        if (other !== menu) other.open = false;
      });
      anchorNavMenu(menu);
    } else {
      const popover = menu.querySelector(":scope > div");
      if (popover) popover.style.cssText = "";
    }
  });
  // Si la barra desplaza en horizontal (pestañas con scroll), el anclaje
  // fijo queda desfasado: se reancla en vez de dejarlo flotando.
  menu.closest(".topbar")?.addEventListener("scroll", () => {
    if (menu.open) anchorNavMenu(menu);
  }, { passive: true, capture: true });
}

function bindNavMenus(root = document) {
  root.querySelectorAll(NAV_MENU_SELECTOR).forEach(bindNavMenu);
}

// .exe Fase 3: la sesión activa del escritorio. En la web no hay
// puente y queda null: el tablero se comporta igual que antes.
function analisisCfdiVisible() {
  if (!state.exeSesion || !cfdiState.analysis) return cfdiState.analysis;
  return filtrarAnalysisPorSesion(cfdiState.analysis, state.exeSesion);
}

let exeSesionCargada = false;
async function cargarSesionExe() {
  if (exeSesionCargada) return;
  exeSesionCargada = true;
  const sesion = await obtenerSesionExe();
  if (sesion) {
    state.exeSesion = sesion;
    render();
  }
}

function render() {
  // El skeleton de arranque vive en el HTML estático (#app, aria-busy):
  // al montar la app se sustituye por el contenido real.
  app.removeAttribute("aria-busy");
  const pageKey = `${location.pathname}${location.search}|${currentUser()?.id ?? "anonymous"}|${state.section}|${state.current}`;
  const pageChanged = Boolean(lastPageTransitionKey && pageKey !== lastPageTransitionKey);
  lastPageTransitionKey = pageKey;
  persistViewState();
  persistViewInUrl();
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  renderView();
  bindNavMenus(app);
  initNoraMascots(app);
  initNoraDemoCaptions(app);
  initPromoVideo(app);
  initToolVideoIcons(app);
  initToolImageIcons(app);
  initBrandLogos(app);
  initLandingBackground(app);
  initPublicReveal(app);
  void loadPublicFeed();
  queueMicrotask(syncAuthCaptchaWidgets);
  void syncLearningIsland();
  void syncJournalIsland();
  void syncLedgerIsland();
  void syncDiotIsland();
  void syncCfdiIsland();
  void syncReconciliationIsland();
  void syncWorkpapersIsland();
  void syncMonitorIsland();
  void syncPayrollIsland();
  void syncPagosIsland();
  void syncHibridoIsland();
  if (pageChanged && !reduceMotion) {
    // Bloque 43: sin respaldo a app.firstElementChild. En las secciones de
    // aprendizaje renderView() solo deja el host del esqueleto (sin
    // #contenido) y la isla monta después; animar todo .app-shell lo dejaba
    // en opacidad 0 con la barra incluida, es decir, pantalla en blanco
    // hasta que llegaba el contenido. Sin #contenido no se anima nada: la
    // barra y el esqueleto quedan visibles durante la carga.
    const page = app.querySelector("#contenido, .auth-gate");
    if (page) {
      page.classList.add("contaia-page-enter");
      const clearPageAnimation = (event) => {
        if (event.target !== page) return;
        page.classList.remove("contaia-page-enter");
        page.removeEventListener("animationend", clearPageAnimation);
      };
      page.addEventListener("animationend", clearPageAnimation);
    }
  }
}

function enhancePublicNavigation() {
  const header = app.querySelector(".public-header");
  const nav = header?.querySelector(".public-nav");
  if (!header || !nav || header.querySelector("[data-action='public-nav-toggle']")) return;
  nav.id = "public-navigation";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "public-nav-toggle";
  toggle.dataset.action = "public-nav-toggle";
  toggle.setAttribute("aria-label", "Abrir menú de navegación");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", nav.id);
  toggle.innerHTML = '<span class="public-nav-toggle-label">Menú</span><span class="public-nav-toggle-icon" aria-hidden="true">☰</span>';
  nav.before(toggle);
}

function setPublicNavigationOpen(header, expanded) {
  const toggle = header?.querySelector("[data-action='public-nav-toggle']");
  if (!toggle) return;
  header.classList.toggle("public-header-menu-open", expanded);
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.setAttribute("aria-label", expanded ? "Cerrar menú de navegación" : "Abrir menú de navegación");
}

function renderView() {
  // Bloque 56: la sesión de Anam se conserva también con el panel
  // flotante abierto, en cualquier sección; al cerrarlo se detiene como
  // al salir del aula o del Asistente.
  const keepAnamVideo = (["course", "advisor"].includes(state.section) || isAssistantPanelOpen()) && ["live", "connecting"].includes(state.anam.status);
  // El vídeo puede estar guardado en `preservedAnamVideo` si la isla lo
  // desmontó sin re-anclarlo (p. ej. un montaje fallido).
  const persistentVideo = keepAnamVideo ? app.querySelector("[data-anam-video]") || preservedAnamVideo : null;
  if (persistentVideo) {
    persistentVideo.remove();
    preservedAnamVideo = null;
  } else if (state.anam.client || state.anam.status === "connecting") {
    preservedAnamVideo = null;
    void stopAnamSession({ silent: true });
  }
  // Bloque 45: alias históricos de fichas que devolvían 404; se
  // normalizan a la ruta real antes de enrutar (Vercel y el servidor
  // local además devuelven 301 para estos dos alias).
  const descriptionAlias = { "/descripcion/asistente-ia": "/descripcion/asistente", "/descripcion/papeles": "/descripcion/papeles-trabajo" }[location.pathname.replace(/\/+$/, "")];
  if (descriptionAlias) window.history.replaceState(null, "", descriptionAlias);
  const publicInfoRoute = location.pathname.replace(/^\/+|\/+$/g, "");
  if (Object.prototype.hasOwnProperty.call(PUBLIC_INFO_PAGES, publicInfoRoute)) {
    app.innerHTML = renderPublicInfoPage(publicInfoRoute) + renderNoraBubble({ assistantOpen: isAssistantPanelOpen() }) + renderFloatingAssistant() + (state.versionNueva ? versionBannerHTML() : "");
    enhancePublicNavigation();
    return;
  }
  if (publicInfoRoute === "confirmar-correo") {
    app.innerHTML = renderEmailConfirmationGate() + renderNoraBubble({ assistantOpen: isAssistantPanelOpen() }) + renderFloatingAssistant() + (state.versionNueva ? versionBannerHTML() : "");
    return;
  }
  if (!currentUser()) {
    if (location.pathname === "/registro" && !authState.identifier) {
      try {
        authState.identifier = sessionStorage.getItem("contaia.signup.prefill-email") || "";
        sessionStorage.removeItem("contaia.signup.prefill-email");
      } catch { /* El formulario seguirá disponible si el almacenamiento está bloqueado. */ }
    }
    const featureRoute = location.pathname.match(/^\/descripcion\/(cfdi|asistente|anam|curso|conciliacion|polizas|libro-diario|diot|papeles-trabajo|nomina|monitor|tablas-pagos|tablas-hibrido)\/?$/);
    const featureId = featureRoute?.[1] === "anam" ? "asistente" : featureRoute?.[1];
    app.innerHTML = (location.pathname === "/registro" ? renderRegistrationGate() : featureRoute ? renderPublicFeaturePage(featureId) : renderPublicLanding()) + renderNoraBubble({ assistantOpen: isAssistantPanelOpen() }) + renderFloatingAssistant() + (state.versionNueva ? versionBannerHTML() : "");
    enhancePublicNavigation();
    return;
  }
  if (!state.publicDestinationApplied) {
    const routeSlug = location.pathname.match(/^\/descripcion\/(cfdi|asistente|anam|curso|conciliacion|polizas|libro-diario|diot|papeles-trabajo|nomina|monitor|tablas-pagos|tablas-hibrido)\/?$/)?.[1];
    const requestedDestination = new URLSearchParams(location.search).get("destino");
    const routeDestination = routeSlug === "anam" ? "asistente" : routeSlug;
    const queryDestination = requestedDestination === "anam" ? "asistente" : requestedDestination;
    const destination = routeDestination || (Object.prototype.hasOwnProperty.call(PUBLIC_FEATURES, queryDestination) ? queryDestination : "");
    // Destino (slug de descripción) → sección in-app, desde el catálogo.
    if (destination) state.section = toolByDescriptionSlug(destination)?.section ?? (destination === "curso" ? "course" : "tools");
    if (destination) window.history.replaceState(null, "", "/");
    state.publicDestinationApplied = destination || true;
  }
  const exercise = state.section === "lab" ? exercises.find((item) => item.id === state.current) : null;
  const content = isLearningSection() ? `<div data-learning-island-host aria-live="polite">${state.section === "study" ? skeletonStudyList(3, { slowNote: true }) : skeletonModuleList(5, { slowNote: true })}</div>`
    : state.section === "advisor" ? renderOpenAssistant()
      : state.section === "cfdi" ? `<div data-cfdi-island-host aria-live="polite">${skeletonCfdiResults()}</div>`
      : state.section === "reconciliation" ? `<div data-reconciliation-island-host aria-live="polite">${skeletonTable()}</div>`
      : state.section === "journal" ? `<div data-journal-island-host aria-live="polite">${skeletonTable()}</div>`
      : state.section === "ledger" ? `<div data-ledger-island-host aria-live="polite">${skeletonTable()}</div>`
      : state.section === "diot" ? `<div data-diot-island-host aria-live="polite">${skeletonModuleList()}</div>`
      : state.section === "workpapers" ? `<div data-workpapers-island-host aria-live="polite">${skeletonModuleList()}</div>`
      : state.section === "monitor" ? `<div data-monitor-island-host aria-live="polite">${skeletonModuleList()}</div>`
      : state.section === "payroll" ? `<div data-payroll-island-host aria-live="polite">${skeletonModuleList()}</div>`
      : state.section === "pagos" ? `<div data-pagos-island-host aria-live="polite">${skeletonTable()}</div>`
      : state.section === "hibrido" ? `<div data-hibrido-island-host aria-live="polite">${skeletonTable()}</div>`
      : state.section === "downloads" ? renderDownloadsSection({ user: currentUser() })
      : state.section === "tools" ? renderToolsPanel({ notice: state.toolsNotice, workspace: toolsWorkspace })
      : state.section === "study" ? renderStudy()
        : exercise ? renderExercise(exercise) : renderHome();
  const showSidebar = ["lab", "study"].includes(state.section);
  const tutorPanel = ["advisor", "cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor", "payroll", "pagos", "hibrido", "tools", "downloads"].includes(state.section) ? "" : renderTutorPanel(getTutorContext());
  const fiscalTheme = ["tools", "cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor", "payroll", "pagos", "hibrido", "downloads"].includes(state.section) ? "app-shell--fiscal" : "";
  app.innerHTML = `<div class="app-shell app-shell--platform ${fiscalTheme}" data-tools-theme="${readToolsTheme()}">${showSidebar ? sidebar() : ""}<div class="main-shell ${showSidebar ? "" : "main-shell-live"}">${topbar()}${content}</div>${tutorPanel}${renderAuthPanel()}${mobileNavigation()}</div>${renderNoraBubble({ section: state.section, hasCfdiAnalysis: state.section === "cfdi" && Boolean(cfdiState.analysis), assistantOpen: isAssistantPanelOpen() })}${renderFloatingAssistant()}${state.versionNueva ? versionBannerHTML() : ""}`;
  if (persistentVideo) {
    const placeholder = app.querySelector("[data-anam-video]");
    if (placeholder) placeholder.replaceWith(persistentVideo);
    persistentVideo.hidden = state.anam.status !== "live";
  }
  refreshClassroomVisual();
  refreshOpenAssistant();
}
async function initializeTutorConfig() {
  try {
    const config = withLocalProvider(await loadTutorConfig());
    state.tutor.providers = config.providers;
    state.tutor.defaultProvider = config.defaultProvider;
    state.tutor.provider = config.defaultProvider;
    state.tutor.configState = "ready";
    // El modo local siempre está disponible, así que la falta de un
    // proveedor remoto ya no bloquea a Nora: queda "Local · sin modelo".
    state.tutor.configError = "";
  } catch {
    // Sin backend (o sin /api/tutor): Nora sigue funcionando en modo local.
    const config = withLocalProvider({ providers: [] });
    state.tutor.providers = config.providers;
    state.tutor.defaultProvider = config.defaultProvider;
    state.tutor.provider = config.defaultProvider;
    state.tutor.configState = "ready";
    state.tutor.configError = "";
  }
  refreshTutorPanel();
}

function checkAnswer(exercise) {
  if (exercise.kind === "prompt" || exercise.kind === "written") {
    const answer = state.answers.get(exercise.id) ?? "";
    if (answer.trim()) state.attempted.add(exercise.id);
    state.feedback.set(exercise.id, buildWrittenFeedback(answer, exercise));
  } else {
    const selected = state.selections.get(exercise.id);
    const result = evaluateChoice(selected, exercise);
    if (selected) state.attempted.add(exercise.id);
    if (result.correct) state.completed.add(exercise.id);
    state.feedback.set(exercise.id, buildChoiceFeedback(result, exercise));
  }
  state.tutor.avatarState = state.completed.has(exercise.id) ? "celebrating" : "explaining";
  persistProgress();
  refreshLearningIsland();
}

// ---- Aula: recorrido de instrucciones, laboratorio y lecciones ----
// Temporizador del recorrido simulado de instrucciones (6 bloques de 10 s).
// Solo se usa cuando un módulo tiene guion pero aún no video real: los
// Módulos 1–4 ya tienen video real de instrucciones en Drive. Esos videos
// usan un <video> nativo con la URL directa de Drive y se cierran solos con
// el evento `ended` (listener en captura al final del archivo, mismo
// finishClassroomInstructions, sin temporizador); el botón «Terminar y
// cerrar el video» es el cierre manual.
let classroomInsTimer = null;
function stopClassroomInsTimer() {
  if (classroomInsTimer !== null) { clearInterval(classroomInsTimer); classroomInsTimer = null; }
}
function updateClassroomInsPlayerDom() {
  const player = app.querySelector("[data-ins-player]");
  if (!player) return;
  const elapsed = Math.min(state.classroomInsElapsed, 60);
  const bar = player.querySelector("[data-ins-bar]");
  if (bar) bar.style.width = `${Math.round((elapsed / 60) * 100)}%`;
  const time = player.querySelector("[data-ins-time]");
  if (time) time.textContent = `${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, "0")}`;
  const activeStep = Math.min(Math.floor(elapsed / 10), 5);
  player.querySelectorAll("[data-ins-step]").forEach((item) => {
    const index = Number(item.dataset.insStep);
    item.classList.toggle("is-active", index === activeStep);
    item.classList.toggle("is-past", index < activeStep);
  });
}
function startClassroomInsTimer() {
  if (classroomInsTimer !== null) return;
  classroomInsTimer = setInterval(() => {
    state.classroomInsElapsed = Math.min(state.classroomInsElapsed + 0.25, 60);
    updateClassroomInsPlayerDom();
    if (state.classroomInsElapsed >= 60) finishClassroomInstructions();
  }, 250);
}
function selectClassroomLesson(lessonId) {
  const found = flattenClassroomLessons(courseModules, exercises).find(({ lesson }) => lesson.id === lessonId && !lesson.locked);
  if (!found) return false;
  stopClassroomInsTimer();
  state.activeModuleId = found.module.id;
  state.classroomLessonId = found.lesson.id;
  state.classroomVideoOpen = false;
  state.classroomInsElapsed = 0;
  state.classroomInsPlaying = false;
  state.classroomInsFinished = false;
  return true;
}
function openNoraForClassroom(module, greeting) {
  // En Aprende no hay burbuja flotante aparte: el panel persistente de Nora
  // ya ocupa la esquina inferior derecha. Abrirlo con un saludo es el
  // equivalente en el repo a la "burbuja en vivo" del diseño.
  state.tutor.collapsed = false;
  if (state.classroomNoraGreetedModule !== module.id) {
    state.classroomNoraGreetedModule = module.id;
    state.tutor.messages.push({ role: "assistant", text: greeting });
    state.tutor.messages = state.tutor.messages.slice(-20);
    state.tutor.avatarState = "greeting";
  }
}
function finishClassroomInstructions() {
  if (state.section !== "course") return;
  stopClassroomInsTimer();
  const module = courseModules.find(({ id }) => id === state.activeModuleId) ?? courseModules[0];
  state.classroomInsPlaying = false;
  state.classroomVideoOpen = false;
  state.classroomInsFinished = true;
  state.classroomDone[state.classroomLessonId] = true;
  saveClassroomLessons();
  openNoraForClassroom(module, `Terminaste el video de instrucciones del Módulo ${module.week}: ${module.title}. ¿Qué duda tienes antes de practicar?`);
  render();
}
function downloadClassroomSrt(lessonId) {
  // Las lecciones de instrucciones no tienen entrada en VIDEO_TRANSCRIPTS:
  // su transcripción son los pasos del guion (los mismos del video real).
  const instructionModuleId = lessonId.endsWith("-instrucciones") ? lessonId.replace(/-instrucciones$/, "") : null;
  const instructionCues = instructionModuleId && INSTRUCTION_GUIDES[instructionModuleId]
    ? INSTRUCTION_GUIDES[instructionModuleId].steps.map((step, index) => ({ start: index * 10, text: step }))
    : null;
  const cues = VIDEO_TRANSCRIPTS[lessonId] ?? instructionCues;
  if (!cues) return;
  const durationSeconds = lessonId.endsWith("-cierre") ? 30 : 60;
  const blob = new Blob([buildSrt(cues, durationSeconds)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${lessonId}.srt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function updateLabChecklistDom(moduleId) {
  const pieces = checkLabPieces(state.classroomLabText[moduleId] ?? "");
  document.querySelectorAll("[data-lab-piece]").forEach((item) => {
    const found = pieces.found.includes(item.dataset.labPiece);
    item.classList.toggle("is-met", found);
    item.classList.toggle("is-missing", !found);
    const mark = item.querySelector("span");
    if (mark) mark.textContent = found ? "✓" : "○";
  });
}

function handleLearningClick(event) {
  const classroomLesson = event.target.closest("[data-classroom-lesson]");
  if (classroomLesson) {
    if (selectClassroomLesson(classroomLesson.dataset.classroomLesson)) {
      persistProgress();
      refreshLearningIsland();
      document.querySelector("#classroom-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    return;
  }
  const classroomTab = event.target.closest("[data-classroom-tab]");
  if (classroomTab) {
    state.classroomTab = classroomTab.dataset.classroomTab;
    refreshLearningIsland();
    return;
  }
  const classroomWsSection = event.target.closest("[data-classroom-ws-section]");
  if (classroomWsSection) {
    state.classroomWsSection = classroomWsSection.dataset.classroomWsSection;
    refreshLearningIsland();
    return;
  }
  const classroomModule = event.target.closest("[data-class-module]");
  if (classroomModule) {
    const moduleId = classroomModule.dataset.classModule;
    if (!courseModules.some(({ id }) => id === moduleId)) return;
    const continuingCurrentClass = moduleId === state.activeModuleId;
    state.section = "course";
    if (!continuingCurrentClass) {
      resetTutor();
      state.activeModuleId = moduleId;
      state.coursePhaseIndex = 0;
      state.highestUnlockedPhase = 0;
      state.practiceStepIndex = 0;
      // Bloque B (38): las elecciones de la micro-acción y del error
      // pertenecen a la clase anterior.
      state.classroomConceptChoice = null;
      state.classroomErrorChoice = null;
      const newModule = courseModules.find(({ id }) => id === moduleId) ?? courseModules[0];
      const newExercise = exercises.find(({ id }) => newModule.exerciseIds?.includes(id));
      state.classroomLessonId = defaultClassroomLessonId(newModule, newExercise);
      state.classroomVideoOpen = false;
      state.classroomInsElapsed = 0;
      state.classroomInsPlaying = false;
      state.classroomInsFinished = false;
      stopClassroomInsTimer();
      persistProgress();
    }
    refreshLearningIsland();
    if (!continuingCurrentClass) narrateClassroomInstruction();
    document.querySelector("#classroom-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
    // N-03: primera lección iniciada (una vez por cuenta y dispositivo).
    void recordFunnelEvent({ eventKey: "lesson_started", storage: scopedStorage });
    return;
  }
  const classroomPhase = event.target.closest("[data-class-phase]");
  if (classroomPhase) {
    const phaseIndex = Number(classroomPhase.dataset.classPhase);
    if (!Number.isInteger(phaseIndex) || phaseIndex < 0 || phaseIndex >= CLASSROOM_PHASES.length || phaseIndex > state.highestUnlockedPhase) return;
    resetTutor();
    state.coursePhaseIndex = phaseIndex;
    persistProgress();
    refreshLearningIsland();
    narrateClassroomInstruction();
    return;
  }
  const glossaryTerm = event.target.closest("[data-glossary-term]");
  if (glossaryTerm) {
    state.glossary = { moduleId: glossaryTerm.dataset.glossaryModule, term: glossaryTerm.dataset.glossaryTerm };
    refreshLearningIsland();
    return;
  }
  const demo = event.target.closest("[data-module-demo]");
  if (demo) {
    state.demoModuleId = state.demoModuleId === demo.dataset.moduleDemo ? null : demo.dataset.moduleDemo;
    refreshLearningIsland();
    return;
  }
  const moduleToggle = event.target.closest("[data-module-toggle]");
  if (moduleToggle) {
    const moduleId = moduleToggle.dataset.moduleToggle;
    if (!courseModules.some((module) => module.id === moduleId)) return;
    if (state.completedModules.has(moduleId)) state.completedModules.delete(moduleId);
    else {
      state.completedModules.add(moduleId);
      state.activeModuleId = moduleId;
      state.tutor.avatarState = "celebrating";
    }
    persistProgress();
    refreshLearningIsland();
    return;
  }
  const nav = event.target.closest("[data-nav]");
  if (nav) {
    const destination = nav.dataset.nav;
    if (state.section !== "lab" || state.current !== destination) resetTutor(destination);
    state.section = "lab";
    state.current = destination;
    state.tutor.collapsed = true;
    render();
    document.querySelector("#contenido")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  const studyOpen = event.target.closest("[data-study-open]");
  if (studyOpen) {
    state.studySelectedId = studyOpen.dataset.studyOpen;
    state.studyDraftNote = selectedStudyNote(state.studySelectedId)?.content ?? "";
    refreshLearningIsland();
    document.querySelector("#study-note")?.focus({ preventScroll: true });
    return;
  }
  const studyNavigate = event.target.closest("[data-study-navigate]");
  if (studyNavigate) {
    const item = state.studyItems.find((entry) => entry.id === studyNavigate.dataset.studyNavigate);
    if (!item) return;
    const destination = item.destination ?? {};
    if (destination.section === "external") {
      try {
        const url = new URL(destination.url);
        if (url.protocol !== "https:") return;
        window.open(url.href, "_blank", "noopener,noreferrer");
      } catch { /* Nunca abrir URLs no válidas o con protocolos activos. */ }
      return;
    }
    if (destination.section === "lab") {
      resetTutor(destination.exerciseId);
      state.section = "lab";
      state.current = destination.exerciseId;
      state.tutor.collapsed = true;
    } else {
      state.section = "course";
      state.openCourseModuleId = destination.moduleId ?? null;
      if (destination.moduleId) state.activeModuleId = destination.moduleId;
      if (destination.glossaryTerm) {
        state.glossaryOpen = true;
        state.glossary = { moduleId: "global", term: destination.glossaryTerm };
      }
    }
    render();
    document.querySelector("#contenido")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  const action = event.target.closest("[data-action]");
  if (!action) return;
  if (action.dataset.action === "anam-toggle") {
    // Bloque 56: el botón «Conectar avatar Anam» del aula. Los clics de
    // la isla no llegan al manejador de la app (stopPropagation), así
    // que la alternancia vive aquí también.
    void toggleAnamSession();
    return;
  }
  if (action.dataset.action === "pwa-install") {
    void promptPwaInstall();
    return;
  }
  if (action.dataset.action === "pwa-ios-hint") {
    pwaIosHintVisible = !pwaIosHintVisible;
    render();
    return;
  }
  if (action.dataset.action === "tutor-open") {
    state.tutor.collapsed = false;
    render();
    document.querySelector("[data-tutor-input]")?.focus({ preventScroll: true });
    return;
  }
  if (action.dataset.action === "classroom-narrate") {
    if (state.anam.status === "live" && state.anam.client) narrateClassroomInstruction();
    else if (tutorSpeaker.enabled && state.tutor.avatarState === "explaining") {
      tutorSpeaker.stop();
      state.tutor.avatarState = "idle";
    } else narrateClassroomInstruction({ browserFallback: true });
    refreshTutorPanel();
    return;
  }
  if (action.dataset.action === "classroom-next-phase") {
    advanceClassroomPhase();
    return;
  }
  if (action.dataset.action === "classroom-practice-step-done") {
    completePracticeInstruction();
    return;
  }
  if (action.dataset.action === "classroom-concept-choice") {
    // Bloque B (38): micro-acción del Concepto — elegir cuál petición
    // dice qué observar y con qué datos. Solo memoria de esta vista.
    state.classroomConceptChoice = { moduleId: state.activeModuleId, choice: action.dataset.choice || "" };
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "classroom-error-choice") {
    // Bloque B (38): elección de la fila con el error en el momento de
    // Error productivo. Solo memoria de esta vista.
    state.classroomErrorChoice = { moduleId: state.activeModuleId, choice: action.dataset.choice || "" };
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "classroom-save-footprint") {
    // Bloque B (38): la huella escrita y la pregunta abierta quedan en
    // la sesión (sessionStorage, ámbito por usuario); una huella vacía
    // no se guarda.
    const input = document.querySelector("[data-classroom-footprint-input]");
    const script = restructuredScriptFor(state.activeModuleId);
    const saved = saveClassroomFootprint(getSessionStorage(), {
      moduleId: state.activeModuleId,
      footprint: input?.value ?? "",
      openQuestion: script?.openQuestion ?? "",
      scope: activeStorageScope,
    });
    if (saved.ok) state.classroomFootprints = loadClassroomFootprints(getSessionStorage(), { scope: activeStorageScope }) || {};
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "classroom-reentry-continue") {
    // Bloque D (40): la reentrada no bloquea — seguir donde iba es
    // descartarla en esta vista e ir a la clase.
    state.classroomReentryDismissed = true;
    refreshLearningIsland();
    document.querySelector("#classroom-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (action.dataset.action === "classroom-reentry-dismiss") {
    // Bloque D (40): descartar la reentrada y ver la portada del acto.
    state.classroomReentryDismissed = true;
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "classroom-complete") {
    const moduleId = action.dataset.moduleId;
    if (!courseModules.some(({ id }) => id === moduleId)) return;
    state.completedModules.add(moduleId);
    state.activeModuleId = moduleId;
    state.tutor.avatarState = "celebrating";
    persistProgress();
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "classroom-play-video") {
    state.classroomVideoOpen = true;
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "classroom-ins-toggle") {
    if (state.classroomInsPlaying) {
      state.classroomInsPlaying = false;
      stopClassroomInsTimer();
    } else {
      if (state.classroomInsElapsed >= 60) state.classroomInsElapsed = 0;
      state.classroomInsPlaying = true;
      startClassroomInsTimer();
    }
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "classroom-ins-finish") {
    finishClassroomInstructions();
    return;
  }
  if (action.dataset.action === "classroom-ins-replay") {
    const lesson = flattenClassroomLessons(courseModules, exercises).find(({ lesson: item }) => item.id === state.classroomLessonId)?.lesson;
    state.classroomInsFinished = false;
    if (lesson?.guide?.video) {
      // Video real: vuelve al póster; sin temporizador.
      state.classroomVideoOpen = false;
      state.classroomInsElapsed = 0;
      state.classroomInsPlaying = false;
    } else {
      state.classroomInsElapsed = 0;
      state.classroomInsPlaying = true;
      startClassroomInsTimer();
    }
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "classroom-goto-practice") {
    selectClassroomLesson(`${state.activeModuleId}-practica`);
    refreshLearningIsland();
    document.querySelector("#classroom-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (action.dataset.action === "classroom-lesson-done") {
    const lessonId = action.dataset.lessonId;
    if (lessonId) {
      if (state.classroomDone[lessonId]) delete state.classroomDone[lessonId];
      else state.classroomDone[lessonId] = true;
      saveClassroomLessons();
    }
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "classroom-save-note") {
    state.classroomTab = "notas";
    refreshLearningIsland();
    document.querySelector("#classroom-note")?.focus({ preventScroll: true });
    return;
  }
  if (action.dataset.action === "classroom-download-srt") {
    downloadClassroomSrt(action.dataset.lessonId);
    return;
  }
  if (action.dataset.action === "classroom-lab-open") {
    const module = courseModules.find(({ id }) => id === state.activeModuleId) ?? courseModules[0];
    selectClassroomLesson(`${module.id}-practica`);
    openNoraForClassroom(module, `Abrimos el laboratorio del Módulo ${module.week}: ${module.title}. Escribe tus instrucciones y te las reviso pieza por pieza.`);
    render();
    document.querySelector("#classroom-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (action.dataset.action === "classroom-lab-review") {
    const module = courseModules.find(({ id }) => id === state.activeModuleId) ?? courseModules[0];
    const pieces = checkLabPieces(state.classroomLabText[module.id] ?? "");
    state.classroomLabReview = { moduleId: module.id, ...pieces };
    const pieceLabels = { contexto: "contexto", datos: "datos permitidos", tarea: "tarea", formato: "formato", verificacion: "verificación" };
    openNoraForClassroom(module, pieces.missing.length
      ? `Revisé tus instrucciones del Módulo ${module.week}: tienes ${pieces.found.length} de 5 piezas. Te faltan: ${pieces.missing.map((id) => pieceLabels[id] ?? id).join(", ")}. ¿Quieres que te ayude con alguna?`
      : `Revisé tus instrucciones del Módulo ${module.week}: tienen las 5 piezas. Bien hecho; revísalas una vez más antes de usarlas.`);
    render();
    document.querySelector("#classroom-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (action.dataset.action === "classroom-lab-ask") {
    if (action.dataset.question) void sendTutorMessage(action.dataset.question);
    return;
  }
  if (action.dataset.action === "classroom-deep-practice" || action.dataset.action === "classroom-deep-simple") {
    const module = courseModules.find(({ id }) => id === state.activeModuleId) ?? courseModules[0];
    const question = action.dataset.action === "classroom-deep-practice"
      ? `Dame preguntas de práctica sobre el Módulo ${module.week}: ${module.title}.`
      : `Explica de forma sencilla el tema del Módulo ${module.week}: ${module.title}.`;
    void sendTutorMessage(question);
    return;
  }
  if (action.dataset.action === "clear-learning-progress") {
    if (!window.confirm("¿Quieres reiniciar el curso? Se borrará tu avance en este dispositivo y en tu cuenta, y volverás a la primera clase.")) return;
    clearLearningProgress();
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "download-portfolio") {
    downloadPortfolio();
    return;
  }
  if (action.dataset.action === "toggle-glossary") {
    state.glossaryOpen = !state.glossaryOpen;
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "study-close") {
    state.studySelectedId = "";
    state.studyDraftNote = "";
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "study-more") {
    state.studyVisibleCount += 60;
    const root = action.closest("[data-learning-island]") || app;
    const results = root.querySelector("[data-study-results]");
    if (results) results.innerHTML = renderStudyResults();
    return;
  }
  if (action.dataset.action === "study-export") {
    void downloadStudyDatabase();
    return;
  }
  if (action.dataset.action === "study-delete-note") {
    if (!state.studyDb || !action.dataset.noteId) return;
    const db = state.studyDb;
    void db.deleteNote(action.dataset.noteId).then(async () => {
      if (state.studyDb !== db) return;
      state.studyNotes = await db.listNotes();
      state.studyDraftNote = "";
      refreshLearningIsland();
    }).catch(() => { state.studyDbWarning = "No se pudo eliminar la nota local."; refreshLearningIsland(); });
    return;
  }
  if (action.dataset.action === "complete-onboarding") {
    if (!state.onboardingDraft) return;
    persistOnboarding();
    refreshLearningIsland();
    document.querySelector("[data-testid='onboarding-complete']")?.focus({ preventScroll: true });
    return;
  }
  if (action.dataset.action === "reset-onboarding") {
    state.onboardingLevel = "";
    state.onboardingDraft = "";
    try { progressStorage?.removeItem("contaia.onboarding.v1"); } catch { /* Si el almacenamiento falla, queda en memoria. */ }
    refreshLearningIsland();
    return;
  }
  const exercise = exercises.find((item) => item.id === action.dataset.id);
  if (!exercise) return;
  const stage = getGuidedStage({ attempted: state.attempted.has(exercise.id), hintSeen: state.hints.has(exercise.id), solutionSeen: state.revealed.has(exercise.id) });
  if (action.dataset.action === "mark-reviewed") {
    const feedback = state.feedback.get(exercise.id);
    if (!["prompt", "written"].includes(exercise.kind) || !state.attempted.has(exercise.id) || feedback?.status === "incompleto") return;
    state.completed.add(exercise.id);
    persistProgress();
    refreshLearningIsland();
    return;
  }
  if (action.dataset.action === "hint" && stage !== "hint") return;
  if (action.dataset.action === "solution" && stage !== "example") return;
  if (action.dataset.action === "check") checkAnswer(exercise);
  if (action.dataset.action === "hint") state.hints.add(exercise.id);
  if (action.dataset.action === "solution") state.revealed.add(exercise.id);
  if (action.dataset.action === "hint" || action.dataset.action === "solution") refreshLearningIsland();
}

function handleLearningSubmit(event) {
  const studyForm = event.target.closest("[data-study-note-form]");
  if (!studyForm) return;
  event.preventDefault();
  if (!state.studyDb || !state.studySelectedId) return;
  state.studyDraftNote = studyForm.querySelector("[data-study-note]")?.value ?? state.studyDraftNote;
  const db = state.studyDb;
  void db.saveNote({ id: `note:${state.studySelectedId}`, itemId: state.studySelectedId, content: state.studyDraftNote, updatedAt: Date.now() }).then(async () => {
    if (state.studyDb !== db) return;
    state.studyNotes = await db.listNotes();
    refreshLearningIsland();
    document.querySelector("#study-note")?.focus({ preventScroll: true });
  }).catch(() => { state.studyDbWarning = "Escribe una nota breve para guardarla en la base local."; refreshLearningIsland(); });
}

function handleLearningToggle(event) {
  const moduleCard = event.target.closest?.("details[data-course-module]");
  if (!moduleCard) return;
  state.activeModuleId = moduleCard.dataset.courseModule;
  state.openCourseModuleId = moduleCard.open ? moduleCard.dataset.courseModule : "__none__";
  refreshTutorPanel();
}

function handleLearningInput(event) {
  if (event.target.matches("[data-classroom-note]")) {
    const lessonId = event.target.dataset.lessonId;
    if (lessonId) {
      state.classroomNotes[lessonId] = event.target.value;
      saveClassroomNotes();
    }
    return;
  }
  if (event.target.matches("[data-lab-instructions]")) {
    const moduleId = event.target.dataset.moduleId;
    if (moduleId) {
      state.classroomLabText[moduleId] = event.target.value;
      saveClassroomLab();
      document.querySelectorAll("[data-lab-instructions]").forEach((field) => {
        if (field !== event.target) field.value = event.target.value;
      });
      updateLabChecklistDom(moduleId);
    }
    return;
  }
  if (event.target.matches("[data-study-search]")) {
    state.studyQuery = event.target.value;
    state.studyVisibleCount = 60;
    const root = event.target.closest("[data-learning-island]") || app;
    const results = root.querySelector("[data-study-results]");
    if (results) results.innerHTML = renderStudyResults();
    const count = root.querySelector(".study-browser .count-pill");
    if (count) count.textContent = `${searchStudyItems(state.studyItems, state.studyQuery, state.studyKind).length} resultados`;
    return;
  }
  if (event.target.matches("[data-study-note]")) {
    state.studyDraftNote = event.target.value;
    return;
  }
  if (event.target.matches("[data-answer]")) {
    state.answers.set(event.target.dataset.answer, event.target.value);
    const counter = event.target.closest(".writing-prompt")?.querySelector(".field-meta span:last-child");
    if (counter) counter.textContent = `${event.target.value.length} / 1600`;
  }
}

function handleLearningChange(event) {
  if (event.target.matches("[data-study-filter]")) {
    state.studyKind = event.target.value;
    state.studyVisibleCount = 60;
    const root = event.target.closest("[data-learning-island]") || app;
    const results = root.querySelector("[data-study-results]");
    if (results) results.innerHTML = renderStudyResults();
    const count = root.querySelector(".study-browser .count-pill");
    if (count) count.textContent = `${searchStudyItems(state.studyItems, state.studyQuery, state.studyKind).length} resultados`;
    return;
  }
  if (event.target.matches("[name='onboarding-level']")) {
    state.onboardingDraft = event.target.value;
    const button = event.target.closest("[data-learning-island]")?.querySelector("[data-action='complete-onboarding']");
    if (button) button.disabled = false;
    return;
  }
  if (event.target.matches("[data-choice]")) {
    state.selections.set(event.target.dataset.choice, event.target.value);
    const exercise = exercises.find((item) => item.id === event.target.dataset.choice);
    if (exercise) state.feedback.delete(exercise.id);
    refreshLearningIsland();
  }
}

function handleLearningEvent(type, event) {
  if (type === "click") handleLearningClick(event);
  else if (type === "submit") handleLearningSubmit(event);
  else if (type === "toggle") handleLearningToggle(event);
  else if (type === "input") handleLearningInput(event);
  else if (type === "change") handleLearningChange(event);
}

// Bloque 16: cierra el diálogo de inicio de sesión y devuelve el foco
// al botón "Iniciar sesión" (el que lo abrió).
function closeAuthDialog() {
  authState.open = false;
  render();
  document.querySelector("[data-action='auth-toggle']")?.focus({ preventScroll: true });
}

app.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (authState.open) {
    closeAuthDialog();
    return;
  }
  // Bloque 56: Escape cierra el panel flotante del Asistente (y con él,
  // al re-renderizar, se detiene la sesión Anam si estaba en vivo).
  if (isAssistantPanelOpen()) {
    state.assistantPanel.open = false;
    render();
    return;
  }
  const header = app.querySelector(".public-header-menu-open");
  if (!header) return;
  const toggle = header.querySelector("[data-action='public-nav-toggle']");
  setPublicNavigationOpen(header, false);
  toggle?.focus({ preventScroll: true });
});

app.addEventListener("click", (event) => {
  const navToggle = event.target.closest?.("[data-action='public-nav-toggle']");
  if (navToggle) {
    const header = navToggle.closest(".public-header");
    setPublicNavigationOpen(header, navToggle.getAttribute("aria-expanded") !== "true");
    return;
  }
  const cookieChoice = event.target.closest?.("[data-cookie-choice]");
  if (cookieChoice) {
    const choice = cookieChoice.dataset.cookieChoice;
    if (choice === "accepted" || choice === "rejected") {
      try { saveCookieConsent(choice); } catch { /* La elección se puede repetir en /cookies. */ }
      const banner = app.querySelector("[data-cookie-banner]");
      banner?.remove();
      render();
    }
    return;
  }
  // Reparación N2 (AV 141): el botón del aviso de versión nueva
  // recarga la página para correr el despliegue vigente.
  const versionReload = event.target.closest?.("[data-action='version-reload']");
  if (versionReload) {
    location.reload();
    return;
  }
  // Fase 5e: interruptor de modo oscuro de Herramientas. No necesita
  // re-render: el atributo cambia las variables CSS y toggleToolsTheme
  // ya sincroniza la etiqueta de todos los botones.
  const themeToggle = event.target.closest?.("[data-tools-theme-toggle]");
  if (themeToggle) {
    toggleToolsTheme();
    return;
  }
  const publicNavLink = event.target.closest?.(".public-nav a");
  if (publicNavLink) {
    const header = publicNavLink.closest(".public-header");
    if (header?.classList.contains("public-header-menu-open")) setPublicNavigationOpen(header, false);
  }
  if (event.target.closest?.("[data-learning-island]")) return;
  if (isAuthCloseClick(event.target)) {
    closeAuthDialog();
    return;
  }
  // Bloque 43: los botones data-nav del shell (marca del sidebar, «Inicio»
  // de la navegación móvil inferior y logo de la barra) no tenían manejador
  // fuera de la isla de aprendizaje: el único data-nav vivía en
  // handleLearningClick, que solo recibe clics dentro de la isla. Sin esta
  // rama esos botones no hacían nada.
  const nav = event.target.closest("[data-nav]");
  if (nav) {
    const destination = nav.dataset.nav;
    if (state.section !== "lab" || state.current !== destination) resetTutor(destination);
    state.section = "lab";
    state.current = destination;
    state.tutor.collapsed = true;
    render();
    document.querySelector("#contenido")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  // Bloque 43: lo mismo vale para data-class-module del desplegable «Clases»
  // de la barra: solo existía dentro de la isla, así que elegir una clase
  // desde la barra no navegaba. Réplica de la rama de handleLearningClick,
  // con render() en vez de refreshLearningIsland() porque desde el shell la
  // sección puede no ser ya el curso.
  const classroomModule = event.target.closest("[data-class-module]");
  if (classroomModule) {
    const moduleId = classroomModule.dataset.classModule;
    if (!courseModules.some(({ id }) => id === moduleId)) return;
    const continuingCurrentClass = moduleId === state.activeModuleId;
    state.section = "course";
    if (!continuingCurrentClass) {
      resetTutor();
      state.activeModuleId = moduleId;
      state.coursePhaseIndex = 0;
      state.highestUnlockedPhase = 0;
      state.practiceStepIndex = 0;
      // Bloque B (38): las elecciones de la micro-acción y del error
      // pertenecen a la clase anterior.
      state.classroomConceptChoice = null;
      state.classroomErrorChoice = null;
      persistProgress();
    }
    render();
    if (!continuingCurrentClass) narrateClassroomInstruction();
    document.querySelector("#classroom-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const journalMountRetry = event.target.closest("[data-journal-mount-retry]");
  if (journalMountRetry) {
    // P0: reintento visible cuando Pólizas no pudo montarse.
    render();
    return;
  }
  const section = event.target.closest("[data-section]");
  if (section) {
    state.section = ["course", "lab", "study", "advisor", "cfdi", "reconciliation", "journal", "ledger", "diot", "workpapers", "monitor", "tools", "downloads"].includes(section.dataset.section) ? section.dataset.section : "course";
    if (state.section === "advisor") {
      state.openAssistant.returnSection = "";
      // Bloque 56: al entrar en la página completa el panel flotante se
      // cierra; el chat ya está abierto a pantalla completa.
      state.assistantPanel.open = false;
    }
    // Bloque 33: la reapertura del vídeo es transitoria a una visita al
    // panel; al salir se resetea para que la próxima entrada dependa solo
    // de la marca en localStorage.
    if (state.section !== "advisor") state.openAssistant.introVideoReopened = false;
    resetTutor(state.section === "lab" ? "home" : null);
    if (state.section === "lab") state.current = "home";
    if (state.section !== "tools") state.toolsNotice = "";
    if (state.section === "study") void initializeStudyDatabase();
    render();
    if (state.section === "tools") void loadToolsWorkspace();
    document.querySelector("#contenido")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  const toolsUi = event.target.closest("[data-tools-ui]");
  if (toolsUi) {
    const action = toolsUi.dataset.toolsUi;
    if (action === "profile-new") openFiscalProfileForm();
    else if (action === "profile-edit") openFiscalProfileForm(toolsWorkspace.profiles.find((profile) => profile.id === toolsWorkspace.selectedProfileId) || null);
    else if (action === "cancel") closeToolsForms();
    else if (action === "refresh") void loadToolsWorkspace();
    else if (action === "premium-info") state.toolsNotice = "Premium aún está en preparación. No se activa ningún cobro ni entitlement desde esta vista; las capacidades efectivas se decidirán server-side.";
    else if (action === "premium-dismiss") state.toolsNotice = "Continúas con el plan Free. Tus archivos y resultados locales no cambian.";
    render();
    if (action === "profile-new" || action === "profile-edit") app.querySelector("[data-tools-profile-form] [name='legal_name']")?.focus({ preventScroll: true });
    return;
  }
  const toolAction = event.target.closest("[data-tool-action]");
  if (toolAction) {
    const tool = toolAction.dataset.toolAction;
    if (tool === "cfdi") {
      state.section = "cfdi";
      state.toolsNotice = "";
    } else if (tool === "cfdi-ai") {
      state.section = "cfdi";
      state.toolsNotice = "El Asistente IA CFDI se habilita después de analizar un lote local.";
    } else if (tool === "reconciliation") {
      state.section = "reconciliation";
      state.toolsNotice = "";
    } else if (tool === "accounting") {
      state.section = "journal";
      state.toolsNotice = "";
    } else if (tool === "ledger") {
      state.section = "ledger";
      state.toolsNotice = "";
    } else if (tool === "diot") {
      state.section = "diot";
      state.toolsNotice = "";
    } else if (tool === "workpapers") {
      state.section = "workpapers";
      state.toolsNotice = "";
    } else if (tool === "monitor") {
      state.section = "monitor";
      state.toolsNotice = "";
    } else if (tool === "payroll") {
      state.section = "payroll";
      state.toolsNotice = "";
    } else if (tool === "pagos-tabla") {
      state.section = "pagos";
      state.toolsNotice = "";
    } else if (tool === "tablas-hibrido") {
      state.section = "hibrido";
      state.toolsNotice = "";
    } else if (tool === "fiscal-profile") {
      state.section = "tools";
      state.toolsNotice = "";
      openFiscalProfileForm();
    } else {
      // Todo local: una acción de herramienta desconocida solo vuelve al
      // panel; ya no abre ningún formulario de registro de conexiones.
      state.section = "tools";
      state.toolsNotice = "";
    }
    render();
    if (state.section === "tools") app.querySelector("[data-tools-profile-form] [name='legal_name']")?.focus({ preventScroll: true });
    if (state.section === "tools" && !toolsWorkspace.loaded) void loadToolsWorkspace();
    document.querySelector("#contenido")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  const starterPrompt = event.target.closest("[data-open-prompt]");
  if (starterPrompt) {
    const input = app.querySelector("[data-open-input]");
    if (input) {
      input.value = starterPrompt.dataset.openPrompt || "";
      input.focus({ preventScroll: true });
    }
    return;
  }
  const artifactButton = event.target.closest("[data-open-artifact]");
  if (artifactButton) {
    const message = state.openAssistant.messages[Number(artifactButton.dataset.openArtifact)];
    if (message?.artifact) {
      try { downloadDocumentArtifact(message.artifact); }
      catch { state.openAssistant.documentError = "No se pudo preparar la descarga."; refreshTutorPanel(); }
    }
    return;
  }
  if (event.target.closest('[data-action="cfdi-context-clear"]')) {
    state.openAssistant.cfdiContext = null;
    state.openAssistant.draft = "";
    clearAssistantDraft(getSessionStorage());
    render();
    return;
  }
  if (event.target.closest('[data-action="assistant-intro-close"]')) {
    // Bloque 33: cerrar marca el vídeo como visto (en localStorage, o en
    // memoria si el storage no está disponible) y lo oculta. Si se abrió
    // bajo demanda la marca ya existía; si se abrió sin marca, cerrarlo
    // la crea. En ningún caso se borra nada.
    markIntroVideoSeen(progressStorage);
    state.openAssistant.introVideoReopened = false;
    render();
    return;
  }
  if (event.target.closest('[data-action="assistant-intro-reopen"]')) {
    // Bloque 33: reapertura bajo demanda; no toca la marca.
    state.openAssistant.introVideoReopened = true;
    render();
    return;
  }
  const action = event.target.closest("[data-action]");
  if (!action) return;
  if (action.dataset.action === "cfdi-demo-run") {
    void runPublicCfdiDemo();
    return;
  }
  if (action.dataset.action === "feed-show-all" || action.dataset.action === "feed-show-less") {
    // Bloque 27: expande o contrae el feed en la misma página. Los
    // ítems extra ya están en el DOM (hidden); solo se muestran.
    const list = app.querySelector("[data-feed-list]");
    const expanded = action.dataset.action === "feed-show-all";
    for (const item of list?.querySelectorAll(".public-feed-item--extra") ?? []) item.hidden = !expanded;
    const total = action.dataset.feedTotal || list?.querySelectorAll(".public-feed-item").length || "";
    action.dataset.action = expanded ? "feed-show-less" : "feed-show-all";
    action.setAttribute("aria-expanded", String(expanded));
    action.textContent = expanded ? "Ver menos avisos" : `Ver todos los avisos (${total})`;
    return;
  }
  if (action.dataset.action === "hero-title-neon-toggle") {
    const frame = document.querySelector(".hero-title-neon");
    const paused = frame?.classList.toggle("is-paused") ?? false;
    action.setAttribute("aria-pressed", String(paused));
    action.setAttribute("aria-label", paused ? "Reanudar la animación neón del título" : "Pausar la animación neón del título");
    action.textContent = paused ? "Reanudar animación ▶" : "Pausar animación ❚❚";
    return;
  }
  if (action.dataset.action === "nora-bubble") {
    // Bloque 25: la burbuja reutiliza el chat existente. Sin sesión abre
    // el inicio de sesión; en el analizador con análisis en curso prepara
    // el mismo resumen depurado cfdi-summary-v1 que dejaba la tarjeta
    // inline; en el resto de páginas abre el chat normal con Nora.
    // Bloque 56: la burbuja abre el panel flotante en el mismo lugar,
    // sin navegar a la página completa del Asistente.
    const target = resolveNoraBubbleAction({ loggedIn: Boolean(currentUser()), section: state.section, hasCfdiAnalysis: Boolean(cfdiState.analysis), assistantOpen: isAssistantPanelOpen() });
    if (target === "open-auth") {
      authState.open = true;
      authState.message = "";
      authState.error = false;
      render();
      document.querySelector("#auth-identifier")?.focus({ preventScroll: true });
      return;
    }
    if (target === "none") return;
    if (action.dataset.noraBubbleContext === "cfdi" && cfdiState.analysis) {
      handleCfdiAskNora(buildNoraCfdiContext(cfdiState.analysis), NORA_BUBBLE_CFDI_PROMPT);
      return;
    }
    state.openAssistant.returnSection = state.section === "advisor" ? state.openAssistant.returnSection : state.section;
    state.assistantPanel.open = true;
    render();
    app.querySelector("[data-floating-input]")?.focus({ preventScroll: true });
    return;
  }
  if (action.dataset.action === "assistant-panel-close") {
    // Bloque 56: cerrar el panel vuelve a la página de debajo. Si hay
    // una sesión Anam en vivo, renderView la detiene (la misma regla que
    // al salir del aula o del Asistente).
    state.assistantPanel.open = false;
    render();
    return;
  }
  if (action.dataset.action === "nora-ir-creador") {
    // Reparación chat flotante (AV 146): la propuesta de creación
    // quedó lista en la isla; ir al Creador para revisarla con su
    // vista previa y aplicar o descartar. Se cierra el panel flotante,
    // como al cerrar el chat desde su propio botón.
    state.assistantPanel.open = false;
    state.section = "hibrido";
    render();
    document.querySelector("#contenido")?.focus({ preventScroll: true });
    return;
  }
  if (action.dataset.action === "open-assistant-close") {
    const target = state.openAssistant.returnSection && state.openAssistant.returnSection !== "advisor" ? state.openAssistant.returnSection : "course";
    state.openAssistant.returnSection = "";
    state.section = target;
    render();
    document.querySelector("#contenido")?.focus({ preventScroll: true });
    return;
  }
  if (action.dataset.action === "auth-toggle") {
    authState.open = true;
    authState.message = "";
    authState.error = false;
    render();
    document.querySelector("#auth-identifier")?.focus({ preventScroll: true });
    return;
  }
  if (action.dataset.action === "exe-cambiar-sesion") {
    // Fase 3 (3.5): guarda la vista y reabre la pantalla de inicio.
    void cambiarSesionExe({ seccion: state.section, current: state.current });
    return;
  }
  if (action.dataset.action === "auth-password-toggle") {
    const input = document.querySelector("#auth-password");
    if (!input) return;
    const visible = input.type === "password";
    input.type = visible ? "text" : "password";
    action.setAttribute("aria-pressed", String(visible));
    action.setAttribute("aria-label", visible ? "Ocultar contraseña" : "Mostrar contraseña");
    return;
  }
  if (action.dataset.action === "auth-retry-init") {
    // Bloque 42: reintenta el inicio del cliente de auth tras un fallo.
    // La puerta se repinta sola cuando el inicio termina (ver el
    // manejador de contaia:auth-updated).
    void retryAuthInit().catch(() => {});
    return;
  }
  if (action.dataset.action === "auth-signout") {
    // Fase 5d: la foto del Monitor se borra del servidor ANTES de
    // cerrar sesión, con la sesión aún viva. Después de signOut() la
    // RLS (auth.uid() = user_id) ya no dejaría borrarla y la foto
    // resucitaría en el próximo inicio de sesión. El borrado nunca
    // bloquea el cierre: si falla, la sesión se cierra igual.
    void (async () => {
      await deleteToolState(getToolStateClient(), "monitor");
      await signOut();
    })();
    return;
  }
  if (action.dataset.action === "tutor-open") {
    state.tutor.collapsed = false;
    render();
    document.querySelector("[data-tutor-input]")?.focus({ preventScroll: true });
    return;
  }
  if (action.dataset.action === "tutor-toggle") {
    state.tutor.collapsed = !state.tutor.collapsed;
    render();
    if (!state.tutor.collapsed) document.querySelector("[data-tutor-input]")?.focus({ preventScroll: true });
    return;
  }
  if (action.dataset.action === "tutor-resize") {
    const direction = action.dataset.size === "larger" ? 1 : -1;
    state.tutor.panelWidth = Math.max(340, Math.min(760, state.tutor.panelWidth + direction * 56));
    state.tutor.panelHeight = Math.max(420, Math.min(820, state.tutor.panelHeight + direction * 64));
    render();
    return;
  }
  if (action.dataset.action === "open-document-remove") {
    if (tutorBusy()) return;
    state.openAssistant.documentText = "";
    state.openAssistant.documentName = "";
    state.openAssistant.documentFile = null;
    state.openAssistant.documentTruncated = false;
    state.openAssistant.documentPageCount = null;
    state.openAssistant.documentError = "";
    refreshTutorPanel();
    return;
  }
  if (action.dataset.action === "tutor-document-remove") {
    if (state.tutor.pending) return;
    state.tutor.documentText = "";
    state.tutor.documentName = "";
    state.tutor.documentFile = null;
    state.tutor.documentTruncated = false;
    state.tutor.documentPageCount = null;
    state.tutor.documentError = "";
    refreshTutorPanel();
    return;
  }
  if (action.dataset.action === "tutor-cancel") {
    const pendingConversation = state.tutor.pending ? state.tutor : state.openAssistant;
    pendingConversation.abortController?.abort();
    return;
  }
  if (action.dataset.action === "tutor-voice") {
    state.tutor.voiceEnabled = tutorSpeaker.setEnabled(!state.tutor.voiceEnabled);
    render();
    return;
  }
  if (action.dataset.action === "anam-toggle") {
    // Bloque 56: «Conectar avatar Anam» (aula, página completa y panel
    // flotante). El manejador del aula vive en handleLearningClick porque
    // la isla detiene la propagación de sus clics.
    void toggleAnamSession();
    return;
  }
});

app.addEventListener("submit", (event) => {
  if (event.target.closest?.("[data-learning-island]")) return;
  const recoveryUpdateForm = event.target.closest("[data-recovery-update-form]");
  if (recoveryUpdateForm) {
    event.preventDefault();
    const formData = new FormData(recoveryUpdateForm);
    authState.recoveryPassword = String(formData.get("password") || "");
    authState.recoveryPasswordConfirmation = String(formData.get("passwordConfirmation") || "");
    void updatePassword();
    return;
  }
  const recoveryForm = event.target.closest("[data-recovery-form]");
  if (recoveryForm) {
    event.preventDefault();
    authState.identifier = String(new FormData(recoveryForm).get("email") || "").trim();
    void resetPassword();
    return;
  }
  const contactForm = event.target.closest("[data-contact-form]");
  if (contactForm) {
    event.preventDefault();
    const formData = new FormData(contactForm);
    const status = contactForm.querySelector("[data-contact-status]");
    try {
      saveContactMessage({
        name: String(formData.get("name") || ""),
        email: String(formData.get("email") || ""),
        topic: String(formData.get("topic") || ""),
        message: String(formData.get("message") || ""),
      });
      contactForm.reset();
      if (status) {
        status.hidden = false;
        status.textContent = "Mensaje guardado solo en este navegador. Todavía no hay correo oficial de soporte, así que aún no podemos responderte por correo.";
      }
    } catch (error) {
      if (status) {
        status.hidden = false;
        status.textContent = error instanceof Error ? error.message : "No se pudo guardar tu mensaje.";
      }
    }
    return;
  }
  const interestForm = event.target.closest("[data-interest-form]");
  if (interestForm) {
    event.preventDefault();
    const formData = new FormData(interestForm);
    const email = String(formData.get("email") || "").trim();
    const destination = String(formData.get("destino") || "");
    if (!email || !["cfdi", "asistente", "curso"].includes(destination)) return;
    try { sessionStorage.setItem("contaia.signup.prefill-email", email); } catch { /* Si el almacenamiento falla, el registro permite escribirlo manualmente. */ }
    const destinationLabels = { cfdi: "ContaIA Herramientas", asistente: "Nora · Asistente", curso: "ContaIA Aprende" };
    const toast = interestForm.querySelector("[data-lead-toast]");
    const toastMessage = interestForm.querySelector("[data-lead-toast-message]");
    const submitButton = interestForm.querySelector(".public-lead-submit");
    if (toast && toastMessage && submitButton) {
      toastMessage.textContent = `Abriendo el registro para ${destinationLabels[destination]}…`;
      toast.hidden = false;
      toast.classList.remove("is-visible");
      requestAnimationFrame(() => toast.classList.add("is-visible"));
      submitButton.disabled = true;
      submitButton.innerHTML = 'Preparando tu ruta… <span aria-hidden="true">✓</span>';
    }
    window.setTimeout(() => window.location.assign(`/registro?destino=${encodeURIComponent(destination)}`), 1100);
    return;
  }
  const registerForm = event.target.closest("[data-register-form]");
  if (registerForm) {
    event.preventDefault();
    const formData = new FormData(registerForm);
    authState.identifier = String(formData.get("identifier") || "").trim();
    authState.password = String(formData.get("password") || "");
    void signUp();
    return;
  }
  const authForm = event.target.closest("[data-auth-form]");
  if (authForm) {
    event.preventDefault();
    const formData = new FormData(authForm);
    authState.identifier = String(formData.get("identifier") || "").trim();
    authState.password = String(formData.get("password") || "");
    void signIn();
    return;
  }
  const toolsProfileForm = event.target.closest("[data-tools-profile-form]");
  if (toolsProfileForm) {
    event.preventDefault();
    const formData = new FormData(toolsProfileForm);
    void saveFiscalProfile({
      legal_name: formData.get("legal_name"), rfc: formData.get("rfc"),
      tax_regime: formData.get("tax_regime"), fiscal_zip: formData.get("fiscal_zip"),
      fiscal_email: formData.get("fiscal_email"), phone: formData.get("phone"),
      active: formData.getAll("active").includes("true"),
    });
    return;
  }
  const form = event.target.closest("[data-tutor-form]");
  if (!form) return;
  event.preventDefault();
  const input = form.querySelector("[data-tutor-input]");
  const text = input?.value ?? "";
  if (!text.trim()) return;
  input.value = "";
  // Bloque 56: el formulario flotante comparte la conversación abierta
  // con la página completa; el borrador se limpia igual al enviar.
  const isOpenForm = form.hasAttribute("data-open-form") || form.hasAttribute("data-floating-form");
  if (isOpenForm) state.openAssistant.draft = "";
  if (isOpenForm) clearAssistantDraft(getSessionStorage());
  sendTutorMessage(text, { includeDocument: true, openMode: isOpenForm });
});

app.addEventListener("input", (event) => {
  if (event.target.closest?.("[data-learning-island]")) return;
  if (event.target.matches("#auth-identifier")) {
    authState.identifier = event.target.value;
    return;
  }
  // Bloque 19: al empezar a escribir, Nora escucha (inclinación breve de
  // la mascota del panel). Es solo una clase sobre el DOM actual: no se
  // re-renderiza el panel para no robar el foco del campo. Al enviar, el
  // estado pasa a "thinking" y la clase se pierde con el re-render.
  if (event.target.matches?.("[data-tutor-input]")) {
    const mascot = app.querySelector('[data-testid="nora-panel"] [data-nora-mascot]');
    mascot?.classList?.toggle?.("is-listening", event.target.value.trim().length > 0);
  }
  if (event.target.matches?.("[data-tutor-input]") && event.target.closest?.("[data-open-form], [data-floating-form]")) {
    // Bloque 37: la pregunta sin enviar se conserva en la sesión.
    persistOpenAssistantDraft(event.target.value);
  }
});

app.addEventListener("change", (event) => {
  if (event.target.closest?.("[data-learning-island]")) return;
  if (event.target.matches("[data-tools-profile-select]")) {
    state.toolsNotice = "";
    void loadProfileConnections(event.target.value);
    return;
  }
  if (event.target.matches("[data-open-document]")) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void loadTutorDocument(file, { openMode: true });
    return;
  }
  if (event.target.matches("[data-tutor-document]")) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void loadTutorDocument(file);
    return;
  }
  if (event.target.matches("[data-tutor-provider]")) {
    state.tutor.provider = state.tutor.providers.some(({ id }) => id === event.target.value) ? event.target.value : state.tutor.defaultProvider;
    // Al cambiar de modo, la insignia vuelve a reflejar la selección hasta
    // que llegue la próxima respuesta (Bloque 20).
    state.tutor.lastMode = "";
    state.tutor.lastFallback = false;
    refreshTutorPanel();
    return;
  }
});

// PWA instalable. El botón «Instalar
// app» solo aparece cuando el navegador ofrece instalar (Chrome/Edge);
// en iPhone/iPad se muestra la pista manual (Safari no ofrece prompt).
function pwaInstallControlHTML() {
  const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches
    || window.navigator?.standalone === true;
  const state = resolvePwaInstallState({
    hasPrompt: pwaInstallAvailable,
    isStandalone: Boolean(isStandalone),
    isIOS: isIOSDevice(window.navigator?.userAgent ?? ""),
  });
  if (state.canInstall) return installButtonHTML(state);
  if (!state.showIosHint) return "";
  return `<button class="button button-quiet pwa-install-button" type="button" data-action="pwa-ios-hint" aria-expanded="${pwaIosHintVisible}">Instalar app</button>${pwaIosHintVisible ? iosInstallHintHTML(state) : ""}`;
}

async function initPwa() {
  if (!shouldRegisterServiceWorker({
    secureContext: window.isSecureContext,
    serviceWorkerInNavigator: "serviceWorker" in navigator,
    hostname: location.hostname,
  })) return;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    pwaInstallAvailable = true;
    render();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    pwaInstallAvailable = false;
    render();
  });
  await registerServiceWorker(navigator);
}

async function promptPwaInstall() {
  if (!deferredInstallPrompt) return;
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  pwaInstallAvailable = false;
  render();
  try {
    await promptEvent.prompt();
  } catch {
    // El prompt ya no vale; el navegador lo volverá a ofrecer si toca.
  }
}

// Reparación N2 (AV 141): una sesión que cargó antes de un despliegue
// sigue corriendo el código viejo (la SPA no vuelve a pedir los
// módulos). Se comprueba la versión desplegada al arrancar, cada 5
// minutos y al volver a la pestaña; si hay una más nueva, se muestra
// el aviso de versión y el usuario recarga cuando quiera. Nunca lanza:
// comprobarVersionNueva devuelve «sin novedad» si la red falla.
async function initVersionCheck() {
  const revisar = async () => {
    if (state.versionNueva) return;
    const { hayNueva } = await comprobarVersionNueva({ urlEntrada: import.meta.url });
    if (hayNueva) {
      state.versionNueva = true;
      render();
    }
  };
  await revisar();
  window.setInterval(() => { void revisar(); }, VERSION_CHECK_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void revisar();
  });
}

render();
void cargarSesionExe();
app.addEventListener("pointerup", rememberTutorPanelSize, { passive: true });
app.addEventListener("mouseup", rememberTutorPanelSize, { passive: true });
void initializeAuthClient().catch(() => {});
void initPwa();
void initVersionCheck();
initializeTutorConfig();
if (state.section === "study") initializeStudyDatabase();
function syncMobileKeyboardOffset() {
  if (!window.visualViewport) return;
  const keyboardHeight = Math.max(0, window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop);
  document.documentElement.style.setProperty("--keyboard-offset", `${Math.round(keyboardHeight)}px`);
}
if (window.visualViewport) {
  syncMobileKeyboardOffset();
  window.visualViewport.addEventListener("resize", syncMobileKeyboardOffset, { passive: true });
  window.visualViewport.addEventListener("scroll", syncMobileKeyboardOffset, { passive: true });
  window.addEventListener("resize", syncMobileKeyboardOffset, { passive: true });
}
// Bloque 43: cierre de los desplegables de la barra (Clases y Herramientas).
// El clic fuera se escucha en captura para que corra antes que la delegación
// de la app; los clics dentro de un menú (resumen o elemento) no cierran.
document.addEventListener("click", (event) => {
  const openMenu = document.querySelector(`${NAV_MENU_SELECTOR}[open]`);
  if (!openMenu || event.target.closest?.(NAV_MENU_SELECTOR)) return;
  closeNavMenus();
}, true);
// Aula: auto-cierre del video real de instrucciones. El evento `ended` no
// burbujea, así que se escucha en captura en `document` y se filtra por el
// marcador del <video> nativo de instrucciones. El iframe /preview de Drive
// (apertura/cierre) no emite `ended` y no pasa por aquí. El re-render de la
// app destruye el <video> al cambiar de lección, así que un `ended` solo
// puede llegar con la lección de instrucciones abierta.
document.addEventListener("ended", (event) => {
  const video = event.target;
  if (!(video instanceof HTMLVideoElement)) return;
  if (!video.matches("[data-classroom-ins-video]")) return;
  if (state.section !== "course" || state.classroomInsFinished) return;
  if (!String(state.classroomLessonId).endsWith("-instrucciones")) return;
  finishClassroomInstructions();
}, true);
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!document.querySelector(`${NAV_MENU_SELECTOR}[open]`)) return;
  closeNavMenus(true);
});
window.addEventListener("resize", () => {
  document.querySelectorAll(`${NAV_MENU_SELECTOR}[open]`).forEach(anchorNavMenu);
}, { passive: true });
window.addEventListener("scroll", (event) => {
  // El desplegable es fixed y la barra no es sticky: si la página se
  // desplaza, la barra se va con ella y el desplegable quedaría flotando.
  // No se cierra al desplazar dentro del propio desplegable.
  if (event.target.closest?.(NAV_MENU_SELECTOR)) return;
  closeNavMenus();
}, { passive: true, capture: true });
document.addEventListener("contaia:tools-updated", () => {
  if (state.section === "tools") render();
  // Si los perfiles o la selección cambian estando en hibrido (carga
  // inicial, creación o cambio de perfil), la isla se repinta con los
  // datos nuevos en vez de quedarse con el "Sin perfil fiscal" del
  // primer montaje.
  else if (state.section === "hibrido") refreshHibridoIsland();
});
// Reacciones de Nora (Bloque 19): el analizador CFDI avisa de sus cambios
// de estado y el toque a la mascota pide el saludo.
document.addEventListener("contaia:cfdi-updated", handleCfdiStatusChange);
document.addEventListener("contaia:nora-greet", () => {
  if (state.anam.status === "live") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  // Saludo en la landing: la mascota del hero no se re-renderiza con el
  // estado de la app, así que su clip se reproduce directamente una vez.
  const heroMascot = app.querySelector(".public-hero-art [data-nora-mascot]");
  if (heroMascot) playMascotVideoOnce(heroMascot);
  if (state.tutor.pending || state.tutor.avatarState !== "idle") return;
  triggerNoraReaction("greet");
});
// Bloque 36: la sesión puede parpadear a nulo un instante (renovación de
// token) y este handler desmontaba toda la app para montar la portada:
// vídeo aurora fijo + contenido con reveal oculto ≈ 1 s de pantalla oscura.
// Con la cáscara ya montada, una pérdida no explícita espera 1,5 s; si la
// sesión vuelve, no pasa nada; si sigue sin usuario, se aplica la pérdida.
let pendingAuthLossTimer = null;
// Reparación K — Comprobación de pérdida con reintento: verificarSesionViva
// es tri-estado (ver src/auth/verificar-sesion.js). Con "desconocida"
// (getSession colgado por un refresco atascado, o cliente aún sin
// inicializar) NO se declara la pérdida: se vuelve a comprobar en 5 s.
// Declararla ahí era la pérdida falsa de la recarga: el reset cancelaba
// la cadena de reintentos y vaciaba la isla, y con el refresco colgado
// no llegaba ningún evento de auth detrás que la rescatara. El
// temporizador se cancela con los mismos puntos que el de pérdida
// (cualquier evento contaia:auth-updated lo limpia al entrar el
// manejador; el cierre explícito también). Cada comprobación es una
// carrera de 5 s contra getSession (auth-js deduplica el refresco en
// vuelo, no hay tormenta de red).
const PAUSA_RECOMPROBACION_PERDIDA_MS = 5000;
// Reparación L — Tope de recomprobaciones con "desconocida": sin
// tope, un getSession que lanza siempre (o un refresco atascado)
// dejaría la app esperando para siempre sin declarar la pérdida ni
// recuperarse. 12 recomprobaciones × 5 s = 60 s, la ventana de
// caché de un refresco fallido de auth-js; pasado ese tope se
// declara como antes y la cola larga de perfiles cubre la
// recuperación en segundo plano. Cualquier evento de auth resetea
// el contador (nuevo episodio).
const MAX_RECOMPROBACIONES_PERDIDA = 12;
let recomprobacionesPerdidaDesconocida = 0;
function comprobarPerdidaSesion() {
  pendingAuthLossTimer = null;
  void (async () => {
    const resultado = await verificarSesionViva();
    if (resultado.estado === "viva" && resultado.usuario) {
      updateAuthUser(resultado.usuario);
      recomprobacionesPerdidaDesconocida = 0;
      return;
    }
    if (resultado.estado === "desconocida") {
      recomprobacionesPerdidaDesconocida += 1;
      if (recomprobacionesPerdidaDesconocida < MAX_RECOMPROBACIONES_PERDIDA) {
        pendingAuthLossTimer = window.setTimeout(comprobarPerdidaSesion, PAUSA_RECOMPROBACION_PERDIDA_MS);
        return;
      }
      // Tope alcanzado (12 × 5 s = 60 s sin poder comprobar): se
      // declara como "muerta" y el contador se resetea para el
      // próximo episodio.
      recomprobacionesPerdidaDesconocida = 0;
    }
    if (!currentUser()) {
      // Bloque 37: sin usuario previo (ámbito "anonymous") no hay
      // sesión que perder: el trabajo anónimo se conserva y no se
      // dispara el cierre. Solo una sesión real perdida cierra.
      if (activeStorageScope !== "anonymous") {
        document.dispatchEvent(new CustomEvent("contaia:auth-updated", { detail: { user: null, explicitSignOut: true } }));
      }
    }
  })();
}
// PR #16: huella de lo que las puertas públicas renderizan del estado de
// auth (listo, cliente, mensaje/error, ocupado, panel abierto,
// recuperación). El repintado de una sola vez del Bloque 42 tragaba los
// cambios posteriores que la puerta sí debe mostrar: el cliente simulado
// de los tests, el mensaje de éxito/error tras enviar un formulario, la
// apertura del panel y el modo recuperación. Repintar solo cuando la
// huella cambia conserva la intención del Bloque 42 (no borrar lo
// tecleado con notificaciones que no afectan a la puerta).
let lastPublicGateSnapshot = "";
function publicGateSnapshot() {
  return [
    authState.ready,
    Boolean(window.__contaiaAuth?.client),
    authState.message,
    authState.error,
    authState.busy,
    authState.open,
    authState.recoveryMode,
    authState.recoveryComplete,
    authState.initError,
  ].join("|");
}
document.addEventListener("contaia:auth-updated", (event) => {
  // Reparación L — Cualquier evento de auth abre un episodio nuevo:
  // el contador de recomprobaciones "desconocida" se resetea.
  recomprobacionesPerdidaDesconocida = 0;
  if (pendingAuthLossTimer) {
    window.clearTimeout(pendingAuthLossTimer);
    pendingAuthLossTimer = null;
  }
  // Bloque 37: al arrancar, `setAuthClient(client, null)` notifica
  // antes de que `getSession()` resuelva y la cáscara aún no está
  // montada: ese evento sin usuario no es una pérdida de sesión, es
  // una sesión aún no resuelta. Si se limpiara ahí, la restauración
  // de la sesión se borraría en cada recarga. Se ignora y se espera
  // el evento real; la gracia del Bloque 36 sigue intacta abajo.
  // Bloque 42: pero ese mismo `return` tragaba la única notificación
  // que debía repintar las puertas públicas: el primer `render()` del
  // arranque dibuja /registro y /recuperar-contrasena deshabilitados
  // («Conectando…») y nada las volvía a pintar cuando el cliente ya
  // estaba listo.
  // PR #16: repintar solo en la transición a listo dejaba la puerta
  // congelada ante los cambios posteriores que sí debe mostrar (un
  // cliente distinto, el mensaje tras enviar el formulario, la apertura
  // del panel en la portada o el modo recuperación). Se repinta cuando
  // cambia la huella de lo que la puerta renderiza, no con cada
  // notificación, para no borrar lo tecleado ni la demo de la portada.
  if (!event.detail?.user && !event.detail?.explicitSignOut && !app.querySelector(".app-shell")) {
    if (authState.ready && ["/registro", "/recuperar-contrasena", "/confirmar-correo"].includes(location.pathname)) {
      const snapshot = publicGateSnapshot();
      if (!authState.publicGateRenderedReady || snapshot !== lastPublicGateSnapshot) {
        authState.publicGateRenderedReady = true;
        lastPublicGateSnapshot = snapshot;
        render();
      }
    } else if (location.pathname === "/") {
      // La portada también monta el panel de inicio de sesión
      // (renderAuthPanel): se repinta solo si cambia lo que depende
      // del estado de auth, no con cada notificación.
      const snapshot = publicGateSnapshot();
      if (snapshot !== lastPublicGateSnapshot) {
        lastPublicGateSnapshot = snapshot;
        render();
      }
    }
    return;
  }
  if (!event.detail?.user && !event.detail?.explicitSignOut && app.querySelector(".app-shell")) {
    // Reparación I — Antes de declarar la pérdida, verificar la sesión
    // en vivo (ver src/auth/verificar-sesion.js y comprobarPerdidaSesion):
    // un evento sin usuario TARDÍO puede llegar con la sesión viva;
    // declarar la pérdida ahí cancelaba la cadena de reintentos y la
    // guarda de secuencia descartaba la carga en vuelo, sin más eventos
    // detrás (la app quedaba en "Sin perfil fiscal" hasta navegar). Si
    // la sesión vive, se reinyecta como evento con usuario y el
    // manejador recarga los perfiles; si no se puede comprobar
    // ("desconocida"), se vuelve a comprobar en vez de declarar.
    pendingAuthLossTimer = window.setTimeout(comprobarPerdidaSesion, 1500);
    return;
  }
  const userId = event.detail?.user?.id;
  const nextStorageScope = userId && /^[0-9a-f-]{20,}$/i.test(userId) ? userId : "anonymous";
  const sameStorageScope = nextStorageScope === activeStorageScope;
  if (userId && activeStorageScope === "anonymous") pendingAnonymousProgress = loadProgress(scopedStorage);
  accountProgressReady = false;
  sourceCapabilityBroker.advanceSessionEpoch("auth-updated");
  pendingJournalHandoff = null;
  pendingJournalBankHandoff = null;
  pendingDiotHandoff = null;
  if (!userId || nextStorageScope !== activeStorageScope) {
    resetCfdiWorkspace({ clearStored: true });
    resetReconciliationWorkspace();
    resetJournalWorkspace();
    resetDiotWorkspace();
    resetWorkpapersWorkspace();
    resetMonitorWorkspace();
    resetPagosTablaWorkspace();
    resetTablasHibridoWorkspace();
    // Bloque 37: al cerrar sesión o cambiar de usuario se borran todas
    // las claves solo-sesión (análisis, extracto, borradores, revisión
    // DIOT, libro, decisiones, señales y borrador del Asistente). Los
    // reseteos de cada isla solo limpian la memoria; esto limpia el
    // almacén para que nada se restaure en la sesión de otro usuario.
    clearCfdiAnalysisSession(getSessionStorage());
    // Bloque 47: el caché de validaciones ante el SAT también se borra
    // al cerrar sesión o cambiar de usuario.
    clearSatValidations(getSessionStorage());
    clearReconciliationSession(getSessionStorage());
    clearStoredDecisions(getSessionStorage());
    clearJournalSession(getSessionStorage());
    clearDiotSession(getSessionStorage());
    clearLedgerSession(getSessionStorage());
    clearPagosTablaSession(getSessionStorage());
    clearTablasHibridoSession(getSessionStorage());
    // Reparación C — El registro de migración y el pendiente de
    // Pagos son claves de sessionStorage del mismo ámbito que el
    // borrador: se borran con él para que nada se restaure en la
    // sesión de otro usuario (el pendiente, resuelto por nombre,
    // podría subir el borrador de un usuario a la sesión homónima
    // de otro).
    clearPagosRemotoSession(getSessionStorage());
    clearWorkpaperBook();
    clearAllMonitorSignals();
    // Fase 5d: aquí NO se borra la foto del Monitor en el servidor: a
    // este manejador se llega después de que signOut() ya revocó la
    // sesión (o de que se perdió sola), así que la RLS ya no dejaría
    // borrar la fila. El borrado vive en el clic "auth-signout", antes
    // de signOut(). En una pérdida de sesión sin clic (expiración) la
    // foto sobrevive en el servidor, pero solo la puede leer el mismo
    // usuario (RLS) y se restaura en su próximo inicio de sesión.
    clearAssistantDraft(getSessionStorage());
    clearClassroomFootprints(getSessionStorage());
  }
  activeStorageScope = nextStorageScope;
  writeSessionScope(getSessionStorage(), activeStorageScope);
  const appliedDestinationSection = state.publicDestinationApplied === "cfdi" ? "cfdi"
    : state.publicDestinationApplied === "asistente" ? "advisor"
      : state.publicDestinationApplied === "curso" ? "course" : "";
  const preserveAppliedDestination = sameStorageScope && appliedDestinationSection && state.section === appliedDestinationSection;
  if (!getAuthDestination() && !preserveAppliedDestination) restoreViewState(activeStorageScope);
  if (!userId) resetToolsWorkspace();
  else if (state.section === "tools") void loadToolsWorkspace();
  // Reparación D (Paso 8, recarga): al resolverse la sesión, los
  // perfiles se recargan también en el Creador cuando no cargaron.
  // El primer render() del arranque corre antes de
  // initializeAuthClient, así que la carga de syncHibridoIsland
  // falla sin cliente ("La sesión segura todavía no está
  // disponible") y nada la reintentaba: este manejador solo
  // recargaba perfiles en "tools" y el repintado posterior solo
  // releía unos perfiles que seguían vacíos. Sin este reintento el
  // Creador se queda en "Sin perfil fiscal" tras recargar aunque el
  // usuario ya esté identificado. Solo cuando no cargaron: una
  // renovación de token no debe volver a pedirlos ni parpadear el
  // estado vacío.
  else if (state.section === "hibrido" && !toolsWorkspace.loaded) void loadToolsWorkspace();
  const restored = loadProgress(scopedStorage);
  state.completedModules = new Set(restored.completedModules);
  state.completed = new Set(restored.completedExercises);
  state.activeModuleId = restored.activeModuleId || courseModules.find(({ id }) => !state.completedModules.has(id))?.id || courseModules.at(-1)?.id || state.activeModuleId;
  state.coursePhaseIndex = restored.coursePhaseIndex;
  state.highestUnlockedPhase = restored.highestUnlockedPhase;
  state.practiceStepIndex = restored.practiceStepIndex;
  // Bloque B (38): las huellas pertenecen al ámbito nuevo; las
  // elecciones de la micro-acción y del error son solo de esta vista.
  state.classroomFootprints = loadClassroomFootprints(getSessionStorage(), { scope: activeStorageScope }) || {};
  state.classroomConceptChoice = null;
  state.classroomErrorChoice = null;
  try { state.onboardingLevel = scopedStorage.getItem("contaia.onboarding.v1") || ""; state.onboardingDraft = state.onboardingLevel; } catch { /* El almacenamiento puede estar bloqueado. */ }
  if (userId) void synchronizeAccountProgress();
  if (event.detail?.user && authState.status === "success") {
    authState.status = "success-visible";
    window.setTimeout(() => {
      authState.status = "idle";
      render();
    }, 700);
    return;
  }
  if (authState.status === "success-visible") return;
  render();
  // Reparación C — Al resolverse la sesión (o al cerrarla), la isla
  // híbrida se repinta con la identidad del usuario: render() llama
  // a syncHibridoIsland, pero el gestor ya existe y no vuelve a
  // montar, así que sin este repintado el nivel Usuario del
  // breadcrumb se quedaba pendiente hasta el próximo repintado por
  // otro motivo.
  if (state.section === "hibrido") refreshHibridoIsland();
});
// Bloque 56: red de seguridad de navegación. La app solo usa
// replaceState (persistViewInUrl), que no dispara estos eventos, y toda
// la navegación interna pasa por render(); pero un cambio real de hash
// (atrás/adelante del navegador, restauración desde bfcache o edición
// manual de la URL) debe volver a montar la cáscara, la burbuja y el
// panel. Solo se actúa con sesión iniciada: en las páginas públicas los
// hashes (#nora, #herramientas, #aprende…) son anclas de desplazamiento
// de la landing, no vistas.
function syncViewFromUrl() {
  if (!currentUser() || location.pathname !== "/") return;
  const hash = decodeURIComponent(location.hash.replace(/^#/, "")).trim().toLowerCase();
  const section = SECTION_BY_VIEW_HASH.get(hash);
  if (!section || section === state.section) return;
  state.section = section;
  if (section !== "lab") state.current = "home";
  render();
}
window.addEventListener("hashchange", syncViewFromUrl);
window.addEventListener("popstate", syncViewFromUrl);
window.addEventListener("pagehide", () => { void stopAnamSession({ silent: true }); }, { once: true });

