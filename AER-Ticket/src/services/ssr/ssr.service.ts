import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { mapSSROption, mapSeat } from "../../aerticket/aerticket-mappers";
import {
    AerTicketItinerarySSR,
    AerTicketSeatSegment,
    AerTicketSegmentSelection,
    AerTicketSSROption,
    GetSSRDetailsRequest,
    GetSSRDetailsResponse,
} from "../../aerticket/aerticket-types";
import { ItinerarySSR, SeatSegment, SSROption, SSRRequest, SSRResponse } from "../../interfaces/ssr.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";
import CustomError from "../../utils/CustomError";

function mapSSROptionMap(options: { [journeySegment: string]: AerTicketSSROption[] } | undefined): { [journeySegment: string]: SSROption[] } {
    const result: { [journeySegment: string]: SSROption[] } = {};
    for (const [journeySegment, items] of Object.entries(options || {})) {
        result[journeySegment] = (items || []).map(mapSSROption);
    }
    return result;
}

function mapSeatMap(seats: { [journeySegment: string]: AerTicketSeatSegment } | undefined): { [journeySegment: string]: SeatSegment } {
    const result: { [journeySegment: string]: SeatSegment } = {};
    for (const [journeySegment, segment] of Object.entries(seats || {})) {
        result[journeySegment] = {
            seatMap: (segment.seatmap || []).map((row) => ({
                row: row.row,
                seats: (row.seats || []).map(mapSeat),
            })),
            rows: segment.seat_data?.row || 0,
            columns: segment.seat_data?.column || 0,
        };
    }
    return result;
}

function mapItinerarySSR(itineraryKey: string, ssr: AerTicketItinerarySSR): ItinerarySSR {
    return {
        itineraryKey,
        baggage: mapSSROptionMap(ssr.baggage),
        meals: mapSSROptionMap(ssr.meals),
        seats: mapSeatMap(ssr.seats),
        specialServices: mapSSROptionMap(ssr.special_services),
        ssrSegments: ssr.ssr_segments || [],
    };
}

class SSRService {
    static async getSSRDetails(request: SSRRequest): Promise<SSRResponse> {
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
            const ssrRequest: GetSSRDetailsRequest = {
                session_id: request.sessionId,
                segments,
                version: 2,
            };
            vendorRequest = ssrRequest;
            saveLogInFile("get-ssr-details-request.json", ssrRequest as any);

            logger.info("Hit AerTicket Get SSR Details");
            const response = await postAerTicket<GetSSRDetailsResponse>(
                config, config.endpoints.getSSRDetails, ssrRequest, accessToken, headers
            );
            vendorResponse = response;
            saveLogInFile("get-ssr-details-response.json", response as any);

            if (response.response_meta_data?.session_break) {
                throw new CustomError(response.response_meta_data.info || "AerTicket session expired fetching SSR details", 510, response);
            }

            const flightSSRResponse = response.flight_ssr_response as GetSSRDetailsResponse["flight_ssr_response"] & { itineraries?: string[] };
            const itineraryKeys = flightSSRResponse.itineraries || [];
            const itineraries = itineraryKeys.map((itineraryKey) => {
                const ssr = (flightSSRResponse as any)[itineraryKey] as AerTicketItinerarySSR;
                return mapItinerarySSR(itineraryKey, ssr);
            });
            saveLogInFile("ssr-itineraries.json", itineraries as any);

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                sessionId: response.session_id,
                itineraries,
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket SSR Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "ssr",
                systemName: config.endpoints.getSSRDetails,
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

export default SSRService;
