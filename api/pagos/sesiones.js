import { handlePagosSesiones } from "../../src/pagos/server.js";

export default async function pagosSesionesHandler(request, response) {
  return handlePagosSesiones(request, response);
}
