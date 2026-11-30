import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { buildReissueFields, mapSeatToVendor, mapSSROptionToVendor } from "../../aerticket/aerticket-mappers";
import {
    AerTicketJourneySegmentSSRSelection,
    AerTicketPaxDetail,
    AerTicketSegmentSelection,
    CreateBookingRequest as VendorCreateBookingRequest,
    CreateBookingResponse as VendorCreateBookingResponse,
} from "../../aerticket/aerticket-types";
import { CreateBookingRequest, CreateBookingResponse, Passenger } from "../../interfaces/booking.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";
import CustomError from "../../utils/CustomError";

// AerTicket requires YYYY-MM-DDT00:00:00.000Z; this service accepts plain YYYY-MM-DD.
function toVendorDate(date: string | undefined): string | undefined {
    if (!date) return date;
    return `${date}T00:00:00.000Z`;
}

function mapPassengerToVendor(passenger: Passenger): AerTicketPaxDetail {
    const paxDetail: AerTicketPaxDetail = {
        type: passenger.type,
        title: passenger.title,
        firstName: passenger.firstName,
        lastName: passenger.lastName,
        gender: passenger.gender,
        ffn: passenger.ffn,
        dob: toVendorDate(passenger.dob),
        passport: passenger.passport,
        passport_issue_date: toVendorDate(passenger.passportIssueDate),
        passport_expiry: toVendorDate(passenger.passportExpiry),
        passport_issue_country_code: passenger.passportIssueCountryCode,
        pan: passenger.pan,
        profile_id: passenger.profileId,
        document_id: passenger.documentId,
        doc_issue_date: toVendorDate(passenger.docIssueDate),
        doc_exp_date: toVendorDate(passenger.docExpDate),
        nationality: passenger.nationality,
        aii: passenger.aii,
    };

    for (const [itineraryKey, journeySegments] of Object.entries(passenger.selectedSSR || {})) {
        const vendorSegments: { [journeySegment: string]: AerTicketJourneySegmentSSRSelection } = {};
        for (const [journeySegment, selection] of Object.entries(journeySegments)) {
            vendorSegments[journeySegment] = {
                seats_ssr: selection.seat ? mapSeatToVendor(selection.seat) : undefined,
                baggage_ssr: selection.baggage ? mapSSROptionToVendor(selection.baggage) : undefined,
                meals_ssr: selection.meal ? mapSSROptionToVendor(selection.meal) : undefined,
                special_services: selection.specialServices?.map(mapSSROptionToVendor),
            };
        }
        paxDetail[itineraryKey] = vendorSegments;
    }

    return paxDetail;
}

class CreateBookingService {
    static async createBooking(request: CreateBookingRequest, timeoutMs?: number): Promise<CreateBookingResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "", timeoutMs);

            const segments: AerTicketSegmentSelection[] = request.segments.map((segment) => ({
                segment_id: segment.segmentId,
                fare_id: segment.fareId,
            }));
            const createBookingRequest: VendorCreateBookingRequest = {
                session_id: request.sessionId,
                segments,
                itineraries: request.itineraries,
                pax_details: request.passengers.map(mapPassengerToVendor),
                contact: request.contact,
                gstDetails: request.gstDetails || {},
                ...buildReissueFields(request),
            };
            vendorRequest = createBookingRequest;
            saveLogInFile("create-booking-request.json", createBookingRequest as any);

            logger.info("Hit AerTicket Create Booking");
            const response = await postAerTicket<VendorCreateBookingResponse>(
                config, config.endpoints.createBooking, createBookingRequest, accessToken, headers, timeoutMs
            );
            vendorResponse = response;
            saveLogInFile("create-booking-response.json", response as any);

            if (response.response_meta_data?.session_break || !response.status) {
                throw new CustomError(
                    response.response_meta_data?.info || "AerTicket booking creation failed",
                    510,
                    response.response_meta_data?.errors || response
                );
            }

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                sessionId: response.session_id,
                bookingId: response.booking_id,
                displayId: response.display,
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Create Booking Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "air_booking",
                systemName: config.endpoints.createBooking,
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

export default CreateBookingService;
