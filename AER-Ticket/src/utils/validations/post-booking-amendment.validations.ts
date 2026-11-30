import { vendorListValidations } from "./common.validations";
import { check } from "./validations.utils";

// Gateway-facing endpoint answering API-Gateway's existing generic
// /api/postbooking/airBooking — see air-booking.validations.ts for why this stays
// loose on the exact traveller/selection shape.
export const postBookingAmendmentValidations = [
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('journey').isArray({ min: 1 }).withMessage('journey must be an array with at least one element'),
    check('journey.*.recordLocator').notEmpty().withMessage('recordLocator (AerTicket bookingId) is required'),
    ...vendorListValidations,
];
