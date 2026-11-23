// ContaIA · Cierre del mes (punto 5 de la propuesta).
//
// Vista por periodo con lo pendiente: CFDI analizados sin póliza, PPD
// sin complemento, notas de crédito sin aplicar y pólizas sin aprobar o
// sin contabilizar. Cada ítem lleva su salto a la herramienta de origen.
// Puro: no toca el estado ni la red.

import { buildCfdiLifecycle } from "./cfdi-lifecycle.js";
import { normalizeUuid } from "./cfdi-policy.js";

const LIVE_DRAFT_STATUSES = ["review", "ready", "approved", "posted"];

function isLiveDraft(draft) {
  return draft && LIVE_DRAFT_STATUSES.includes(draft.status);
}

function inPeriod(date, period) {
  return !period || String(date || "").slice(0, 7) === period;
}

export function buildMonthClose({ sources = [], drafts = [], period = "", creditNoteApplications = {} } = {}) {
  const lifecycle = buildCfdiLifecycle(sources);
  const liveDrafts = drafts.filter(isLiveDraft);
  const draftedSourceIds = new Set(liveDrafts.flatMap((draft) => draft.sourceRefs || []));

  const invoicesWithoutPolicy = [];
  const ppdWithoutPayment = [];
  const creditNotesUnapplied = [];
  for (const source of sources) {
    if (source.kind !== "invoice" || !source.cfdi) continue;
    if (!inPeriod(source.date, period)) continue;
    const item = source.cfdi;
    if (item.tipo === "I") {
      if (!draftedSourceIds.has(source.sourceId)) {
        invoicesWithoutPolicy.push({
          id: source.sourceId,
          kind: "invoice_without_policy",
          title: source.label,
          amount: source.amount || null,
          date: source.date || "",
          uuid: String(item.uuid || ""),
          action: { type: "section", section: "cfdi", label: "Abrir en Analizador CFDI" },
        });
      }
      if (item.metodoPago === "PPD") {
        const payments = lifecycle.paymentsByInvoice.get(normalizeUuid(item.uuid)) || [];
        if (!payments.length) {
          ppdWithoutPayment.push({
            id: source.sourceId,
            kind: "ppd_without_payment",
            title: source.label,
            amount: source.amount || null,
            date: source.date || "",
            uuid: String(item.uuid || ""),
            action: { type: "section", section: "cfdi", label: "Abrir en Analizador CFDI" },
          });
        }
      }
    }
    if (item.tipo === "E" && !creditNoteApplications[source.sourceId]) {
      creditNotesUnapplied.push({
        id: source.sourceId,
        kind: "credit_note_unapplied",
        title: source.label,
        amount: source.amount || null,
        date: source.date || "",
        uuid: String(item.uuid || ""),
        action: { type: "tab", tab: "adjustments", label: "Ir a Notas de crédito" },
      });
    }
  }

  const draftsNotPosted = liveDrafts
    .filter((draft) => draft.status === "approved" && inPeriod(draft.period, period))
    .map((draft) => ({
      id: draft.draftId,
      kind: "draft_not_posted",
      title: draft.sources?.map((source) => source.label).join(" + ") || "Póliza aprobada",
      detail: `Aprobada, sin asiento en Libro diario · periodo ${draft.period || "pendiente"}`,
      amount: null,
      date: "",
      uuid: "",
      action: { type: "draft", draftId: draft.draftId, label: "Abrir póliza" },
    }));

  const draftsNotApproved = liveDrafts
    .filter((draft) => ["review", "ready"].includes(draft.status) && inPeriod(draft.period, period))
    .map((draft) => ({
      id: draft.draftId,
      kind: "draft_not_approved",
      title: draft.sources?.map((source) => source.label).join(" + ") || "Borrador sin aprobar",
      detail: `Borrador sin aprobar · periodo ${draft.period || "pendiente"}`,
      amount: null,
      date: "",
      uuid: "",
      action: { type: "draft", draftId: draft.draftId, label: "Abrir borrador" },
    }));

  const groups = [
    { id: "invoices_without_policy", title: "Facturas sin póliza", items: invoicesWithoutPolicy },
    { id: "ppd_without_payment", title: "Facturas a crédito sin complemento de pago", items: ppdWithoutPayment },
    { id: "credit_notes_unapplied", title: "Notas de crédito sin aplicar", items: creditNotesUnapplied },
    { id: "drafts_not_posted", title: "Pólizas sin contabilizar", items: draftsNotPosted },
    { id: "drafts_not_approved", title: "Borradores sin aprobar", items: draftsNotApproved },
  ];
  const pendingCount = groups.reduce((total, group) => total + group.items.length, 0);
  return { period, pendingCount, groups };
}
