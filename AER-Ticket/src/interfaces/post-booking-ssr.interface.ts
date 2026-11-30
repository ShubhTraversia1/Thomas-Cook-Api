import { SystemDetails } from "./common.interface";

// 21 - PostBookingSSRFetch: ancillaries still addable to a confirmed itinerary.
// Only confirmed itineraries with no active/in-progress cancellation are eligible —
// check ticket-status' bookingDetails[].postSSRAvailable first.
export interface PostBookingSSRFetchRequest extends SystemDetails {
    bookingId: string;
    itineraryId: string;
    paxIds: string[];
}

// Leaner than ssr.interface.ts's SSROption (no applicablePax/emdNumber — this is
// already scoped to one passenger — but an isPostSSR flag instead).
export interface PostBookingSSROption {
    code: string;
    weight?: string;
    unit?: string;
    description: string;
    quantity?: string;
    price: number;
    currency: string;
    ssrId: string;
    status?: string;
    isPostSSR?: boolean;
}

export interface PostBookingSeat {
    code: string | null;
    description?: string;
    isBooked: boolean;
    price: number;
    seatType: number | null;
    info?: string;
    currency: string;
    ssrId?: string;
    status?: string;
}

export interface PostBookingSeatRow {
    row: number;
    seats: PostBookingSeat[];
}

export interface PostBookingSeatSegment {
    seatMap: PostBookingSeatRow[];
    rows: number;
    columns: number;
}

export interface PostBookingItinerarySSR {
    itineraryKey: string;
    baggage: { [journeySegment: string]: PostBookingSSROption[] };
    meals: { [journeySegment: string]: PostBookingSSROption[] };
    seats: { [journeySegment: string]: PostBookingSeatSegment };
    specialServices: { [journeySegment: string]: PostBookingSSROption[] };
    // Segments where that ancillary type can no longer be added (already booked).
    blockedBaggageSegments: string[];
    blockedMealSegments: string[];
    blockedSeatSegments: string[];
    blockedSpecialServiceSegments: string[];
}

export interface PostBookingPassengerSSR {
    paxId: string;
    firstName: string;
    lastName: string;
    itineraries: PostBookingItinerarySSR[];
}

export interface PostBookingSSRFetchResponse {
    uniqueKey: string;
    traceId: string;
    status: string;
    info: string;
    passengers: PostBookingPassengerSSR[];
}

// 22 - PostBookingSSRBook
export interface PostBookingSelection {
    code: string;
    weight?: string;
    unit?: string;
    description: string;
    quantity?: string;
    price: number;
    currency: string;
    // Must be the exact ssrId returned by post-booking-ssr-fetch — it carries
    // encrypted pricing/segment context the supplier needs.
    ssrId: string;
}

export interface PostBookingSeatSelection extends PostBookingSelection {
    isBooked?: boolean;
    seatType?: number | null;
    info?: string;
}

// One passenger's ancillary picks for a single journey_segment. baggage/meal/seat
// accept at most one selection per segment; specialServices accepts a list.
export interface PostBookingJourneySegmentSelection {
    baggage?: PostBookingSelection;
    meal?: PostBookingSelection;
    seat?: PostBookingSeatSelection;
    specialServices?: PostBookingSelection[];
}

export interface PostBookingSSRBookRequest extends SystemDetails {
    bookingId: string;
    itineraryId: string;
    // paxId -> itineraryKey -> journeySegment -> selection
    selections: {
        [paxId: string]: {
            [itineraryKey: string]: {
                [journeySegment: string]: PostBookingJourneySegmentSelection;
            };
        };
    };
}

export interface PostBookingSSRBookResponse {
    uniqueKey: string;
    traceId: string;
    // "success" can still mean the supplier marked it Pending — check `info` and
    // poll ticket-status for the final ancillary state.
    status: string;
    info: string;
}
