import { Router } from 'express';
import AirBookingController from './air-booking.controller';
import { airBookingValidations } from '../../utils/validations/air-booking.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

// Path matches API-Gateway's fixed per-domain URL convention
// (${getBaseUrl(vendorCode)}/api/booking/airBooking`, same for every vendor
// microservice) — see airBooking.service.ts in API-Gateway. Distinct from this
// service's own granular /api/booking/create-booking, /purchase, etc.
router.post('/airBooking', airBookingValidations, validateRequest, AirBookingController.handleAirBooking);

export default router;
