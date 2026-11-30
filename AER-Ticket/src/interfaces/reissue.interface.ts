import { SystemDetails } from "./common.interface";
import { ContactDetails, BookingGstDetails, PaxType } from "./booking.interface";

// 19 - GetReissuePaxInfo: fetches the original passenger/contact/GST data to reuse
// when reissuing a ticket. Called after Get Updated Pricing and before Create
// Booking in the vendor's Reissue workflow — feed this response's `passengers`/
// `contact`/`gstDetails` straight into create-booking's request.
export interface ReissuePaxInfoRequest extends SystemDetails {
    oldBookingId: string;
    oldItineraryId: string;
}

export interface ReissuePassenger {
    type: PaxType;
    title: string;
    firstName: string;
    lastName: string;
    gender: string;
    dob: string;
    passport: string;
    passportExpiry: string;
    passportIssueDate: string;
    passportIssueCountryCode: string;
    isLeadPax: boolean;
}

export interface ReissuePaxInfoResponse {
    uniqueKey: string;
    traceId: string;
    passengers: ReissuePassenger[];
    contact: ContactDetails;
    gstDetails: BookingGstDetails | null;
}
