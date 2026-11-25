import test from "node:test";
import assert from "node:assert/strict";
import {
  applyFiscalProfile,
  journalState,
  renderJournalWorkspace,
  resetJournalWorkspace,
  syncFiscalProfile,
} from "../src/journal/workspace.js";
import { pickJournalState } from "../src/journal/session-persistence.js";
import { applySavedSessionState } from "../src/app/session-scope.js";

// Puntos 3 y 4 · Reglas por perfil fiscal en la nube y Pólizas atada al
// perfil y al periodo: cambiar de perfil cambia borradores, reglas y
// auditoría; arriba siempre se ve en qué cliente/RFC y periodo se trabaja.

const PROFILE_A = { id: "profile-a", rfc: "AAA010101AAA", name: "Empresa Alfa SA de CV" };
const PROFILE_B = { id: "profile-b", rfc: "BBB010101BBB", name: "Empresa Beta SA de CV" };

function seedWork(profileId) {
  journalState.drafts = [{ draftId: `draft-${profileId}`, status: "review", lines: [], sourceRefs: [], sources: [] }];
  journalState.ruleGenerator.confirmedRules = [{
    patternKey: "venta-contado", debitAccountId: "101-BANCO", creditAccountId: "401-VENTAS", reuseCount: 1,
  }];
  journalState.period = "2026-10";
}

test("punto 4 · aplicar un perfil fiscal ata el RFC, el nombre y el periodo", () => {
  resetJournalWorkspace();
  const changed = applyFiscalProfile(PROFILE_A);
  assert.equal(changed, true);
  assert.equal(journalState.profileId, "profile-a");
  assert.equal(journalState.profileRfc, "AAA010101AAA");
  assert.equal(journalState.profileName, "Empresa Alfa SA de CV");
  assert.equal(journalState.businessRfc, "AAA010101AAA");
  assert.equal(journalState.companyLocalId, "company-profile-a");
  assert.deepEqual(journalState.drafts, []);
});

test("puntos 3 y 4 · cambiar de perfil guarda el trabajo y restaura el del otro perfil", () => {
  resetJournalWorkspace();
  applyFiscalProfile(PROFILE_A);
  seedWork("a");
  applyFiscalProfile(PROFILE_B);
  assert.equal(journalState.profileId, "profile-b");
  assert.deepEqual(journalState.drafts, []);
  assert.deepEqual(journalState.ruleGenerator.confirmedRules, []);
  assert.equal(journalState.businessRfc, "BBB010101BBB");
  applyFiscalProfile(PROFILE_A);
  assert.equal(journalState.profileId, "profile-a");
  assert.equal(journalState.drafts.length, 1);
  assert.equal(journalState.drafts[0].draftId, "draft-a");
  assert.equal(journalState.ruleGenerator.confirmedRules.length, 1);
  assert.equal(journalState.ruleGenerator.confirmedRules[0].patternKey, "venta-contado");
  assert.equal(journalState.period, "2026-10");
});

test("punto 4 · aplicar el mismo perfil no borra el trabajo actual", () => {
  resetJournalWorkspace();
  applyFiscalProfile(PROFILE_A);
  seedWork("a");
  const changed = applyFiscalProfile(PROFILE_A);
  assert.equal(changed, false);
  assert.equal(journalState.drafts.length, 1);
  assert.equal(journalState.ruleGenerator.confirmedRules.length, 1);
});

test("punto 4 · sin perfil no se toca el trabajo manual actual", () => {
  resetJournalWorkspace();
  applyFiscalProfile(PROFILE_A);
  seedWork("a");
  assert.equal(syncFiscalProfile(null), false);
  assert.equal(journalState.profileId, "profile-a");
  assert.equal(journalState.drafts.length, 1);
  assert.equal(syncFiscalProfile({}), false);
});

test("punto 3 · el estado guardado incluye el perfil y sus espacios de trabajo", () => {
  resetJournalWorkspace();
  applyFiscalProfile(PROFILE_A);
  seedWork("a");
  applyFiscalProfile(PROFILE_B);
  const picked = pickJournalState(journalState);
  assert.equal(picked.profileId, "profile-b");
  assert.equal(picked.profileName, "Empresa Beta SA de CV");
  assert.equal(picked.profileRfc, "BBB010101BBB");
  assert.equal(picked.profileWorkspaces["profile-a"].drafts.length, 1);
  assert.equal(picked.profileWorkspaces["profile-a"].confirmedRules.length, 1);
  assert.equal(picked.profileWorkspaces["profile-a"].businessRfc, "AAA010101AAA");
  // Vuelta completa: recarga simulada y regreso al perfil A.
  resetJournalWorkspace();
  applySavedSessionState(journalState, picked);
  assert.equal(journalState.profileId, "profile-b");
  applyFiscalProfile(PROFILE_A);
  assert.equal(journalState.drafts.length, 1);
  assert.equal(journalState.ruleGenerator.confirmedRules[0].patternKey, "venta-contado");
});

test("punto 4 · la barra de contexto muestra cliente, RFC y periodo", () => {
  resetJournalWorkspace();
  applyFiscalProfile(PROFILE_A);
  journalState.period = "2026-10";
  const html = renderJournalWorkspace();
  assert.match(html, /Cliente/);
  assert.match(html, /Empresa Alfa SA de CV/);
  assert.match(html, /RFC AAA010101AAA/);
  assert.match(html, /Periodo 2026-10/);
  assert.match(html, /Cambiar perfil/);
  resetJournalWorkspace();
  const manualHtml = renderJournalWorkspace();
  assert.match(manualHtml, /Sin perfil fiscal seleccionado/);
  assert.match(manualHtml, /Elegir perfil fiscal/);
});
