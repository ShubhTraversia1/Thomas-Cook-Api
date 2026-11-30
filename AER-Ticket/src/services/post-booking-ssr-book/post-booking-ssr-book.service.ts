import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import {
    AerTicketPostBookingItinerarySelection,
    AerTicketPostBookingSeatSelection,
    AerTicketPostBookingSelection,
    PostBookingSSRBookRequest as VendorPostBookingSSRBookRequest,
    PostBookingSSRBookResponse as VendorPostBookingSSRBookResponse,
} from "../../aerticket/aerticket-types";
import {
    PostBookingSeatSelection,
    PostBookingSelection,
    PostBookingSSRBookRequest,
    PostBookingSSRBookResponse,
} from "../../interfaces/post-booking-ssr.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";

function mapSelectionToVendor(selection: PostBookingSelection): AerTicketPostBookingSelection {
    return {
        Code: selection.code,
        Weight: selection.weight,
        Unit: selection.unit,
        Description: selection.description,
        Quantity: selection.quantity,
        Price: selection.price,
        Currency: selection.currency,
        ssr_id: selection.ssrId,
    };
}

function mapSeatSelectionToVendor(selection: PostBookingSeatSelection): AerTicketPostBookingSeatSelection {
    return {
        ...mapSelectionToVendor(selection),
        isBooked: selection.isBooked,
        seatType: selection.seatType,
        info: selection.info,
    };
}

// Builds the vendor's pax_ssr payload — every itinerary entry must carry all four
// service-type keys (baggage/meals/seats/special_services), using {} for any type
// with nothing selected, per the vendor docs.
function buildPaxSSR(selections: PostBookingSSRBookRequest["selections"]): VendorPostBookingSSRBookRequest["pax_ssr"] {
    const paxSSR: VendorPostBookingSSRBookRequest["pax_ssr"] = {};

    for (const [paxId, itineraries] of Object.entries(selections)) {
        paxSSR[paxId] = {};
        for (const [itineraryKey, journeySegments] of Object.entries(itineraries)) {
            const itinerarySelection: AerTicketPostBookingItinerarySelection = {
                baggage: {},
                meals: {},
                seats: {},
                special_services: {},
            };

            for (const [journeySegment, selection] of Object.entries(journeySegments)) {
                if (selection.baggage) itinerarySelection.baggage[journeySegment] = mapSelectionToVendor(selection.baggage);
                if (selection.meal) itinerarySelection.meals[journeySegment] = mapSelectionToVendor(selection.meal);
                if (selection.seat) itinerarySelection.seats[journeySegment] = mapSeatSelectionToVendor(selection.seat);
                if (selection.specialServices) itinerarySelection.special_services[journeySegment] = selection.specialServices.map(mapSelectionToVendor);
            }

            paxSSR[paxId][itineraryKey] = itinerarySelection;
        }
    }

    return paxSSR;
}

class PostBookingSSRBookService {
    // "success" can still mean the supplier marked the request Pending — see the
    // response type's doc comment. Not throwing on that here, same philosophy as
    // purchase-status/cancel-ticket: let the caller inspect real outcome data and
    // poll ticket-status for the authoritative state.
    static async bookPostBookingSSR(request: PostBookingSSRBookRequest): Promise<PostBookingSSRBookResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "");

            const bookRequest: VendorPostBookingSSRBookRequest = {
                booking_id: request.bookingId,
                itinerary_id: request.itineraryId,
                pax_ssr: buildPaxSSR(request.selections),
            };
            vendorRequest = bookRequest;
            saveLogInFile("post-booking-ssr-book-request.json", bookRequest as any);

            logger.info("Hit AerTicket Post Booking SSR Book");
            const response = await postAerTicket<VendorPostBookingSSRBookResponse>(
                config, config.endpoints.postBookingSSRBook, bookRequest, accessToken, headers
            );
            vendorResponse = response;
            saveLogInFile("post-booking-ssr-book-response.json", response as any);

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                status: response.status,
                info: response.info || "",
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Post Booking SSR Book Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "post_booking_ssr_book",
                systemName: config.endpoints.postBookingSSRBook,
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

export default PostBookingSSRBookService;
