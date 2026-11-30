import { vendorListValidations } from "./common.validations";
import { check } from "./validations.utils";

export const reissuePaxInfoValidations = [
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('oldBookingId').notEmpty().withMessage('oldBookingId is required'),
    check('oldItineraryId').notEmpty().withMessage('oldItineraryId is required'),
    ...vendorListValidations,
];
