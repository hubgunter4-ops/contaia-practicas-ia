import { handleLicenseCheckout } from "../../../src/license/server.js";
import { withApiLogging } from "../../../src/observability/request-log.js";

export default async function licenseCheckoutHandler(request, response) {
  return withApiLogging(request, response, (req, res) => handleLicenseCheckout(req, res));
}
