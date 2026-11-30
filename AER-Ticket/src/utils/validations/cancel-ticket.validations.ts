import { vendorListValidations } from "./common.validations";
import { check } from "./validations.utils";

export const cancelTicketValidations = [
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('bookingId').notEmpty().withMessage('bookingId is required'),
    check('itineraryId').notEmpty().withMessage('itineraryId is required'),
    check('remarks').notEmpty().withMessage('remarks is required'),
    check('paxIds').isArray({ min: 1 }).withMessage('paxIds must be an array with at least one element'),
    ...vendorListValidations,
];
