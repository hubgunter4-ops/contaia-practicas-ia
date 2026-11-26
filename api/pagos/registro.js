import { handlePagosRegistro } from "../../src/pagos/server.js";

export default async function pagosRegistroHandler(request, response) {
  return handlePagosRegistro(request, response);
}
