import { handleCfdiValidar } from "../../src/cfdi/server.js";

export default async function cfdiValidarHandler(request, response) {
  return handleCfdiValidar(request, response);
}
