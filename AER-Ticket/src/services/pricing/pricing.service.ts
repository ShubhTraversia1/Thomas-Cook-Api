import { randomUUID } from "crypto";

import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { buildReissueFields, mapFlightSegments } from "../../aerticket/aerticket-mappers";
import {
    AerTicketPricingItineraryFlight,
    AerTicketSegmentSelection,
    GetUpdatedPricingRequest,
    GetUpdatedPricingResponse,
} from "../../aerticket/aerticket-types";
import { Itinerary, Journey } from "../../interfaces/search.interface";
import { GstDetails, PricingRequest, PricingResponse } from "../../interfaces/pricing.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";
import CustomError from "../../utils/CustomError";

function mapGstDetails(gst: GetUpdatedPricingResponse["flight_air_pricing"]["gst_details"]): GstDetails | null {
    if (!gst) return null;
    return {
        name: gst.name,
        number: gst.number,
        email: gst.email,
        phoneCode: gst.phone_code,
        phoneNumber: gst.phone_number,
        address: gst.address,
        supportEmail: gst.support_email,
        supportPhone: gst.support_phone,
    };
}

function buildJourneys(flightAirPricing: GetUpdatedPricingResponse["flight_air_pricing"], sessionId: string): Journey[] {
    return flightAirPricing.itineraries.map((itineraryKey) => {
        const fare = flightAirPricing.fareDetails[itineraryKey];
        // Updated flight-segment info for this itinerary is stored under a dynamic
        // top-level key sharing the itinerary_key (see AerTicketPricingItineraryFlight
        // doc comment in aerticket-types.ts).
        const flight = flightAirPricing[itineraryKey] as AerTicketPricingItineraryFlight | undefined;

        const airSegments = flight
            ? mapFlightSegments(flight.flightSegments, flight.default_baggage, flight.segmentID)
            : [];
        const totalTax = (fare?.fareBreakdown || []).reduce((sum, breakdown) => sum + breakdown.tax, 0);

        const itinerary: Itinerary = {
            uid: randomUUID(),
            indexNumber: 0,
            baseFare: (fare?.offeredFare || 0) - totalTax,
            taxes: totalTax,
            totalPrice: fare?.offeredFare || 0,
            currency: fare?.currency || "",
            provider: DEFAULTS.SUPPLIER_CODE,
            promoCodeType: "",
            valCarrier: airSegments[0]?.airlineCode || "",
            fareFamily: "",
            airSegments,
            // AerTicket's fareBreakdown gives per-type baseFare/tax but not headcount —
            // the caller already knows pax counts from their original search request.
            priceBreakup: (fare?.fareBreakdown || []).map((breakdown) => ({
                passengerType: breakdown.passengerType,
                noOfPassenger: 0,
                baseFare: breakdown.baseFare,
                tax: breakdown.tax,
                taxBreakup: [],
                key: fare?.fare_id || "",
            })),
            freeSeat: false,
            freeMeal: false,
            carbonEmission: "",
            refundableFare: fare?.isRefundable ? "Refundable" : "Non-Refundable",
            fareType: fare?.fareType || "",
            promotionalCode: "",
            key: fare?.fare_id || flight?.segmentID || "",
            hostTokens: [],
            sessionKey: sessionId,
            inPolicy: false,
            isRecommended: false,
        };

        return {
            journeyKey: itineraryKey,
            origin: airSegments[0]?.departure.code || "",
            destination: airSegments[airSegments.length - 1]?.arrival.code || "",
            itinerary: [itinerary],
        };
    });
}

class PricingService {
    static async getUpdatedPricing(request: PricingRequest): Promise<PricingResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "");

            const segments: AerTicketSegmentSelection[] = request.segments.map((segment) => ({
                segment_id: segment.segmentId,
                fare_id: segment.fareId,
            }));
            const pricingRequest: GetUpdatedPricingRequest = {
                session_id: request.sessionId,
                segments,
                ...buildReissueFields(request),
            };
            vendorRequest = pricingRequest;
            saveLogInFile("get-updated-pricing-request.json", pricingRequest as any);

            logger.info("Hit AerTicket Get Updated Pricing");
            const response = await postAerTicket<GetUpdatedPricingResponse>(
                config, config.endpoints.getUpdatedPricing, pricingRequest, accessToken, headers
            );
            vendorResponse = response;
            saveLogInFile("get-updated-pricing-response.json", response as any);

            if (response.response_meta_data?.session_break) {
                throw new CustomError(response.response_meta_data.info || "AerTicket session expired during pricing", 510, response);
            }
            if (response.status !== "success") {
                throw new CustomError(response.response_meta_data?.info || "AerTicket pricing revalidation failed", 510, response);
            }

            const journeyList = buildJourneys(response.flight_air_pricing, response.flight_air_pricing.session_id);
            saveLogInFile("pricing-journey.json", journeyList as any);

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                sessionId: response.flight_air_pricing.session_id,
                isPriceChanged: !!response.flight_air_pricing.IsPriceChanged,
                journey: journeyList,
                airValidations: response.flight_air_pricing.air_validations || {},
                itineraryValidations: response.flight_air_pricing.itinerary_validations || {},
                gstDetails: mapGstDetails(response.flight_air_pricing.gst_details),
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Pricing Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "air_pricing",
                systemName: config.endpoints.getUpdatedPricing,
                systemEntity: request?.systemEntity || "",
                vendorCode: DEFAULTS.SUPPLIER_CODE,
                vendorRequest,
                requestDateTimeStamp: new Date(),
                vendorResponse,
                responseDateTimeStamp: new Date(),
                status: vendorResponse?.error ? "failure" : "success",
            });
        }
    }
}

export default PricingService;
