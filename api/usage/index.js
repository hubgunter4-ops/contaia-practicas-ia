import { handleUsage } from "../../src/usage/server.js";

export default async function usageHandler(request, response) {
  return handleUsage(request, response);
}
