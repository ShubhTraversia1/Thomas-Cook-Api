import { vendorListValidations } from "./common.validations";
import { check } from "./validations.utils";

export const postBookingSSRBookValidations = [
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('bookingId').notEmpty().withMessage('bookingId is required'),
    check('itineraryId').notEmpty().withMessage('itineraryId is required'),
    // `selections` is a deeply dynamic paxId -> itineraryKey -> journeySegment map
    // (see PostBookingSSRBookRequest) — only its overall shape is validated here,
    // not every possible nested key.
    check('selections').custom((value) => value && typeof value === 'object' && Object.keys(value).length > 0)
        .withMessage('selections must be a non-empty object keyed by paxId'),
    ...vendorListValidations,
];
