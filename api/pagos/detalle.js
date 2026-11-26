import { handlePagosDetalle } from "../../src/pagos/server.js";

export default async function pagosDetalleHandler(request, response) {
  return handlePagosDetalle(request, response);
}
