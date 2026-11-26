// Única función serverless de /api/pagos/* (corrección del límite
// del plan Hobby de Vercel, máx. 12 funciones por despliegue: el
// proyecto tenía 15). El archivo catch-all [...ruta].js casa con
// cualquier /api/pagos/<segmento> y delega en el despachador de
// src/pagos/server.js, que enruta por el pathname exacto a los 7
// handlers existentes. No hay lógica aquí: ni límite, ni método, ni
// cuerpo — todo eso sigue en cada handler, igual que en los 7
// archivos finos que sustituye. El maxDuration de esta función es 20
// en vercel.json, lo que necesita la ingesta (las demás usaban 5).
import { handlePagos } from "../../src/pagos/server.js";

export default async function pagosHandler(request, response) {
  return handlePagos(request, response);
}
