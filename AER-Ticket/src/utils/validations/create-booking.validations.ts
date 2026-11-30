import { reissueFieldsValidations, vendorListValidations } from "./common.validations";
import { check, isValidDate } from "./validations.utils";

export const createBookingValidations = [
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('sessionId').notEmpty().withMessage('sessionId is required'),
    check('segments').isArray({ min: 1 }).withMessage('segments must be an array with at least one element'),
    check('segments.*.segmentId').notEmpty().withMessage('segmentId is required for each segment'),
    check('segments.*.fareId').notEmpty().withMessage('fareId is required for each segment'),
    check('itineraries').isArray({ min: 1 }).withMessage('itineraries must be an array with at least one element'),
    check('passengers').isArray({ min: 1 }).withMessage('passengers must be an array with at least one element'),
    check('passengers.*.type').isIn(['adults', 'child', 'infant']).withMessage('passenger type must be adults, child or infant'),
    check('passengers.*.title').notEmpty().withMessage('title is required for each passenger'),
    check('passengers.*.firstName').notEmpty().withMessage('firstName is required for each passenger'),
    check('passengers.*.lastName').notEmpty().withMessage('lastName is required for each passenger'),
    check('passengers.*.gender').isIn(['Male', 'Female']).withMessage('gender must be Male or Female'),
    // AerTicket determines exactly which of these are mandatory per-booking via
    // air_validations/itinerary_validations from Get Updated Pricing — only format
    // (not presence) is validated here for the optional passport/document fields.
    check('passengers.*.dob').optional().custom((value) => isValidDate(value, 'YYYY-MM-DD')).withMessage('dob must be in YYYY-MM-DD format'),
    check('passengers.*.passportExpiry').optional().custom((value) => isValidDate(value, 'YYYY-MM-DD')).withMessage('passportExpiry must be in YYYY-MM-DD format'),
    check('contact.phoneCode').notEmpty().withMessage('contact.phoneCode is required'),
    check('contact.phone').notEmpty().withMessage('contact.phone is required'),
    check('contact.email').isEmail().withMessage('contact.email must be a valid email'),
    ...vendorListValidations,
    ...reissueFieldsValidations,
];
