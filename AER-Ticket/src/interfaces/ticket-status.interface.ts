import { SystemDetails } from "./common.interface";
import { Journey } from "./search.interface";
import { ContactDetails, BookingGstDetails, PaxType } from "./booking.interface";
import { FareBreakdown } from "./pricing.interface";
import { Seat, SSROption } from "./ssr.interface";

// 15 - GetTicketStatus: full read-back of a booking. Also acts as an access lease —
// see `access` on the response.
export interface TicketStatusRequest extends SystemDetails {
    bookingId: string;
}

export interface OrganizationDetails {
    supportEmail: string;
    supportPhone: string;
    profileImgUrl: string;
    profileAddress: string;
    profileName: string;
}

export interface BookingDetail {
    itineraryKey: string;
    airlinePnr: string;
    gdsPnr: string;
    date: string;
    status: string;
    isSoftFail: boolean;
    error: string;
    warning: string;
    itineraryId: string;
    isReissueAvailable: boolean;
    cancelAvailable: boolean;
    postSSRAvailable: boolean;
    paxwiseCancel: boolean;
    // Empty when not on hold.
    holdValidTill: string;
    trip: string;
}

export interface TicketFareDetail {
    itineraryKey: string;
    fareId: string;
    discount: number;
    currency: string;
    currencySymbol: string;
    fareType: string;
    supplierFareType: string;
    fareRule: string;
    offeredFare: number;
    publishedFare: number;
    isRefundable: boolean;
    fareBreakdown: FareBreakdown[];
    checkInBaggage: string;
    cabinBaggage: string;
    seatsPrice: number;
    mealsPrice: number;
    baggagePrice: number;
    specialServicePrice: number;
}

export interface PaxJourneySSR {
    journeySegment: string;
    baggage: SSROption[];
    meals: SSROption[];
    seats: Seat[];
    specialServices: SSROption[];
}

export interface PaxItineraryDetail {
    itineraryKey: string;
    ssr: PaxJourneySSR[];
    supplierTicketId: string;
    supplierPaxId: string;
    // "N/A" when not yet issued.
    supplierTicketNumber: string;
    cancellationStatus: string | null;
    cancellationInfo: string;
}

export interface TicketPassenger {
    id: string;
    type: PaxType;
    title: string;
    firstName: string;
    lastName: string;
    nationality: string;
    gender: string;
    dob: string;
    passport: string;
    passportExpiry: string;
    passportIssueDate: string;
    passportIssueCountryCode: string;
    address1: string;
    address2: string;
    pan: string;
    itineraries: PaxItineraryDetail[];
}

export interface AccessLease {
    // True when this caller holds (or just acquired) the ~180s access lease;
    // false when another user is currently viewing this booking.
    status: boolean;
    info: string;
}

export interface TicketStatusResponse {
    uniqueKey: string;
    traceId: string;
    status: string;
    sessionId: string;
    bookingId: string;
    bookedAt: string;
    displayId: string;
    organizationDetails: OrganizationDetails;
    contact: ContactDetails;
    gstDetails: BookingGstDetails | null;
    bookingDetails: BookingDetail[];
    fareDetails: TicketFareDetail[];
    passengers: TicketPassenger[];
    journey: Journey[];
    access: AccessLease;
}
