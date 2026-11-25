import { handleHealth } from "../../src/health/server.js";
import { withApiLogging } from "../../src/observability/request-log.js";

export default async function healthHandler(request, response) {
  // En Vercel server.js no está en el camino: el log estructurado de
  // esta ruta se hace aquí (Bloque 52).
  return withApiLogging(request, response, (req, res) => handleHealth(req, res));
}
