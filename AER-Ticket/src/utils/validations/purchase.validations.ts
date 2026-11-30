import { reissueFieldsValidations, vendorListValidations } from "./common.validations";
import { check } from "./validations.utils";

export const purchaseValidations = [
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('sessionId').notEmpty().withMessage('sessionId is required'),
    check('bookingId').notEmpty().withMessage('bookingId is required'),
    check('amount').notEmpty().withMessage('amount is required'),
    check('paymentMode').isIn(['Wallet', 'razorpay']).withMessage('paymentMode must be Wallet or razorpay'),
    check('bookBreak').optional().isBoolean().withMessage('bookBreak must be a boolean'),
    check('bookProceed').optional().isBoolean().withMessage('bookProceed must be a boolean'),
    ...vendorListValidations,
    ...reissueFieldsValidations,
];
