import { vendorListValidations, reissueFieldsValidations } from "./common.validations";
import { check } from "./validations.utils";

// Gateway-facing orchestrating endpoint — validated loosely (unlike search/pricing/
// create-booking's own validations) since the exact traveller/itinerary field shape
// is API-Gateway's ITraveller/IBookJourney contract, not one this service defines.
// air-booking.service.ts fails fast with a clear CustomError if anything it actually
// needs (sessionKey, itinerary key, etc.) is missing.
export const airBookingValidations = [
    check('typeOfTrip').isIn(['ONEWAY', 'ROUNDTRIP', 'MULTICITY']).withMessage('typeOfTrip must be ONEWAY, ROUNDTRIP or MULTICITY'),
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('travelType').isIn(['DOM', 'INT']).withMessage('travelType must be DOM or INT'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('journey').isArray({ min: 1 }).withMessage('journey must be an array with at least one element'),
    check('journey.*.travellerDetails').isArray({ min: 1 }).withMessage('journey.*.travellerDetails must be a non-empty array'),
    ...vendorListValidations,
    ...reissueFieldsValidations,
];
