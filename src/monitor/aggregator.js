// Monitor fiscal: agregador puro.
//
// Convierte las señales registradas por cada herramienta en una lista única
// de alertas con severidad y origen, y calcula los vencimientos del
// calendario fiscal general. No inventa alertas: cada alerta tiene una
// fuente registrada en esta sesión y cada vencimiento sale de una regla
// genérica (las mismas del feed en `data/feed.json`).
export const MONITOR_SEVERITIES = ["blocking", "high", "review", "info"];

export const MONITOR_SEVERITY_LABELS = {
  blocking: "Bloqueante",
  high: "Alta",
  review: "Revisar",
  info: "Informativa",
};

export const MONITOR_SOURCES = {
  cfdi: { label: "CFDI", section: "cfdi", toolLabel: "Analizador CFDI" },
  journal: { label: "Pólizas", section: "journal", toolLabel: "Pólizas" },
  reconciliation: { label: "Conciliación", section: "reconciliation", toolLabel: "Conciliación" },
  diot: { label: "DIOT", section: "diot", toolLabel: "DIOT" },
  workpapers: { label: "Papeles", section: "workpapers", toolLabel: "Papeles de trabajo" },
};

export const MONITOR_SOURCE_IDS = Object.keys(MONITOR_SOURCES);

const CFDI_ALERT_LABELS = {
  tax_rate_unsupported: "Tasa de IVA no soportada en el análisis",
  amount_missing: "Importe original faltante",
  duplicate_uuid: "UUID de factura repetido",
  payment_without_invoice: "Pago sin factura relacionada",
  payment_balance_difference: "Diferencia de saldo en pago",
  payment_exceeds_invoice: "Pago mayor al total de factura",
  estimated_tax_unmatched: "IVA estimado sin factura vinculada",
  payment_tax_missing: "Impuestos de complemento no disponibles",
};

function asSeverity(severity) {
  return MONITOR_SEVERITIES.includes(severity) ? severity : "review";
}

function pushGrouped(map, key, alert) {
  const existing = map.get(key);
  if (existing) {
    existing.count += alert.count;
    return;
  }
  map.set(key, { ...alert });
}

function collectCfdiAlerts(recordedAt, data, map) {
  if (!data || !Array.isArray(data.alerts)) return;
  for (const alert of data.alerts) {
    if (!alert || typeof alert.code !== "string") continue;
    pushGrouped(map, `cfdi:${alert.code}`, {
      id: `cfdi:${alert.code}`,
      source: "cfdi",
      severity: asSeverity(alert.severity),
      code: alert.code,
      title: CFDI_ALERT_LABELS[alert.code] ?? alert.code,
      detail: `Detectado en el análisis CFDI. Revisa el análisis y corrige el XML o la factura.`,
      count: Number.isFinite(alert.count) && alert.count > 0 ? alert.count : 1,
      recordedAt,
    });
  }
}

function collectJournalAlerts(recordedAt, data, map) {
  if (!data || !Array.isArray(data.findings)) return;
  for (const finding of data.findings) {
    if (!finding || typeof finding.code !== "string") continue;
    pushGrouped(map, `journal:${finding.code}:${finding.severity}`, {
      id: `journal:${finding.code}:${finding.severity}`,
      source: "journal",
      severity: asSeverity(finding.severity),
      code: finding.code,
      title: finding.message ?? finding.code,
      detail: finding.recommendedAction ?? "Revisa la auditoría de Pólizas para el detalle y la acción recomendada.",
      count: 1,
      recordedAt,
    });
  }
}

function collectReconciliationAlerts(recordedAt, data, map) {
  if (!data) return;
  if (Number.isFinite(data.generalPending) && data.generalPending > 0) {
    pushGrouped(map, "reconciliation:general:pending", {
      id: "reconciliation:general:pending",
      source: "reconciliation",
      severity: "review",
      code: "pending_decision",
      title: "Movimientos sin decidir en Conciliación",
      detail: "Hay candidatas de conciliación esperando tu decisión de confirmar o rechazar.",
      count: data.generalPending,
      recordedAt,
    });
  }
  if (Number.isFinite(data.withdrawalsPending) && data.withdrawalsPending > 0) {
    pushGrouped(map, "reconciliation:withdrawals:pending", {
      id: "reconciliation:withdrawals:pending",
      source: "reconciliation",
      severity: "review",
      code: "withdrawal_pending_decision",
      title: "Retiros sin decidir en el tablero Retiros ↔ Complementos de pago",
      detail: "Hay retiros del estado de cuenta esperando que confirmes o rechaces su complemento de pago.",
      count: data.withdrawalsPending,
      recordedAt,
    });
  }
}

function collectDiotAlerts(recordedAt, data, map) {
  if (!data || !Array.isArray(data.issues)) return;
  for (const issue of data.issues) {
    if (!issue || typeof issue.code !== "string") continue;
    const blocking = issue.kind === "error";
    pushGrouped(map, `diot:${issue.code}:${blocking ? "error" : "warning"}`, {
      id: `diot:${issue.code}:${blocking ? "error" : "warning"}`,
      source: "diot",
      severity: blocking ? "blocking" : "review",
      code: issue.code,
      title: issue.message ?? issue.code,
      detail: blocking
        ? "Esta fila impide descargar la DIOT hasta corregirla."
        : "Advertencia de la preparación DIOT; revisa la fila antes de descargar.",
      count: 1,
      recordedAt,
    });
  }
}

function collectWorkpapersAlerts(recordedAt, data, map) {
  if (!data || !Array.isArray(data.warnings)) return;
  for (const warning of data.warnings) {
    if (!warning || typeof warning.message !== "string") continue;
    const key = warning.id ? `workpapers:${warning.id}` : `workpapers:${warning.message}`;
    pushGrouped(map, key, {
      id: key,
      source: "workpapers",
      severity: asSeverity(warning.severity),
      code: warning.id ?? "workpaper_warning",
      title: warning.message,
      detail: "El papel de trabajo marcó esta advertencia; revisa la hoja antes de confirmarla.",
      count: 1,
      recordedAt,
    });
  }
}

const COLLECTORS = {
  cfdi: collectCfdiAlerts,
  journal: collectJournalAlerts,
  reconciliation: collectReconciliationAlerts,
  diot: collectDiotAlerts,
  workpapers: collectWorkpapersAlerts,
};

/**
 * Agrega las señales registradas en una lista de alertas. Cada alerta
 * describe una señal real de una fuente real de esta sesión; si una fuente
 * no tiene datos, no aporta alertas.
 */
export function collectMonitorAlerts(signals = {}) {
  const map = new Map();
  for (const source of MONITOR_SOURCE_IDS) {
    const entry = signals[source];
    if (!entry || !entry.data) continue;
    COLLECTORS[source](entry.recordedAt ?? null, entry.data, map);
  }
  const severityRank = { blocking: 0, high: 1, review: 2, info: 3 };
  return [...map.values()].sort((a, b) => {
    const rank = severityRank[a.severity] - severityRank[b.severity];
    if (rank !== 0) return rank;
    if (a.source !== b.source) return a.source.localeCompare(b.source);
    return a.title.localeCompare(b.title);
  });
}

/** Resumen de alertas: total, contadores por severidad y por origen. */
export function summarizeMonitor(alerts = []) {
  const bySeverity = { blocking: 0, high: 0, review: 0, info: 0 };
  const bySource = {};
  for (const source of MONITOR_SOURCE_IDS) bySource[source] = 0;
  for (const alert of alerts) {
    if (MONITOR_SEVERITIES.includes(alert.severity)) bySeverity[alert.severity] += alert.count;
    if (alert.source in bySource) bySource[alert.source] += alert.count;
  }
  return { total: alerts.reduce((sum, alert) => sum + alert.count, 0), bySeverity, bySource };
}

/** Resumen por fuente: qué tiene datos, qué está vacío y qué alertas aporta. */
export function summarizeMonitorSources(signals = {}, alerts = []) {
  const bySource = {};
  for (const alert of alerts) bySource[alert.source] = (bySource[alert.source] ?? 0) + alert.count;
  return MONITOR_SOURCE_IDS.map((source) => ({
    source,
    label: MONITOR_SOURCES[source].label,
    toolLabel: MONITOR_SOURCES[source].toolLabel,
    section: MONITOR_SOURCES[source].section,
    hasData: Boolean(signals[source]?.data),
    recordedAt: signals[source]?.recordedAt ?? null,
    alertCount: bySource[source] ?? 0,
  }));
}

// Vencimientos del calendario fiscal general (mismas reglas que `data/feed.json`).
// Fechas genéricas, no comunicados del SAT: el día 17 de cada mes, el 31 de
// marzo (anual morales), el 30 de abril (anual físicas), el 20 de diciembre
// (aguinaldo) y el 31 de mayo / 30 de junio (PTU).
export const MONITOR_DUE_RULES = [
  {
    id: "declaracion-mensual",
    label: "Declaración mensual de pagos provisionales y retenciones",
    detail: "Se presenta a más tardar el día 17 del mes siguiente.",
    targetSection: "cfdi",
    next(reference) {
      return monthlyDay(reference, 17);
    },
  },
  {
    id: "diot-mensual",
    label: "DIOT mensual de operaciones con terceros",
    detail: "Se presenta a más tardar el día 17 del mes siguiente.",
    targetSection: "diot",
    next(reference) {
      return monthlyDay(reference, 17);
    },
  },
  {
    id: "declaracion-anual-morales",
    label: "Declaración anual · personas morales",
    detail: "Se presenta en marzo del año siguiente.",
    targetSection: "cfdi",
    next(reference) {
      return yearlyDay(reference, 2, 31);
    },
  },
  {
    id: "declaracion-anual-fisicas",
    label: "Declaración anual · personas físicas",
    detail: "Se presenta en abril del año siguiente.",
    targetSection: "cfdi",
    next(reference) {
      return yearlyDay(reference, 3, 30);
    },
  },
  {
    id: "aguinaldo",
    label: "Aguinaldo",
    detail: "Se paga antes del 20 de diciembre.",
    targetSection: null,
    next(reference) {
      return yearlyDay(reference, 11, 20);
    },
  },
  {
    id: "ptu-morales",
    label: "PTU · personas morales",
    detail: "Se paga a más tardar el 31 de mayo.",
    targetSection: null,
    next(reference) {
      return yearlyDay(reference, 4, 31);
    },
  },
  {
    id: "ptu-fisicas",
    label: "PTU · personas físicas",
    detail: "Se paga a más tardar el 30 de junio.",
    targetSection: null,
    next(reference) {
      return yearlyDay(reference, 5, 30);
    },
  },
];

function startOfDayUtc(date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function monthlyDay(reference, day) {
  const year = reference.getUTCFullYear();
  const month = reference.getUTCMonth();
  const nextMonth = month + 1;
  return new Date(Date.UTC(year + Math.floor(nextMonth / 12), nextMonth % 12, day));
}

function yearlyDay(reference, month, day) {
  const candidate = new Date(Date.UTC(reference.getUTCFullYear(), month, day));
  if (startOfDayUtc(candidate) >= startOfDayUtc(reference)) return candidate;
  return new Date(Date.UTC(reference.getUTCFullYear() + 1, month, day));
}

/**
 * Próximos vencimientos del calendario fiscal general, ordenados por fecha.
 * `referenceDate` es la fecha desde la que se calcula (por defecto, hoy).
 */
export function upcomingDueDates(referenceDate = new Date()) {
  const reference = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  return MONITOR_DUE_RULES.map((rule) => {
    const date = rule.next(reference);
    const daysUntil = Math.round((startOfDayUtc(date) - startOfDayUtc(reference)) / 86400000);
    return {
      id: rule.id,
      label: rule.label,
      detail: rule.detail,
      targetSection: rule.targetSection,
      date: date.toISOString().slice(0, 10),
      daysUntil,
    };
  }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id.localeCompare(b.id)));
}

export const __test = {
  CFDI_ALERT_LABELS,
  asSeverity,
  startOfDayUtc,
  monthlyDay,
  yearlyDay,
};
