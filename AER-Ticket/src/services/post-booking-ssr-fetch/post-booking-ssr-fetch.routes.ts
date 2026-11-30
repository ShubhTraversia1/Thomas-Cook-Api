import { Router } from 'express';
import PostBookingSSRFetchController from './post-booking-ssr-fetch.controller';
import { postBookingSSRFetchValidations } from '../../utils/validations/post-booking-ssr-fetch.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

// Path matches API-Gateway's fixed per-domain URL convention
// (${getBaseUrl(vendorCode)}/api/postbooking/getSSR`, same for every vendor
// microservice) — see post-booking-ssr.service.ts in API-Gateway.
router.post('/getSSR', postBookingSSRFetchValidations, validateRequest, PostBookingSSRFetchController.handleGetPostBookingSSR);

export default router;
