import { Router } from 'express';
import SSRController from './ssr.controller';
import { ssrValidations } from '../../utils/validations/ssr.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

// Path matches API-Gateway's fixed per-domain URL convention
// (${getBaseUrl(vendorCode)}/api/ssr/getSSR`, same for every vendor microservice)
// — see ssr.service.ts in API-Gateway. Mounted at /api/ssr in main.ts (not
// /api/flight, unlike this service's other flight-domain routes).
router.post('/getSSR', ssrValidations, validateRequest, SSRController.handleGetSSRDetails);

export default router;
