import { check } from "./validations.utils";

// Shared validation chain for the `vendorList` block sent by the API Gateway on
// every request — spread these into a service's own *.validations.ts, e.g.:
//   export const searchValidations = [ ..., ...vendorListValidations ];
export const vendorListValidations = [
    check('vendorList').isArray({ min: 1 }).withMessage('vendorList must be an array with at least one element'),
    check('vendorList.*.vendorCode').notEmpty().withMessage('vendorCode is required for each vendor'),
    // AerTicket authenticates via a refresh token (see src/aerticket/auth.ts), not
    // GDS-style userId/password — those are left optional here for gateway payload
    // shape consistency but aren't required for this vendor.
    check('vendorList.*.credential.refreshToken').notEmpty().withMessage('refreshToken is required for each credential'),
    check('vendorList.*.corporatedealCode').isArray().withMessage('corporatedealCode must be an array for each vendor'),
    check('vendorList.*.corporatedealCode.*.airlineCode').notEmpty().withMessage('airlineCode is required for each deal'),
    check('vendorList.*.corporatedealCode.*.dealCode').notEmpty().withMessage('dealCode is required for each deal'),
    check('vendorList.*.corporatedealCode.*.dealCodeType').isIn(['TMC', 'Corporate', 'Agent']).withMessage('dealCodeType must be TMC, Corporate, or Agent'),
    check('vendorList.*.fareTypes').isArray().withMessage('fareTypes must be an array for each vendor'),
    check('vendorList.*.includeAirlines').isArray().withMessage('includeAirlines must be an array for each vendor'),
    check('vendorList.*.excludeAirlines').isArray().withMessage('excludeAirlines must be an array for each vendor')
];

// Shared validation for the reissue fields mixed into search/pricing/create-booking/
// purchase requests (see ReissueFields in interfaces/common.interface.ts) — when
// isReissue is true, oldBookingId/oldItineraryId become required.
export const reissueFieldsValidations = [
    check('isReissue').optional().isBoolean().withMessage('isReissue must be a boolean'),
    check('oldBookingId').if((_value: any, { req }: any) => req.body?.isReissue === true)
        .notEmpty().withMessage('oldBookingId is required when isReissue is true'),
    check('oldItineraryId').if((_value: any, { req }: any) => req.body?.isReissue === true)
        .notEmpty().withMessage('oldItineraryId is required when isReissue is true'),
];
