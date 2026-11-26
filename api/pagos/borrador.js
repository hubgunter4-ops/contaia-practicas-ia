import { handlePagosBorrador } from "../../src/pagos/server.js";

export default async function pagosBorradorHandler(request, response) {
  return handlePagosBorrador(request, response);
}
