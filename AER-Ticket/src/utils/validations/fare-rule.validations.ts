import { vendorListValidations } from "./common.validations";
import { check } from "./validations.utils";

export const fareRuleValidations = [
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('fareId').notEmpty().withMessage('fareId is required'),
    check('segmentId').notEmpty().withMessage('segmentId is required'),
    check('sessionId').notEmpty().withMessage('sessionId is required'),
    ...vendorListValidations,
];
