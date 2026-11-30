import CancellationChargesService from "../cancellation-charges/cancellation-charges.service";
import CancelTicketService from "../cancel-ticket/cancel-ticket.service";
import TicketStatusService from "../ticket-status/ticket-status.service";
import { AirCancelItinerary, AirCancelJourney, AirCancelRequest } from "../../interfaces/air-cancel.interface";
import { SystemDetails } from "../../interfaces/common.interface";
import { TicketStatusResponse } from "../../interfaces/ticket-status.interface";
import logger from "../../utils/logger";
import CustomError from "../../utils/CustomError";

function systemDetailsFrom(request: AirCancelRequest): SystemDetails {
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

function isFullCancel(cancelType: string | undefined): boolean {
    return !cancelType || cancelType.toUpperCase() === "ALL";
}

// Matches a gateway journey (origin/destination only) to the AerTicket itinerary_key
// it corresponds to, using the ticket-status read-back — falls back to the first
// itinerary when there's only one (the common case for non-combinational bookings).
function resolveItineraryKey(ticketStatus: TicketStatusResponse, journey: AirCancelJourney): string {
    const matched = ticketStatus.journey.find((j) => j.origin === journey.origin && j.destination === journey.destination);
    return matched?.journeyKey || ticketStatus.bookingDetails[0]?.itineraryKey || "";
}

async function cancelOneItinerary(
    request: AirCancelRequest,
    journey: AirCancelJourney,
    itinerary: AirCancelItinerary
): Promise<{ status: string; message: string; journey: any }> {
    const bookingId = itinerary.recordLocator;
    if (!bookingId) throw new CustomError("recordLocator (AerTicket bookingId) is required", 400);

    const ticketStatus = await TicketStatusService.getTicketStatus({ ...systemDetailsFrom(request), bookingId });
    const itineraryKey = resolveItineraryKey(ticketStatus, journey);
    const bookingDetail = ticketStatus.bookingDetails.find((d) => d.itineraryKey === itineraryKey) || ticketStatus.bookingDetails[0];
    if (!bookingDetail) throw new CustomError(`AerTicket booking ${bookingId} has no cancellable itinerary`, 404);

    const paxIds = isFullCancel(itinerary.cancelType) || !itinerary.travellerDetails?.length
        ? ticketStatus.passengers.map((pax) => pax.id)
        : itinerary.travellerDetails.map((traveller) => traveller.travellerId);

    logger.info(`Gateway cancelPNR: fetching cancellation charges for booking ${bookingId} / itinerary ${bookingDetail.itineraryId}`);
    const charges = await CancellationChargesService.getCancellationCharges({
        ...systemDetailsFrom(request),
        bookingId,
        itineraryId: bookingDetail.itineraryId,
        paxIds,
    });

    // No accept/reject handshake — this orchestration is a single gateway call (same
    // contract as every other vendor's /api/cancel/cancelPNR), so the charges
    // AerTicket reports are applied immediately and surfaced in the response message
    // rather than gating the cancel call on a separate confirmation step.
    logger.info(`Gateway cancelPNR: cancelling booking ${bookingId} / itinerary ${bookingDetail.itineraryId}`);
    const cancelResult = await CancelTicketService.cancelTicket({
        ...systemDetailsFrom(request),
        bookingId,
        itineraryId: bookingDetail.itineraryId,
        remarks: itinerary.cancelRemarks || "Cancelled via API-Gateway",
        paxIds,
    });

    const finalStatus = await TicketStatusService.getTicketStatus({ ...systemDetailsFrom(request), bookingId });
    const finalJourney = finalStatus.journey.find((j) => j.journeyKey === itineraryKey) || finalStatus.journey[0] || {
        journeyKey: itineraryKey,
        origin: journey.origin,
        destination: journey.destination,
        itinerary: [],
    };

    const message = [
        cancelResult.info,
        charges.cancellationCharge != null
            ? `Cancellation charge: ${charges.cancellationCharge} ${charges.currency}, refund: ${charges.refundAmount} ${charges.currency}`
            : undefined,
    ].filter(Boolean).join(" | ");

    return { status: cancelResult.status, message, journey: finalJourney };
}

class AirCancelService {
    // Gateway-facing orchestration: ticket-status (resolve itineraryId/paxIds) ->
    // cancellation-charges -> cancel-ticket -> ticket-status (authoritative final
    // state), returning ONE response — see "Gateway-facing orchestration" in
    // CLAUDE.md (mirrors Amadeus-SOAP-Services' cancel.service.ts: PNR retrieve ->
    // get penalty -> cancel, all before responding once).
    static async cancelPNR(request: AirCancelRequest) {
        const journeys = request.journey || [];
        const results = await Promise.all(
            journeys.flatMap((journey) =>
                (journey.itinerary || []).map((itinerary) => cancelOneItinerary(request, journey, itinerary))
            )
        );

        const firstFailure = results.find((r) => r.status !== "success");
        return {
            uniqueKey: request.uniqueKey,
            traceId: request.traceId,
            status: firstFailure ? firstFailure.status : results[0]?.status || "",
            message: results.map((r) => r.message).filter(Boolean).join(" || "),
            journeyKey: results[0]?.journey?.journeyKey,
            journey: results.map((r) => r.journey),
        };
    }
}

export default AirCancelService;
