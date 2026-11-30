import { SystemDetails } from "./common.interface";

// Gateway-facing orchestrating endpoint (POST /api/cancel/cancelPNR). Mirrors
// API-Gateway's ICancelRQ (interfaces/cancel.interface.ts) — `recordLocator` is
// AerTicket's own `bookingId`, not a real airline PNR (see
// air-booking.service.ts#buildBookingResponse for why bookingId is what's returned
// as the recordLocator after booking).

export interface AirCancelTravellerDetails {
    travellerId: string;
}

export interface AirCancelItinerary {
    recordLocator: string;
    cancelRemarks?: string;
    // Case-insensitive "ALL"/"JOURNEY" per API-Gateway's ICancelItinerary — ALL (or
    // no travellerDetails) cancels every passenger, otherwise only the listed
    // travellerIds (which round-trip AerTicket's own passengers[].id — see
    // air-booking.service.ts#mapTicketPassengerToGatewayTraveller).
    cancelType?: string;
    travellerDetails?: AirCancelTravellerDetails[] | null;
}

export interface AirCancelJourney {
    origin: string;
    destination: string;
    itinerary: AirCancelItinerary[];
}

export interface AirCancelRequest extends SystemDetails {
    traceId?: string;
    journey: AirCancelJourney[];
}
