import { SystemDetails } from "./common.interface";
import { SegmentSelection } from "./pricing.interface";

// 06 - GetSSRDetails: ancillary catalogue (baggage/meals/seats/special services) for
// the itineraries selected via Get Updated Pricing. `segments` must exactly match
// what was sent to Get Updated Pricing for this session.
export interface SSRRequest extends SystemDetails {
    sessionId: string;
    segments: SegmentSelection[];
}

// The entire object for a selected SSR must be echoed back verbatim in Create
// Booking (per the vendor docs) — keep every field so nothing is lost, even ones
// this service doesn't otherwise use.
export interface SSROption {
    code: string;
    weight?: string;
    unit?: string;
    description: string;
    quantity?: string;
    price: number;
    currency: string;
    ssrId: string;
    applicablePax: string[];
    status: string;
    emdNumber: string;
}

export interface Seat {
    code: string | null;
    description?: string;
    isBooked: boolean;
    price: number;
    seatType: number | null;
    info?: string;
    currency: string;
    ssrId?: string;
    applicablePax?: string[];
    status?: string;
    emdNumber?: string;
}

export interface SeatRow {
    row: number;
    seats: Seat[];
}

export interface SeatSegment {
    seatMap: SeatRow[];
    rows: number;
    columns: number;
}

export interface ItinerarySSR {
    itineraryKey: string;
    baggage: { [journeySegment: string]: SSROption[] };
    meals: { [journeySegment: string]: SSROption[] };
    seats: { [journeySegment: string]: SeatSegment };
    specialServices: { [journeySegment: string]: SSROption[] };
    // Sub-segments with at least one SSR option available, in itinerary order.
    ssrSegments: string[];
}

export interface SSRResponse {
    uniqueKey: string;
    traceId: string;
    sessionId: string;
    itineraries: ItinerarySSR[];
}
