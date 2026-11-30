import { Router } from 'express';
import AirCancelController from './air-cancel.controller';
import { airCancelValidations } from '../../utils/validations/air-cancel.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

// Path matches API-Gateway's fixed per-domain URL convention
// (${getBaseUrl(vendorCode)}/api/cancel/cancelPNR`, same for every vendor
// microservice) — see cancel.service.ts in API-Gateway. Distinct from this
// service's own granular /api/cancel/cancellation-charges, /cancel-ticket.
router.post('/cancelPNR', airCancelValidations, validateRequest, AirCancelController.handleCancelPNR);

export default router;
