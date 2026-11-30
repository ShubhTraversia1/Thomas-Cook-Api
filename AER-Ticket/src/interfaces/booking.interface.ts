import { ReissueFields, SystemDetails } from "./common.interface";
import { SegmentSelection } from "./pricing.interface";
import { Seat, SSROption } from "./ssr.interface";

// 07 - CreateBooking
export type PaxType = "adults" | "child" | "infant";

// One passenger's ancillary picks for a single journey_segment — only send the ones
// actually selected, all are optional. Values must be the exact objects returned by
// the SSR service (see mapSSROptionToVendor/mapSeatToVendor in aerticket-mappers.ts
// for how these get echoed back to the vendor).
export interface JourneySegmentSSRSelection {
    seat?: Seat;
    baggage?: SSROption;
    meal?: SSROption;
    specialServices?: SSROption[];
}

export interface Passenger {
    type: PaxType;
    // Mr (adult male) / Mrs|Ms (adult female) / Master (child|infant male) / Miss (child|infant female).
    title: string;
    firstName: string;
    lastName: string;
    gender: "Male" | "Female";
    ffn?: string;
    // YYYY-MM-DD — converted to the vendor's required YYYY-MM-DDT00:00:00.000Z internally.
    dob?: string;
    passport?: string;
    passportIssueDate?: string;
    passportExpiry?: string;
    // Two-letter ISO country code.
    passportIssueCountryCode?: string;
    pan?: string;
    profileId?: string;
    documentId?: string;
    docIssueDate?: string;
    docExpDate?: string;
    // Two-letter uppercase ISO country code.
    nationality?: string;
    // Passenger's address in India, if required (see isNat/pp_info in Get Updated Pricing).
    aii?: string;
    // Selected ancillaries, keyed by itineraryKey -> journeySegment. Which fields are
    // mandatory for the booking (passport, PAN, GST, nationality, etc.) is determined
    // by air_validations/itineraryValidations from the Get Updated Pricing response —
    // this service doesn't second-guess that, it just forwards whatever's provided.
    selectedSSR?: {
        [itineraryKey: string]: {
            [journeySegment: string]: JourneySegmentSSRSelection;
        };
    };
}

export interface ContactDetails {
    phoneCode: string;
    phone: string;
    email: string;
}

// Distinct from pricing.interface.ts's GstDetails (read-back shape) — Create
// Booking's GST fields use different names (gstNumber vs number, phone vs phoneNumber,
// no support contact fields).
export interface BookingGstDetails {
    phoneCode?: string;
    phone?: string;
    email?: string;
    gstNumber?: string;
    name?: string;
    address?: string;
}

export interface CreateBookingRequest extends SystemDetails, ReissueFields {
    sessionId: string;
    // Must exactly match what was sent to Get Updated Pricing for this session.
    segments: SegmentSelection[];
    itineraries: string[];
    // For reissue bookings, populate from ReissuePaxInfoResponse (the `reissue-pax-info`
    // service) rather than fresh passenger input — same for contact/gstDetails below.
    passengers: Passenger[];
    contact: ContactDetails;
    gstDetails?: BookingGstDetails;
}

export interface CreateBookingResponse {
    uniqueKey: string;
    traceId: string;
    sessionId: string;
    bookingId: string;
    // FLT-XXXX-XXXX format.
    displayId: string;
}

// 11 - PurchaseTicket
export interface PurchaseTicketRequest extends SystemDetails, ReissueFields {
    sessionId: string;
    bookingId: string;
    // Total booking amount, e.g. "3267.00".
    amount: string;
    paymentMode: "Wallet" | "razorpay";
    // Only set when resuming a booking paused by Get Purchase Status' bookBreak.
    bookBreak?: boolean;
    bookProceed?: boolean;
}

export interface PurchaseTicketResponse {
    uniqueKey: string;
    traceId: string;
    status: boolean;
    // Checkout URL for online payment gateways; empty for Wallet payments.
    gatewayUrl: string;
    paymentId: string;
}

// 10 - GetPurchaseStatus
export interface PurchaseStatusRequest extends SystemDetails {
    sessionId: string;
    bookingId: string;
}

export interface ItineraryBookingStatus {
    itineraryKey: string;
    // Enquiry | Ticketing-Initiated | Hold-Initiated | Ticketing-Failed | Hold-Failed
    // | Hold-Unavailable | Confirmed | On-Hold
    status: string;
    isSoftFail: boolean;
}

export interface PurchaseStatusResponse {
    uniqueKey: string;
    traceId: string;
    // success | failure | In-Progress — see 10_GetPurchaseStatus in the OpenAPI spec
    // for the full decision tree (is_soft_fail / book_break handling).
    status: string;
    info: string;
    displayId: string;
    isSoftFail: boolean;
    bookBreak: boolean;
    // Passed through raw when bookBreak is true — see AerTicketBookBreakDetails in
    // aerticket-types.ts for why (rare edge case, deeply nested vendor-specific shape).
    bookBreakDetails: Record<string, any>;
    itineraries: ItineraryBookingStatus[];
}
