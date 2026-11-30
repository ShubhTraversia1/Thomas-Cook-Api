import { Router } from 'express';
import PricingController from './pricing.controller';
import { pricingValidations } from '../../utils/validations/pricing.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

// Path/casing matches API-Gateway's fixed per-domain URL convention
// (${getBaseUrl(vendorCode)}/api/pricing/airPricing`, same for every vendor
// microservice) — see airPricing.service.ts in API-Gateway.
router.post('/airPricing', pricingValidations, validateRequest, PricingController.handleGetUpdatedPricing);

export default router;
