import { handlePagosLibroDiario } from "../../src/pagos/server.js";

export default async function pagosLibroDiarioHandler(request, response) {
  return handlePagosLibroDiario(request, response);
}
