import { vendorListValidations } from "./common.validations";
import { check } from "./validations.utils";

export const purchaseStatusValidations = [
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('sessionId').notEmpty().withMessage('sessionId is required'),
    check('bookingId').notEmpty().withMessage('bookingId is required'),
    ...vendorListValidations,
];
