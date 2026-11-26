import { handlePagosEmpresas } from "../../src/pagos/server.js";

export default async function pagosEmpresasHandler(request, response) {
  return handlePagosEmpresas(request, response);
}
