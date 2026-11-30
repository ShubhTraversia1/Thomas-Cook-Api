import { SystemDetails } from "./common.interface";

// 16 - GetCancellationCharges: must be called before Cancel Ticket. `itineraryId`
// is the UUID from ticket-status' bookingDetails[].itineraryId (not the
// itinerary_key string), `paxIds` are ticket-status' passengers[].id values.
export interface CancellationChargesRequest extends SystemDetails {
    bookingId: string;
    itineraryId: string;
    paxIds: string[];
}

export interface CancellationChargesResponse {
    uniqueKey: string;
    traceId: string;
    status: string;
    cancellationCharge: number;
    currency: string;
    refundAmount: number;
    info: string;
}

// 17 - CancelTicket: only proceed if GetCancellationCharges returned applicable
// charges the caller has accepted.
export interface CancelTicketRequest extends SystemDetails {
    bookingId: string;
    itineraryId: string;
    remarks: string;
    paxIds: string[];
}

export interface CancelTicketResponse {
    uniqueKey: string;
    traceId: string;
    // Call ticket-status afterward to get the itinerary's/passengers' latest
    // cancellationStatus — this response is just the vendor's immediate ack.
    status: string;
    info: string;
}
