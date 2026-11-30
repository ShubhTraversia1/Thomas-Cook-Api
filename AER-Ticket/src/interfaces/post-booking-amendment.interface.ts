import { SystemDetails } from "./common.interface";

// Gateway-facing endpoint (POST /api/postbooking/airBooking — API-Gateway's fixed,
// existing, generic post-booking-amendment URL, already called for every vendor by
// post-booking.service.ts). API-Gateway's own IPostBookTraveller only carries GDS-
// shaped seatPreferences/mealPreferences/baggagePreferences (see IPreference in
// book.interface.ts) — unusable for AerTicket's opaque ssrId-keyed ancillaries, same
// problem as booking-time selection (see air-booking.interface.ts). Since
// requestBody() only clones the request and overwrites vendorList (it doesn't strip
// unknown fields), the client can additionally include `aerSelectedSSR` on each
// traveller and it will reach this service untouched — see "Gateway-facing
// orchestration" in CLAUDE.md.

export interface GatewayPostBookingSelection {
    code: string;
    weight?: string;
    unit?: string;
    description: string;
    quantity?: string;
    price: number;
    currency: string;
    // Must be the exact ssrId returned by POST /api/postbooking/getSSR.
    ssrId: string;
}

export interface GatewayPostBookingSeatSelection extends GatewayPostBookingSelection {
    isBooked?: boolean;
    seatType?: number | null;
    info?: string;
}

export interface GatewayPostBookingJourneySegmentSelection {
    baggage?: GatewayPostBookingSelection;
    meal?: GatewayPostBookingSelection;
    seat?: GatewayPostBookingSeatSelection;
    specialServices?: GatewayPostBookingSelection[];
}

export interface GatewayPostBookingTraveller {
    // Must equal the travellerId this service itself returned from a prior booking/
    // ticket-status call (== AerTicket's own passengers[].id) — see
    // air-booking.service.ts#mapTicketPassengerToGatewayTraveller.
    travellerId: string;
    // AerTicket-specific passthrough echo, itineraryKey -> journeySegment -> selection.
    aerSelectedSSR?: { [itineraryKey: string]: { [journeySegment: string]: GatewayPostBookingJourneySegmentSelection } };
}

export interface GatewayPostBookingJourney {
    origin: string;
    destination: string;
    // AerTicket's own bookingId — see air-booking.service.ts#buildBookingResponse for
    // why bookingId (not a real PNR) is what round-trips as the gateway's
    // recordLocator.
    recordLocator: string;
    travellerDetails: GatewayPostBookingTraveller[];
}

export interface GatewayPostBookingRequest extends SystemDetails {
    traceId?: string;
    journey: GatewayPostBookingJourney[];
}
