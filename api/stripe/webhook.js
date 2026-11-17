import { handleStripeWebhook } from "../../../src/license/server.js";
import { withApiLogging } from "../../../src/observability/request-log.js";

export default async function stripeWebhookHandler(request, response) {
  // withApiLogging no lee el cuerpo: la verificación de la firma de
  // Stripe se hace con el cuerpo crudo dentro del manejador.
  return withApiLogging(request, response, (req, res) => handleStripeWebhook(req, res));
}
