// Adaptador Nora sin conexión con recuperación local y modo cliente real
// Uso: createNoraLocal({ kb, mode: "educativo" | "cliente-real" })

import { buildIndex, searchKB, retrieveForMode } from "./retrieval.js";
import { buildAnswer, shouldAbstain } from "./schema.js";

export function createNoraLocal({ kb, mode = "educativo" } = {}) {
  if (!Array.isArray(kb) || kb.length === 0) throw new Error("Se requiere KB no vacía");
  const index = buildIndex(kb);

  function answer(message, { context } = {}) {
    const text = String(message ?? "").trim();
    if (!text) return { text: "Escríbeme tu pregunta, por ejemplo: resico 30000, iva 10000 o qué es el CFDI.", intent: "vacio", mode: "local" };

    // Priorizar por módulo activo si viene en contexto (Aprende)
    const moduleId = context?.moduleId || context?.module?.id || null;
    let candidates;
    if (mode === "cliente-real") {
      candidates = retrieveForMode(kb, text, "cliente-real", { topK: 5 });
    } else {
      candidates = searchKB(index, text, { topK: 5 });
      // Boost por módulo: si la ficha está relacionada al módulo, sube
      if (moduleId) {
        candidates = candidates.map((c) => ({
          ...c,
          score: c.score + (c.ficha.related?.includes(moduleId) ? 2 : 0),
        })).sort((a, b) => b.score - a.score);
      }
    }

    const best = candidates[0];
    const check = shouldAbstain({ ficha: best?.ficha, mode, hasRequiredContext: true });
    if (check.abstain) {
      if (mode === "cliente-real") {
        return {
          text: "No tengo una ficha aprobada para responder eso en modo cliente real. Necesito revisión de un contador en ejercicio y la fuente vigente antes de ayudarte con un caso real. Mientras tanto, puedo orientarte en modo educativo con datos ficticios.",
          intent: "abstencion", mode: "local", abstain: true, reason: check.reason,
        };
      }
      return {
        text: "No encontré una respuesta para eso en mi base local. En modo local solo respondo los temas que tengo redactados. Prueba con uno de estos temas: RESICO, IVA, CFDI, ISR de sueldos, conciliación, balanza, pólizas.",
        intent: "desconocido", mode: "local",
      };
    }

    return {
      text: buildAnswer(best.ficha, { mode }),
      intent: "tema", topicId: best.ficha.id, mode: "local", score: best.score,
      fundamento: best.ficha.fundamento, reviewStatus: best.ficha.reviewStatus,
    };
  }

  return { answer };
}
