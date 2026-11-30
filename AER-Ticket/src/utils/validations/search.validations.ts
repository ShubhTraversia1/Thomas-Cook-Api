import { reissueFieldsValidations, vendorListValidations } from "./common.validations";
import { check, isValidDate } from "./validations.utils";

export const searchValidations = [
    check('typeOfTrip').isIn(['ONEWAY', 'ROUNDTRIP', 'MULTICITY']).withMessage('typeOfTrip must be ONEWAY, ROUNDTRIP or MULTICITY'),
    check('credentialType').isIn(['TEST', 'LIVE']).withMessage('credentialType must be TEST or LIVE'),
    check('travelType').isIn(['DOM', 'INT']).withMessage('travelType must be DOM or INT'),
    check('uniqueKey').notEmpty().withMessage('uniqueKey is required'),
    check('cabinClass').optional().isIn(['Economy', 'Business', 'PremiumEconomy', 'First']).withMessage('cabinClass must be Economy, Business, PremiumEconomy or First'),
    check('fareType').notEmpty().withMessage('fareType is required (see GET /flights/fare-types for allowed values)'),
    check('isDirectFlight').optional().isBoolean().withMessage('isDirectFlight must be a boolean'),
    check('maxStops').optional().isInt({ min: 0 }).withMessage('maxStops must be a non-negative integer'),
    check('combinational').optional().isBoolean().withMessage('combinational must be a boolean'),
    check('sectors').isArray({ min: 1 }).withMessage('sectors must be an array with at least one element'),
    check('sectors.*.origin').notEmpty().withMessage('origin is required for each sector'),
    check('sectors.*.destination').notEmpty().withMessage('destination is required for each sector'),
    check('sectors.*.departureDate').custom((value) => isValidDate(value)).withMessage('Valid departureDate is required for each sector in DD-MM-YYYY format'),
    check('sectors.*.cabinClass').optional().isIn(['Economy', 'Business', 'PremiumEconomy', 'First']).withMessage('sectors.*.cabinClass must be Economy, Business, PremiumEconomy or First'),
    check('paxDetail.adults').isInt({ min: 1 }).withMessage('At least one adult is required'),
    check('paxDetail.children').isInt({ min: 0 }).withMessage('children must be a non-negative integer'),
    check('paxDetail.infants').isInt({ min: 0 }).withMessage('infants must be a non-negative integer'),
    // AerTicket caps preffered_airline at 10 entries; includeAirlines is passed through as-is (see search.service.ts).
    check('vendorList.*.includeAirlines').custom((value) => !value || value.length <= 10).withMessage('AerTicket allows a maximum of 10 preferred airlines'),
    ...vendorListValidations,
    ...reissueFieldsValidations,
];
