import { ReissueFields, SystemDetails } from "./common.interface";
import { Journey } from "./search.interface";
import { AerTicketAirValidations, AerTicketItineraryValidations } from "../aerticket/aerticket-types";

// 03 - GetFareDetails: fetch available fares for a segment picked from search results.
export interface FareDetailsRequest extends SystemDetails {
    sessionId: string;
    segmentId: string;
}

export interface FareBreakdown {
    passengerType: string;
    baseFare: number;
    tax: number;
}

export interface FareOption {
    fareId: string;
    segmentId: string;
    fareType: string;
    supplierFareType: string;
    publishedFare: number;
    offeredFare: number;
    discount: number;
    currency: string;
    isRefundable: boolean;
    isFreeMealAvailable: boolean;
    isUpsellAllowed: boolean;
    fareBreakdown: FareBreakdown[];
}

export interface FareDetailsResponse {
    uniqueKey: string;
    traceId: string;
    sessionId: string;
    fares: FareOption[];
}

// 05 - GetUpdatedPricing: mandatory fare/segment revalidation before booking.
export interface SegmentSelection {
    segmentId: string;
    fareId: string;
}

export interface PricingRequest extends SystemDetails, ReissueFields {
    sessionId: string;
    // One entry per itinerary for non-combinational Round Trip/Multi City; a single
    // entry for One Way and combinational Round Trip/Multi City (see search.service.ts
    // journey/itinerary_key notes and CLAUDE.md).
    segments: SegmentSelection[];
}

export interface GstDetails {
    name: string;
    number: string;
    email: string;
    phoneCode: string | null;
    phoneNumber: string;
    address: string;
    supportEmail: string;
    supportPhone: string;
}

export interface PricingResponse {
    uniqueKey: string;
    traceId: string;
    sessionId: string;
    // True if any itinerary's fare changed since the search step — callers should
    // surface this to the user before proceeding to booking.
    isPriceChanged: boolean;
    journey: Journey[];
    // Vendor-specific mandatory-field validation flags — see the raw type doc
    // comments in src/aerticket/aerticket-types.ts for why these are pass-through.
    airValidations: AerTicketAirValidations;
    itineraryValidations: AerTicketItineraryValidations;
    gstDetails: GstDetails | null;
}
