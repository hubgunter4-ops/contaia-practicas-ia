// Recuperación local (sin red) sobre fichas de conocimiento
// BM25-lite: puntaje por coincidencia de términos, sin dependencias.

import { normalizeText } from "./schema.js";

function tokenize(text) {
  return normalizeText(text).split(/\s+/).filter((t) => t.length >= 2);
}

export function buildIndex(fichas) {
  const docs = fichas.map((f) => {
    const haystack = [f.title, ...(f.keywords ?? []), ...(f.synonyms ?? []), f.answer, f.ejemplo ?? "", f.senal ?? ""].join(" ");
    const tokens = tokenize(haystack);
    const freq = new Map();
    for (const t of tokens) freq.set(t, (freq.get(t) ?? 0) + 1);
    return { ficha: f, tokens, freq, len: tokens.length };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.freq.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avgLen = docs.length ? docs.reduce((s, d) => s + d.len, 0) / docs.length : 0;
  return { docs, df, N: docs.length, avgLen };
}

export function searchKB(index, query, { topK = 5, minScore = 0 } = {}) {
  const qTokens = [...new Set(tokenize(query))];
  if (!qTokens.length) return [];
  const k1 = 1.2, b = 0.75;
  const results = [];
  for (const doc of index.docs) {
    let score = 0;
    for (const t of qTokens) {
      const tf = doc.freq.get(t) ?? 0;
      if (!tf) continue;
      const idf = Math.log(1 + (index.N - (index.df.get(t) ?? 0) + 0.5) / ((index.df.get(t) ?? 0) + 0.5));
      const denom = tf + k1 * (1 - b + b * (doc.len / (index.avgLen || 1)));
      score += idf * ((tf * (k1 + 1)) / denom);
      // Bonus por coincidencia exacta en título/keywords
      const titleNorm = normalizeText(doc.ficha.title);
      if (t === titleNorm) score += 5;
      if ((doc.ficha.keywords ?? []).some((k) => normalizeText(k) === t)) score += 3;
    }
    if (score > minScore) results.push({ ficha: doc.ficha, score });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, topK);
}

export function retrieveForMode(fichas, query, mode, { topK = 5 } = {}) {
  const allowed = mode === "cliente-real"
    ? fichas.filter((f) => f.reviewStatus === "approved" && Array.isArray(f.mode) && f.mode.includes("cliente-real"))
    : fichas;
  const index = buildIndex(allowed);
  return searchKB(index, query, { topK });
}
