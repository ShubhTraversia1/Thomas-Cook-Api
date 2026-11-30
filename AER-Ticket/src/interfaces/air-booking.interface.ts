import { ReissueFields, SystemDetails } from "./common.interface";
import { AirSegment, Itinerary } from "./search.interface";
import { JourneySegmentSSRSelection } from "./booking.interface";

// Gateway-facing orchestrating endpoint (POST /api/booking/airBooking). API-Gateway
// calls this ONE fixed URL for every vendor and expects ONE synchronous response —
// see "Gateway-facing orchestration" in CLAUDE.md. This request shape mirrors what
// API-Gateway's requestBody()/airBooking.service.ts actually sends (loosely typed
// where the gateway itself doesn't enforce a strict shape, e.g. traveller
// preference/passport fields), not AerTicket's own granular CreateBookingRequest.

export interface GatewayItinerary extends Itinerary {
    airSegments: AirSegment[];
}

export interface GatewayPassportDetails {
    number?: string;
    issuingCountry?: string;
    expiryDate?: string;
}

export interface GatewayContactDetails {
    email?: string;
    phone?: string;
    mobile?: string;
    isdCode?: string | null;
}

export interface GatewayFrequentFlyer {
    ffNumber?: string;
    carrier?: string;
}

// Matches API-Gateway's ITraveller (interfaces/book.interface.ts) — only the fields
// this service actually consumes are typed strictly, the rest pass through untyped.
export interface GatewayTraveller {
    travellerId?: string;
    type: "ADT" | "CHD" | "INF" | string;
    title: string;
    firstName: string;
    lastName: string;
    dob?: string;
    gender?: string;
    passportDetails?: GatewayPassportDetails;
    contactDetails?: GatewayContactDetails;
    frequentFlyer?: GatewayFrequentFlyer[];
    nationality?: string;
    // AerTicket-specific passthrough echo, NOT part of API-Gateway's ITraveller type
    // (its seatPreferences/baggagePreferences/mealPreferences are GDS-shaped/coded —
    // no reliable way to match them to AerTicket's opaque ssrId-keyed ancillaries).
    // Populated by the client from what a prior POST /api/ssr/getSSR call returned
    // for this itinerary, echoed back verbatim — exact shape as
    // Passenger.selectedSSR (booking.interface.ts). Survives API-Gateway's
    // requestBody() clone-and-passthrough (it only overwrites vendorList, doesn't
    // strip unknown fields) as long as the client includes it. See "Gateway-facing
    // orchestration" in CLAUDE.md.
    selectedSSR?: { [itineraryKey: string]: { [journeySegment: string]: JourneySegmentSSRSelection } };
}

export interface GatewayGstDetails {
    fullName?: string;
    emailAddress?: string;
    homePhone?: string;
    workPhone?: string;
    gstNumber?: string;
    addressLine1?: string;
    addressLine2?: string;
}

export interface AirBookingJourney {
    journeyKey: string;
    origin: string;
    destination: string;
    itinerary: GatewayItinerary[];
    travellerDetails: GatewayTraveller[];
}

export interface AirBookingRequest extends SystemDetails, ReissueFields {
    traceId?: string;
    journey: AirBookingJourney[];
    gstDetails?: GatewayGstDetails | null;
    // Not part of API-Gateway's IBookRQ today — optional escape hatch for direct
    // callers/testing. Defaults to "Wallet" (the only mode this orchestration can
    // resolve synchronously — see "Gateway-facing orchestration" in CLAUDE.md).
    paymentMode?: "Wallet" | "razorpay";
}
