import { Router } from 'express';
import PostBookingAmendmentController from './post-booking-amendment.controller';
import { postBookingAmendmentValidations } from '../../utils/validations/post-booking-amendment.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

// Path matches API-Gateway's EXISTING, already-called generic post-booking-amendment
// URL (${getBaseUrl(vendorCode)}/api/postbooking/airBooking` — see
// post-booking.service.ts in API-Gateway). No gateway changes needed: AerTicket has
// no amendment type besides post-booking SSR, so this route answers that call by
// scoping entirely to booking selected ancillaries — see
// post-booking-amendment.service.ts and "Gateway-facing orchestration" in CLAUDE.md.
router.post('/airBooking', postBookingAmendmentValidations, validateRequest, PostBookingAmendmentController.handleAirBooking);

export default router;
