import { vendorListValidations } from "./common.validations";
import { check } from "./validations.utils";

// Gateway-facing orchestrating endpoint — see air-booking.validations.ts for why
// this stays loose on the exact journey/itinerary shape.
export const airCancelValidations = [
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('journey').isArray({ min: 1 }).withMessage('journey must be an array with at least one element'),
    check('journey.*.itinerary').isArray({ min: 1 }).withMessage('journey.*.itinerary must be a non-empty array'),
    check('journey.*.itinerary.*.recordLocator').notEmpty().withMessage('recordLocator (AerTicket bookingId) is required'),
    ...vendorListValidations,
];
