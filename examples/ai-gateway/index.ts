// Ejemplo: Vercel AI Gateway con el AI SDK.
// Lee AI_GATEWAY_API_KEY del entorno (ver .env.local) y le pide al modelo
// que invente una fiesta nueva y describa sus tradiciones.
//
// Uso:
//   node examples/ai-gateway/index.ts
// El modelo por defecto es moonshotai/kimi-k2, el modelo gratuito de
// AI Gateway que usa también la conversación de Nora (Bloque 20).
// moonshotai/kimi-k3 está restringido en el plan gratuito y devuelve 403;
// para usarlo, recarga créditos de pago:
//   AI_GATEWAY_MODEL=moonshotai/kimi-k3 node examples/ai-gateway/index.ts
import { generateText } from "ai";

process.loadEnvFile(".env.local");

const apiKey = process.env.AI_GATEWAY_API_KEY;
if (!apiKey) {
  console.error("Falta AI_GATEWAY_API_KEY en el entorno o en .env.local.");
  process.exit(1);
}

const model = process.env.AI_GATEWAY_MODEL ?? "moonshotai/kimi-k2";

const { text } = await generateText({
  model,
  prompt:
    "Invent a new holiday and describe its traditions in a few sentences.",
});

console.log(`Modelo: ${model}`);
console.log(text);
