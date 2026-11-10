# Bloque 22 — Pólizas: plantillas manuales aprobables, borradores sustituidos y entrada directa

- **Fecha:** 2026-11-10
- **Rama:** `muse/actualizaciones` (sobre `deed01d`, Bloque 21)
- **Alcance:** P1-3 + P1-7 + P1-4 solo para Pólizas (AUDIT_TOOLS.md §5). DIOT queda para su propio bloque.

## P1-3 — La plantilla manual elegida explícitamente ya se puede aprobar con CFDI

- `generateJournalDraft` (`src/journal/rules.js`) acepta `manualTemplate`. Cuando es `true` y hay
  fuentes CFDI, ya no se añade el error de bloqueo "utiliza el modo Ciclo CFDI…"; en su lugar queda
  una advertencia visible: la plantilla manual no aplica el ciclo PUE/PPD/REP y hay que revisar
  importe y papel de la empresa antes de aprobar. Sin el flag, el error sigue apareciendo igual
  que antes (guarda para cualquier otro llamador).
- La ruta manual del workspace (`generateDraft` en `src/journal/workspace.js`) pasa
  `manualTemplate: true`: el modo "Plantillas manuales de revisión" es, por definición, una
  elección explícita del usuario. El modo Ciclo CFDI no llama a esta función, así que no cambia.
- El borrador guarda `manualTemplate: true`. La validación en centavos no cambió: si no cuadra,
  sigue bloqueado (test de cobro con importes distintos).
- Test actualizado: `tests/journal.test.js` (el que consagraba el error) ahora afirma que la
  plantilla manual con CFDI se aprueba si cuadra, y un test nuevo afirma que sin el flag el
  error sigue.
- Decisión: no se ocultó ni deshabilitó el modo manual cuando hay CFDI; se respeta la elección
  explícita y se advierte. El motor de borradores, la validación y la auditoría no se tocaron.

## P1-7 — Los borradores sin aprobar ya no se borran al cambiar las fuentes

- Nuevo helper `supersedeUnapprovedDrafts()` (`src/journal/workspace.js`): en vez de
  `drafts.filter(d => d.status === "approved")`, los borradores en revisión quedan marcados
  como `superseded` ("Sustituida") y siguen visibles en la lista. Los aprobados y los
  rechazados se conservan tal cual (son decisiones terminales; un rechazo no se reescribe
  como sustituido).
- Se aplica en los tres sitios que borraban: `acceptCfdiHandoff`, `acceptBankHandoff` y
  `syncSources` (que además avisa cuántos quedaron sustituidos y que los aprobados se
  conservaron). Esto también asigna por fin el estado `superseded`, que el render ya
  contemplaba pero nunca se asignaba (P2-7).
- El detalle de un borrador sustituido no ofrece aprobar ni rechazar, deshabilita la edición
  de cuentas y el reconocimiento de advertencias, y muestra la nota: "Borrador sustituido al
  cambiar las fuentes. Genera una nueva propuesta a partir de las fuentes actuales."
  (`src/journal/journal.css` añade `.journal-superseded-note`).
- Regenerar el ciclo para el mismo evento sigue funcionando: `mergeLifecycleDrafts` reemplaza
  el borrador sustituido por una nueva revisión del mismo `eventKey`.
- Intencionadamente sin tocar: cambiar el RFC sigue vaciando borradores y decisiones
  (`bindJournalWorkspace`, cambio de empresa). No es un cambio de fuentes, es un cambio de
  empresa; los borradores pertenecen a otra empresa local.

## P1-4 (solo Pólizas) — Entrar directo ya ve el análisis CFDI vivo

- `src/main.js` (`syncJournalIsland`) pasa `getAnalysis: () => cfdiState.analysis` en las
  capacidades, igual que ya hacía Conciliación. `src/journal/island.js` lo usa en cada
  render: `renderJournalWorkspace({ analysis: getAnalysis() })`.
- `renderJournalWorkspace` prefiere el análisis vivo cuando existe y usa el handoff como
  respaldo cuando no hay análisis vivo (`analysis || journalState.handoffAnalysis`). El
  handoff de un solo uso sigue funcionando y sigue mostrando su aviso; el handoff bancario
  no se tocó.
- Al cambiar el análisis vivo, `syncSources` actualiza las fuentes y marca los borradores
  sin aprobar como sustituidos (P1-7), en vez de dejar la vista con fuentes viejas.
- La vista vacía ya tenía el botón "Abrir Analizador CFDI" y se mantiene: solo aparece
  cuando de verdad no hay análisis en la sesión.
- Se eliminó el parámetro muerto `getSources` de `bindJournalWorkspace` (la auditoría lo
  señaló: se recibía y nunca se usaba ni se pasaba).
- DIOT no se tocó: su P1-4 (lease de 30 s, entrada directa vacía) viene en su propio bloque.

## Texto honesto

- Ficha de Pólizas (`src/tools/catalog.js`): "Ya puedes: generar borradores del ciclo CFDI o
  con plantillas manuales y auditar el ciclo CFDI en esta sesión. Falta: contabilizar,
  exportar pólizas y guardar." La etiqueta sigue en "Revisión local".

## Qué sigue faltando en Pólizas (según la auditoría)

- Persistencia fuera de la sesión: al salir de la sección se pierde todo; es lo que separa
  "Revisión local" de "Listo".
- Exportación de pólizas/borradores: solo existe la exportación XLSX de la auditoría.
- P2-7 (menores, sin tocar): `lifecycleConfigured` nunca se pone en `true`; el importe
  "primary" del modo manual depende del orden de selección; los borradores manuales no
  guardan snapshot de evidencia y la auditoría los marca `CFDI-POL-001` blocking; la
  exportación XLSX de auditoría importa `/vendor/reconciliation-xlsx.js`, que solo existe
  en `dist/vendor/`.

## Verificación

- `npm test`: **553/553** (544 previas + 9 nuevas: plantilla manual aprobable con CFDI,
  guarda sin flag, manual descuadrado sigue bloqueado, sustituidos al cambiar fuentes,
  sustituidos por handoff, detalle sustituido sin aprobar/rechazar, entrada directa con
  análisis vivo, vista vacía con botón a CFDI, sincronización al cambiar el análisis vivo,
  handoff como respaldo sin análisis vivo).
- `npm run build:vercel`: OK.
- Servidor local: `/`, `/src/journal/island.js`, `/src/journal/workspace.js`,
  `/descripcion/polizas` → 200. Ningún servidor quedó corriendo.

## No verificado

- Sin pasada visual en navegador real: generar una plantilla manual con CFDI y aprobarla,
  ver un borrador sustituido en la lista, y entrar directo a Pólizas con un análisis vivo
  conviene revisarlos en vivo tras el despliegue.
