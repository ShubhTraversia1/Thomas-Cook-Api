export type TravelType = "DOM" | "INT";
export type TypeOfTrip = "ONEWAY" | "ROUNDTRIP" | "MULTICITY";
export type CredentialType = "TEST" | "LIVE";
export type CabinClass = "" | "Economy" | "PremiumEconomy" | "Business" | "First";

export interface IError {
    error: {
        message: string,
        stack?: string
    }
}

// Shape of a single vendor entry as received in `vendorList` from the API Gateway.
export interface Vendor {
    vendorCode: string;
    credential: Credential;
    corporatedealCode: CorporateDeal[];
    fareTypes: string[];
    productClass: string[] | null;
    includeAirlines: string[];
    excludeAirlines: string[];
}

export interface Credential {
    userId: string;
    password: string;
    pseudoCityCode: string;
    wSAP_TargetBranch: string;
    accountNumber: string;
    // AerTicket-specific: long-lived refresh token exchanged for a short-lived
    // Bearer access token via POST /auth/token/refresh (see src/aerticket/auth.ts).
    refreshToken?: string;
}

export interface CorporateDeal {
    airlineCode: string;
    dealCode: string;
    dealCodeType: string;
}

export interface TravelRequest {
    typeOfTrip: TypeOfTrip,
    credentialType: CredentialType,
    travelType: TravelType,
}

export interface SystemDetails extends TravelRequest {
    systemEntity: string,
    systemName: string,
    corpCode: string,
    requestorCode?: string,
    empCode?: string,
    uniqueKey: string,
    traceId?: string,
    vendorList: Vendor[],
}

// Shared reissue fields, mixed into SearchRequest/PricingRequest/CreateBookingRequest/
// PurchaseTicketRequest per the vendor's Reissue workflow — only forwarded to
// AerTicket when isReissue is true, matching "must be included in the request
// payload only when the request is for a reissue" from the OpenAPI spec. See
// src/interfaces/reissue.interface.ts for the Get Reissue Pax Info endpoint itself.
export interface ReissueFields {
    isReissue?: boolean;
    oldBookingId?: string;
    oldItineraryId?: string;
}
