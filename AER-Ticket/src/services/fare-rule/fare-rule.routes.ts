import { Router } from 'express';
import FareRuleController from './fare-rule.controller';
import { fareRuleValidations } from '../../utils/validations/fare-rule.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

// Path matches API-Gateway's fixed per-domain URL convention
// (${getBaseUrl(vendorCode)}/api/fare/farerules`, same for every vendor
// microservice) — see fareRule.service.ts in API-Gateway. Mounted at /api/fare
// in main.ts (not /api/flight, unlike this service's other flight-domain routes).
router.post('/farerules', fareRuleValidations, validateRequest, FareRuleController.handleGetFareRule);

export default router;
