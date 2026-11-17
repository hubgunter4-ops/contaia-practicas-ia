import { handleLicenseValidate } from "../../../src/license/server.js";
import { withApiLogging } from "../../../src/observability/request-log.js";

export default async function licenseValidateHandler(request, response) {
  return withApiLogging(request, response, (req, res) => handleLicenseValidate(req, res));
}
