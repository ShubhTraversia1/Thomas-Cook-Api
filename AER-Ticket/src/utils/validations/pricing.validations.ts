import { reissueFieldsValidations, vendorListValidations } from "./common.validations";
import { check } from "./validations.utils";

export const pricingValidations = [
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('sessionId').notEmpty().withMessage('sessionId is required'),
    check('segments').isArray({ min: 1 }).withMessage('segments must be an array with at least one element'),
    check('segments.*.segmentId').notEmpty().withMessage('segmentId is required for each segment'),
    check('segments.*.fareId').notEmpty().withMessage('fareId is required for each segment'),
    ...vendorListValidations,
    ...reissueFieldsValidations,
];
