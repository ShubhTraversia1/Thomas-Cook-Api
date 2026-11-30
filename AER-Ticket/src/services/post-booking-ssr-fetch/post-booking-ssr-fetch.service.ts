import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import {
    AerTicketPostBookingItinerarySSR,
    AerTicketPostBookingPax,
    AerTicketPostBookingSSROption,
    AerTicketSeatSegment,
    PostBookingSSRFetchRequest as VendorPostBookingSSRFetchRequest,
    PostBookingSSRFetchResponse as VendorPostBookingSSRFetchResponse,
} from "../../aerticket/aerticket-types";
import { mapSeat } from "../../aerticket/aerticket-mappers";
import {
    PostBookingItinerarySSR,
    PostBookingPassengerSSR,
    PostBookingSeatSegment,
    PostBookingSSRFetchRequest,
    PostBookingSSRFetchResponse,
    PostBookingSSROption,
} from "../../interfaces/post-booking-ssr.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";

const PAX_FIXED_KEYS = new Set(["pax_id", "first_name", "last_name"]);

function mapPostBookingSSROption(option: AerTicketPostBookingSSROption): PostBookingSSROption {
    return {
        code: option.Code,
        weight: option.Weight,
        unit: option.Unit,
        description: option.Description,
        quantity: option.Quantity,
        price: option.Price,
        currency: option.Currency,
        ssrId: option.ssr_id,
        status: option.status,
        isPostSSR: option.ispostSSR,
    };
}

function mapPostBookingSSROptionMap(options: { [journeySegment: string]: AerTicketPostBookingSSROption[] } | undefined): { [journeySegment: string]: PostBookingSSROption[] } {
    const result: { [journeySegment: string]: PostBookingSSROption[] } = {};
    for (const [journeySegment, items] of Object.entries(options || {})) {
        result[journeySegment] = (items || []).map(mapPostBookingSSROption);
    }
    return result;
}

function mapPostBookingSeatMap(seats: { [journeySegment: string]: AerTicketSeatSegment } | undefined): { [journeySegment: string]: PostBookingSeatSegment } {
    const result: { [journeySegment: string]: PostBookingSeatSegment } = {};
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

function mapItinerarySSR(itineraryKey: string, ssr: AerTicketPostBookingItinerarySSR): PostBookingItinerarySSR {
    return {
        itineraryKey,
        baggage: mapPostBookingSSROptionMap(ssr.baggage),
        meals: mapPostBookingSSROptionMap(ssr.meals),
        seats: mapPostBookingSeatMap(ssr.seats),
        specialServices: mapPostBookingSSROptionMap(ssr.special_services),
        blockedBaggageSegments: ssr.blockedBagSegs || [],
        blockedMealSegments: ssr.blockedMealSegs || [],
        blockedSeatSegments: ssr.blockedSeatSegs || [],
        blockedSpecialServiceSegments: ssr.blockedScSegs || [],
    };
}

function mapPassenger(pax: AerTicketPostBookingPax): PostBookingPassengerSSR {
    const itineraries = Object.keys(pax)
        .filter((key) => !PAX_FIXED_KEYS.has(key))
        .map((itineraryKey) => mapItinerarySSR(itineraryKey, pax[itineraryKey] as AerTicketPostBookingItinerarySSR));

    return {
        paxId: pax.pax_id,
        firstName: pax.first_name,
        lastName: pax.last_name,
        itineraries,
    };
}

class PostBookingSSRFetchService {
    static async getPostBookingSSR(request: PostBookingSSRFetchRequest): Promise<PostBookingSSRFetchResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "");

            const fetchRequest: VendorPostBookingSSRFetchRequest = {
                booking_id: request.bookingId,
                itinerary_id: request.itineraryId,
                pax_ids: request.paxIds,
            };
            vendorRequest = fetchRequest;
            saveLogInFile("post-booking-ssr-fetch-request.json", fetchRequest as any);

            logger.info("Hit AerTicket Post Booking SSR Fetch");
            const response = await postAerTicket<VendorPostBookingSSRFetchResponse>(
                config, config.endpoints.postBookingSSRFetch, fetchRequest, accessToken, headers
            );
            vendorResponse = response;
            saveLogInFile("post-booking-ssr-fetch-response.json", response as any);

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                status: response.status,
                info: response.info || "",
                passengers: (response.pax_ssr || []).map(mapPassenger),
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Post Booking SSR Fetch Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "post_booking_ssr_fetch",
                systemName: config.endpoints.postBookingSSRFetch,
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

export default PostBookingSSRFetchService;
