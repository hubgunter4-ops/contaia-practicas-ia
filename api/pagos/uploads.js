import { handlePagosUploads } from "../../src/pagos/server.js";

export default async function pagosUploadsHandler(request, response) {
  return handlePagosUploads(request, response);
}
