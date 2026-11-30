import TicketStatusService from "../ticket-status/ticket-status.service";
import PostBookingSSRBookService from "../post-booking-ssr-book/post-booking-ssr-book.service";
import {
    GatewayPostBookingJourney,
    GatewayPostBookingJourneySegmentSelection,
    GatewayPostBookingRequest,
    GatewayPostBookingTraveller,
} from "../../interfaces/post-booking-amendment.interface";
import { PostBookingJourneySegmentSelection, PostBookingSSRBookRequest } from "../../interfaces/post-booking-ssr.interface";
import { SystemDetails } from "../../interfaces/common.interface";
import { TicketStatusResponse } from "../../interfaces/ticket-status.interface";
import logger from "../../utils/logger";
import CustomError from "../../utils/CustomError";

function systemDetailsFrom(request: GatewayPostBookingRequest): SystemDetails {
    return {
        typeOfTrip: request.typeOfTrip,
        credentialType: request.credentialType,
        travelType: request.travelType,
        systemEntity: request.systemEntity,
        systemName: request.systemName,
        corpCode: request.corpCode,
        requestorCode: request.requestorCode,
        empCode: request.empCode,
        uniqueKey: request.uniqueKey,
        traceId: request.traceId,
        vendorList: request.vendorList,
    };
}

// Same resolution approach as air-cancel.service.ts#resolveItineraryKey — matches a
// gateway journey (origin/destination only) to the AerTicket itinerary_key it
// corresponds to, falling back to the first itinerary for single-itinerary bookings.
function resolveItineraryKey(ticketStatus: TicketStatusResponse, journey: GatewayPostBookingJourney): string {
    const matched = ticketStatus.journey.find((j) => j.origin === journey.origin && j.destination === journey.destination);
    return matched?.journeyKey || ticketStatus.bookingDetails[0]?.itineraryKey || "";
}

function mapSegmentSelection(selection: GatewayPostBookingJourneySegmentSelection): PostBookingJourneySegmentSelection {
    return {
        baggage: selection.baggage,
        meal: selection.meal,
        seat: selection.seat,
        specialServices: selection.specialServices,
    };
}

// Builds PostBookingSSRBookRequest["selections"] (paxId -> itineraryKey ->
// journeySegment -> selection) from every traveller's aerSelectedSSR, scoped to the
// itineraryKey this journey resolved to. travellerId is trusted to already equal
// AerTicket's own passengers[].id (see GatewayPostBookingTraveller doc comment).
function buildSelections(travellers: GatewayPostBookingTraveller[], itineraryKey: string): PostBookingSSRBookRequest["selections"] {
    const selections: PostBookingSSRBookRequest["selections"] = {};

    for (const traveller of travellers) {
        const journeySegments = traveller.aerSelectedSSR?.[itineraryKey];
        if (!journeySegments || !Object.keys(journeySegments).length) continue;

        selections[traveller.travellerId] = {
            [itineraryKey]: Object.fromEntries(
                Object.entries(journeySegments).map(([journeySegment, selection]) => [journeySegment, mapSegmentSelection(selection)])
            ),
        };
    }

    return selections;
}

function mapPassengerSSRForResponse(ticketStatus: TicketStatusResponse, itineraryKey: string) {
    return ticketStatus.passengers.map((pax) => ({
        travellerId: pax.id,
        title: pax.title,
        firstName: pax.firstName,
        lastName: pax.lastName,
        // Deliberately NOT named baggagePreferences/mealPreferences/seatPreferences/
        // ffwdPreferences — API-Gateway's airBooking.service.ts#mapTravellerDetails
        // post-processes every post-booking response and zeroes/filters those exact
        // field names against the (GDS-shaped, unused-by-AerTicket) request fields of
        // the same name. A distinct field name keeps this data untouched.
        aerPostBookingSSR: pax.itineraries.find((it) => it.itineraryKey === itineraryKey)?.ssr || [],
    }));
}

async function amendOneJourney(request: GatewayPostBookingRequest, journey: GatewayPostBookingJourney) {
    const bookingId = journey.recordLocator;
    if (!bookingId) throw new CustomError("recordLocator (AerTicket bookingId) is required", 400);

    const ticketStatus = await TicketStatusService.getTicketStatus({ ...systemDetailsFrom(request), bookingId });
    const itineraryKey = resolveItineraryKey(ticketStatus, journey);
    const bookingDetail = ticketStatus.bookingDetails.find((d) => d.itineraryKey === itineraryKey) || ticketStatus.bookingDetails[0];
    if (!bookingDetail) throw new CustomError(`AerTicket booking ${bookingId} has no amendable itinerary`, 404);

    const selections = buildSelections(journey.travellerDetails || [], itineraryKey);
    let status = "success";
    let message = "No AerTicket-supported ancillary selection present — nothing to book.";

    if (Object.keys(selections).length) {
        logger.info(`Gateway postbooking airBooking: booking post-booking SSR for booking ${bookingId} / itinerary ${bookingDetail.itineraryId}`);
        const bookResult = await PostBookingSSRBookService.bookPostBookingSSR({
            ...systemDetailsFrom(request),
            bookingId,
            itineraryId: bookingDetail.itineraryId,
            selections,
        });
        status = bookResult.status;
        message = bookResult.info;
    }

    const finalStatus = await TicketStatusService.getTicketStatus({ ...systemDetailsFrom(request), bookingId });
    const finalJourney = finalStatus.journey.find((j) => j.journeyKey === itineraryKey) || finalStatus.journey[0] || {
        journeyKey: itineraryKey,
        origin: journey.origin,
        destination: journey.destination,
        itinerary: [],
    };

    return {
        status,
        message,
        journey: {
            ...finalJourney,
            travellerDetails: mapPassengerSSRForResponse(finalStatus, itineraryKey),
        },
    };
}

class PostBookingAmendmentService {
    // Gateway-facing orchestration answering API-Gateway's existing, generic
    // POST /api/postbooking/airBooking (already called for every vendor's post-
    // booking amendments) — AerTicket has no other kind of post-booking amendment, so
    // this is scoped entirely to post-booking SSR: resolve itineraryId from
    // recordLocator (== bookingId) -> book selected ancillaries -> re-fetch
    // ticket-status for the authoritative final state. See "Gateway-facing
    // orchestration" in CLAUDE.md.
    static async handleAirBooking(request: GatewayPostBookingRequest) {
        const journeys = request.journey || [];
        const results = await Promise.all(journeys.map((journey) => amendOneJourney(request, journey)));

        return {
            uniqueKey: request.uniqueKey,
            traceId: request.traceId,
            status: results.find((r) => r.status !== "success")?.status || results[0]?.status || "",
            message: results.map((r) => r.message).filter(Boolean).join(" || "),
            journey: results.map((r) => r.journey),
        };
    }
}

export default PostBookingAmendmentService;
