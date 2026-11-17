import { handleLicenseRedeem } from "../../../src/license/server.js";
import { withApiLogging } from "../../../src/observability/request-log.js";

export default async function licenseRedeemHandler(request, response) {
  return withApiLogging(request, response, (req, res) => handleLicenseRedeem(req, res));
}
