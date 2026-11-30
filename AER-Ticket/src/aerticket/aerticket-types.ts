// Raw request/response shapes for the AerTicket vendor API, taken directly from
// https://dev-booking.aerticket.in/documentation/redoc/ (Flights tag). Field names
// mirror the vendor's JSON exactly (snake_case / vendor casing) so this file stays a
// faithful reference — normalized (camelCase) shapes used elsewhere in this service
// live in src/interfaces/search.interface.ts.

export interface TokenResponse {
    access: string;
    // Unix timestamp (as a string) of when `access` expires.
    expires_at: string;
}

export type AerTicketJourneyType = "One Way" | "Round Trip" | "Multi City";
export type AerTicketCabinClass = "Economy" | "Business Class" | "Premium Economy" | "First Class";

export interface AerTicketJourneyDetail {
    source_city: string;
    destination_city: string;
    // DD-MM-YYYY
    travel_date: string;
}

export interface AerTicketPassengerDetails {
    adults: number;
    children: number;
    infants: number;
}

// POST /flights/flight-search
export interface StartFlightSearchRequest {
    flight_type?: "DOM" | "INT";
    journey_type: AerTicketJourneyType;
    journey_details: AerTicketJourneyDetail[];
    passenger_details: AerTicketPassengerDetails;
    cabin_class: AerTicketCabinClass;
    // Must be the `internal_name` returned by GET /flights/fare-types.
    fare_type: string;
    // Max 10 airline codes; pass [] for no preference.
    preffered_airline: string[];
    is_direct_flight: boolean;
    // Round Trip / Multi City only — combine legs into a single itinerary_key.
    combinational?: boolean;
    // Reissue only.
    is_reissue?: boolean;
    old_booking_id?: string;
    old_itinerary_id?: string;
}

export interface StartFlightSearchResponse {
    session_id: string;
    status: "success" | "failure";
    info: string;
}

// POST /flights/flight-search-data
export interface FlightSearchDataRequest {
    session_id: string;
}

export interface AerTicketAirportDetail {
    airportCode: string;
    airportName: string;
    city: string;
    country: string;
    countryCode: string;
    terminal: string;
    // ISO-ish local datetime without offset, e.g. "2026-07-18T07:15"
    departureDatetime?: string;
    arrivalDatetime?: string;
}

export interface AerTicketStopDetails {
    stopPoint?: {
        airportCode?: string[];
        stopDetails?: {
            [airportCode: string]: {
                stopDuration: number;
                technicalStop: boolean;
            };
        };
    };
}

export interface AerTicketFlightSegment {
    airlineCode: string;
    airlineName: string;
    flightNumber: string;
    equipmentType: string;
    // Codeshare operating carrier; null when the supplier doesn't report it.
    operating_carrier?: string | null;
    validating_carrier?: string;
    departure: AerTicketAirportDetail;
    arrival: AerTicketAirportDetail;
    durationInMinutes: number;
    stop: number;
    cabinClass: string;
    cabin?: string;
    fare_class?: string;
    fareBasisCode: string;
    seatsRemaining: number;
    isRefundable?: boolean;
    isChangeAllowed?: boolean;
    stopDetails?: AerTicketStopDetails;
}

export interface AerTicketBaggageAllowance {
    checkInBag: string;
    cabinBag: string;
}

// One bookable flight+fare combination within an itinerary_key's result array.
export interface AerTicketFlightOption {
    // Keyed by trip_key (== itinerary_key for non-combinational searches).
    flightSegments: {
        [tripKey: string]: AerTicketFlightSegment[];
    };
    segmentID: string;
    default_baggage?: {
        [tripKey: string]: AerTicketBaggageAllowance;
    };
    offerFare: number;
    Discount: number;
    publishFare: number;
    currency: string;
    Tax: number;
    IsLCC?: boolean;
    isRefundable: boolean;
}

export interface AerTicketSearchDetails {
    flight_type: "DOM" | "INT";
    journey_type: AerTicketJourneyType;
    journey_details: AerTicketJourneyDetail[];
    passenger_details: AerTicketPassengerDetails;
    fare_type: string;
    cabin_class: string;
    preffered_airline: string[];
    combinational?: boolean;
    is_direct_flight: boolean;
}

export interface AerTicketSearchMetadata {
    error_status: boolean;
    // Poll GetFlightSearchData until this is true.
    is_complete: boolean;
    is_data_change?: boolean;
}

export interface AerTicketResponseMetaData {
    // If true, session_id is dead — restart from StartFlightSearch.
    session_break: boolean;
    info: string;
}

export interface FlightSearchDataResponse {
    flight_search_response: {
        // Dynamic keys, one per itinerary_key, each an array of flight+fare options.
        [itineraryKey: string]: AerTicketFlightOption[] | string[] | AerTicketSearchDetails | AerTicketSearchMetadata;
        itineraries: string[];
        search_details: AerTicketSearchDetails;
        search_metadata: AerTicketSearchMetadata;
    };
    response_meta_data: AerTicketResponseMetaData;
    session_id: string;
}

export interface AerTicketFareBreakdownItem {
    passengerType: string;
    baseFare: number;
    tax: number;
}

// POST /flights/fare-details
export interface GetFareDetailsRequest {
    segment_id: string;
    session_id: string;
}

export interface AerTicketFareDetail {
    default_baggage?: {
        [tripKey: string]: AerTicketBaggageAllowance;
    };
    fare_id: string;
    segment_id: string;
    publishedFare: number;
    offeredFare: number;
    Discount: number;
    vendor_id?: string;
    fareType: string;
    IsFreeMealAvailable?: boolean;
    currency: string;
    supplier_fareType?: string;
    fareBreakdown: AerTicketFareBreakdownItem[];
    isRefundable: boolean;
    is_upsell_allowed?: boolean;
    // Enriched content (route amenities, product photos, etc.) — not modeled field-by-field,
    // pass through as-is if a future consumer needs it.
    is_enriched_data?: boolean;
    enriched_data?: Record<string, any>;
    flight_amenities?: Record<string, any>;
}

export interface GetFareDetailsResponse {
    session_id: string;
    fareDetails: AerTicketFareDetail[];
    response_meta_data: AerTicketResponseMetaData;
}

// POST /flights/air-pricing
export interface AerTicketSegmentSelection {
    segment_id: string;
    fare_id: string;
}

export interface GetUpdatedPricingRequest {
    session_id: string;
    // One entry per itinerary for non-combinational Round Trip/Multi City; a single
    // entry for One Way and combinational Round Trip/Multi City.
    segments: AerTicketSegmentSelection[];
    is_reissue?: boolean;
    old_booking_id?: string;
    old_itinerary_id?: string;
}

export interface AerTicketPricingFareDetail {
    fare_id: string;
    publishedFare: number;
    offeredFare: number;
    Discount: number;
    fareType: string;
    supplier_fareType?: string;
    currency: string;
    fareBreakdown: AerTicketFareBreakdownItem[];
    isRefundable: boolean;
    isUpsell?: boolean;
    default_baggage?: {
        [tripKey: string]: AerTicketBaggageAllowance;
    };
}

export interface AerTicketPricingItineraryFlight {
    flightSegments: {
        [tripKey: string]: AerTicketFlightSegment[];
    };
    default_baggage?: {
        [tripKey: string]: AerTicketBaggageAllowance;
    };
    segmentID: string;
    isLCC?: boolean;
}

export interface AerTicketGstDetails {
    name: string;
    number: string;
    email: string;
    phone_code: string | null;
    phone_number: string;
    address: string;
    support_email: string;
    support_phone: string;
}

// Every mandatory-field validation flag AerTicket returns for the whole booking
// (passport/PAN/GST/frequent-flyer/nationality requirements etc.) — field names are
// vendor-specific abbreviations (isAdtPPN, isChdPPID, ...); see the "air_validations"
// property description in the OpenAPI spec for the full list. Passed through as-is
// rather than re-modeled field-by-field since there's no natural camelCase mapping
// and the booking flow (not yet implemented) is what will actually consume these.
export type AerTicketAirValidations = Record<string, any>;

// Per-itinerary validation flags (is_meal_mandatory, isHoldA/isHoldWssr, cancel_available,
// paxwise_cancel, is_reissue_available, ...) plus fixed `adult`/`child`/`infant` name-field
// requirements — same raw pass-through rationale as AerTicketAirValidations.
export type AerTicketItineraryValidations = Record<string, any>;

export interface FlightAirPricing {
    session_id: string;
    // Internal use only per the vendor docs — use response_meta_data.session_break instead.
    status: boolean;
    itineraries: string[];
    fareDetails: {
        [itineraryKey: string]: AerTicketPricingFareDetail;
    };
    air_validations: AerTicketAirValidations;
    itinerary_validations: AerTicketItineraryValidations;
    search_details: AerTicketSearchDetails;
    gst_details?: AerTicketGstDetails;
    IsPriceChanged: boolean;
    // Dynamic keys, one per itinerary_key, holding updated flight segment info.
    [itineraryKey: string]: AerTicketPricingItineraryFlight | string[] | Record<string, AerTicketPricingFareDetail> | AerTicketAirValidations | AerTicketItineraryValidations | AerTicketSearchDetails | AerTicketGstDetails | boolean | string | undefined;
}

export interface GetUpdatedPricingResponse {
    flight_air_pricing: FlightAirPricing;
    status: "success" | "failed";
    response_meta_data: AerTicketResponseMetaData;
}

// POST /flights/get-fare-rule
export interface GetFareRuleRequest {
    fare_id: string;
    segment_id: string;
    session_id: string;
}

export interface AerTicketFareRulePolicyItem {
    journey_segment: string;
    start_time: string;
    end_time: string;
    policy_period?: string;
    amount?: string;
    amount_type?: number; // 0 = amount, 1 = percentage
    additional_amount?: string;
    tax?: string;
    unit: string;
    policy_info: string;
}

export interface AerTicketMiniFareRules {
    REISSUE?: AerTicketFareRulePolicyItem[];
    CANCELLATION?: AerTicketFareRulePolicyItem[];
    NO_SHOW?: AerTicketFareRulePolicyItem[];
    SEAT_CHARGEABLE?: AerTicketFareRulePolicyItem[];
}

export interface GetFareRuleResponse {
    fare_rule: string;
    mini_fare_rules: AerTicketMiniFareRules;
    response_meta_data: AerTicketResponseMetaData;
}

// POST /flights/flight-ssr
export interface GetSSRDetailsRequest {
    session_id: string;
    segments: AerTicketSegmentSelection[];
    // Must always be 2 per the vendor docs.
    version: 2;
}

// Shared shape for baggage/meal/special-service options (seats use AerTicketSeat
// instead — same core SSR fields but with seat-specific ones added).
export interface AerTicketSSROption {
    Code: string;
    Weight?: string;
    Unit?: string;
    Description: string;
    Quantity?: string;
    Price: number;
    Currency: string;
    // If missing/empty, the SSR should be ignored per the vendor docs.
    ssr_id: string;
    applicable_pax: string[];
    // "Not Requested" until a booking confirms it (see Ticket Status API later).
    status: string;
    emd_number: string;
}

export interface AerTicketSeat {
    // null when no seat is present at that position.
    Code: string | null;
    Description?: string;
    isBooked: boolean;
    Price: number;
    // 1 = valid seat; -1 or null = walkway/unknown.
    seatType: number | null;
    info?: string;
    Currency: string;
    ssr_id?: string;
    applicable_pax?: string[];
    status?: string;
    emd_number?: string;
}

export interface AerTicketSeatRow {
    row: number;
    seats: AerTicketSeat[];
}

export interface AerTicketSeatSegment {
    seatmap: AerTicketSeatRow[];
    seat_data: {
        row: number;
        column: number;
    };
}

export interface AerTicketItinerarySSR {
    // Keyed by journey_segment (e.g. "DEL-DXB"). Always present; empty object ({})
    // when no options are available for that category.
    baggage: { [journeySegment: string]: AerTicketSSROption[] };
    meals: { [journeySegment: string]: AerTicketSSROption[] };
    seats: { [journeySegment: string]: AerTicketSeatSegment };
    special_services: { [journeySegment: string]: AerTicketSSROption[] };
    // Sub-segments with at least one SSR option, in itinerary order.
    ssr_segments: string[];
}

export interface FlightSSRResponse {
    session_id: string;
    search_details: AerTicketSearchDetails;
    itineraries: string[];
    // Dynamic keys, one per itinerary_key.
    [itineraryKey: string]: AerTicketItinerarySSR | string[] | AerTicketSearchDetails | string | undefined;
}

export interface GetSSRDetailsResponse {
    // {} when response_meta_data.session_break is true.
    flight_ssr_response: FlightSSRResponse | Record<string, never>;
    response_meta_data: AerTicketResponseMetaData;
    session_id: string;
}

// POST /flights/create-booking
export type AerTicketPaxType = "adults" | "child" | "infant";

// The selected seat, as echoed back from Get SSR Details plus a `selected: true` flag.
export interface AerTicketSelectedSeat extends AerTicketSeat {
    selected: boolean;
}

// One passenger's ancillary selections for a single journey_segment. Only include
// the keys actually selected — every field is optional per the vendor docs.
export interface AerTicketJourneySegmentSSRSelection {
    seats_ssr?: AerTicketSelectedSeat;
    baggage_ssr?: AerTicketSSROption;
    meals_ssr?: AerTicketSSROption;
    special_services?: AerTicketSSROption[];
}

export interface AerTicketPaxDetail {
    type: AerTicketPaxType;
    // Mr (adult male) / Mrs|Ms (adult female) / Master (child|infant male) / Miss (child|infant female).
    title: string;
    firstName: string;
    lastName: string;
    gender: "Male" | "Female";
    ffn?: string;
    // YYYY-MM-DDT00:00:00.000Z
    dob?: string;
    passport?: string;
    passport_issue_date?: string;
    passport_expiry?: string;
    passport_issue_country_code?: string;
    pan?: string;
    profile_id?: string;
    document_id?: string;
    doc_issue_date?: string;
    doc_exp_date?: string;
    nationality?: string;
    aii?: string;
    // Dynamic keys: itinerary_key -> { [journey_segment]: AerTicketJourneySegmentSSRSelection }.
    // Only present when the passenger selected an ancillary for that itinerary.
    [itineraryKey: string]: string | AerTicketPaxType | { [journeySegment: string]: AerTicketJourneySegmentSSRSelection } | undefined;
}

export interface AerTicketContact {
    phoneCode: string;
    phone: string;
    email: string;
}

export interface AerTicketBookingGstDetails {
    phoneCode?: string;
    phone?: string;
    email?: string;
    gstNumber?: string;
    name?: string;
    address?: string;
}

export interface CreateBookingRequest {
    session_id: string;
    segments: AerTicketSegmentSelection[];
    itineraries: string[];
    pax_details: AerTicketPaxDetail[];
    contact: AerTicketContact;
    // Empty object ({}) when not applicable.
    gstDetails?: AerTicketBookingGstDetails | Record<string, never>;
    is_reissue?: boolean;
    old_booking_id?: string;
    old_itinerary_id?: string;
}

export interface CreateBookingResponse {
    session_id: string;
    // Empty string on failure.
    booking_id: string;
    // FLT-XXXX-XXXX format; empty string on failure.
    display: string;
    response_meta_data: AerTicketResponseMetaData & {
        // Field name -> validation error message. Empty object on success.
        errors?: Record<string, string>;
    };
    status: boolean;
}

// POST /flights/purchase
export interface PurchaseTicketRequest {
    session_id: string;
    // Total booking amount as a string, e.g. "3267.00".
    amount: string;
    booking_id: string;
    payment_mode: "Wallet" | "razorpay";
    is_reissue?: boolean;
    old_booking_id?: string;
    old_itinerary_id?: string;
    // Only send when resuming a booking paused by Get Purchase Status' book_break — see
    // that operation's description for the full resume/decline flow.
    book_break?: boolean;
    book_proceed?: boolean;
}

export interface PurchaseTicketResponse {
    status: boolean;
    // @deprecated — being replaced by gateway_url; scheduled removal 2026-11-01.
    razorpay_url?: string;
    gateway_url?: string;
    payment_id?: string;
    response_meta_data: AerTicketResponseMetaData;
}

// POST /flights/purchase-status
export interface GetPurchaseStatusRequest {
    session_id: string;
    booking_id: string;
}

export interface AerTicketItineraryBookingStatus {
    // Enquiry | Ticketing-Initiated | Hold-Initiated | Ticketing-Failed | Hold-Failed
    // | Hold-Unavailable | Confirmed | On-Hold
    status: string;
    is_soft_fail: boolean;
}

// Fare/schedule-change/alert details that paused booking, only populated when
// book_break is true — see 10_GetPurchaseStatus' description for the full
// resume/decline flow. Left as a loose pass-through (like AerTicketAirValidations)
// since it's a rare edge case with a deeply nested, vendor-specific shape.
export type AerTicketBookBreakDetails = Record<string, any>;

export interface GetPurchaseStatusResponse {
    // success | failure | In-Progress
    status: string;
    info?: string;
    display_id?: string;
    is_soft_fail?: boolean;
    book_break?: boolean;
    book_break_details?: AerTicketBookBreakDetails;
    itineraries: string[];
    // Dynamic keys, one per itinerary_key.
    [itineraryKey: string]: AerTicketItineraryBookingStatus | string[] | string | boolean | AerTicketBookBreakDetails | undefined;
}

// POST /flights/ticket-status
export interface GetTicketStatusRequest {
    booking_id: string;
}

export interface AerTicketOrganizationDetails {
    support_email: string;
    support_phone: string;
    profile_img_url: string;
    profile_address: string;
    profile_name: string;
}

export interface AerTicketBookingDetail {
    airline_pnr: string;
    gds_pnr: string;
    date: string;
    // Already normalized by the vendor (Cancel-Ticket-Failed/Failed-Confirmed -> Confirmed;
    // Hold-Initiated/Ticketing-Initiated -> In-Progress; Failed-Rejected -> Rejected).
    status: string;
    is_soft_fail: boolean;
    error: string;
    warning: string;
    itinerary_id: string;
    is_reissue_available: boolean;
    cancel_available: boolean;
    postSSR_available: boolean;
    paxwise_cancel: boolean;
    // DD-MM-YYYY HH:MM, empty when not on hold.
    hold_valid_till: string;
    trip: string;
}

export interface AerTicketTicketFareBreakdown {
    tax: number;
    baseFare: number;
    passengerType: "adults" | "children" | "infants";
}

export interface AerTicketTicketFareDetail {
    fare_id: string;
    Discount: number;
    currency: string;
    currency_symbol?: string;
    fareType: string;
    fare_rule?: string;
    offeredFare: number;
    isRefundable: boolean;
    fareBreakdown: AerTicketTicketFareBreakdown[];
    publishedFare: number;
    default_baggage?: {
        CheckIn_Baggage: string;
        Cabin_Baggage: string;
    };
    supplier_fareType?: string;
    seats_price?: number;
    meals_price?: number;
    baggage_price?: number;
    special_service_price?: number;
}

export interface AerTicketTicketStatusFlightSegment {
    // Position of this leg within the trip's leg list (0 = first hop) — used as a
    // rough isConnect proxy (stop > 0), not a stop *count* like AerTicketFlightSegment.stop.
    stop: number;
    fare_class?: string;
    operating_carrier?: string | null;
    arrival: AerTicketAirportDetail;
    departure: AerTicketAirportDetail;
    cabinClass: string;
    airlineCode: string;
    airlineName: string;
    flightNumber: string;
    isRefundable?: boolean;
    equipmentType: string;
    fareBasisCode: string;
    seatsRemaining?: number;
    isChangeAllowed?: boolean;
    durationInMinutes: number;
}

export interface AerTicketTicketItinerarySnapshot {
    Discount: number;
    currency: string;
    offerFare: number;
    publishFare: number;
    segmentID: string;
    isLCC: boolean;
    CheckIn_Baggage?: string;
    Cabin_Baggage?: string;
    default_baggage?: { [tripKey: string]: AerTicketBaggageAllowance };
    flightSegments: { [tripKey: string]: AerTicketTicketStatusFlightSegment[] };
}

// A per-passenger SSR category map: journey_segment -> selected items, plus a fixed
// `journey` key listing which segment keys are present.
export interface AerTicketPaxSSRJourneyMap {
    journey: string[];
    [journeySegment: string]: AerTicketSSROption[] | AerTicketSeat[] | string[];
}

export interface AerTicketPaxItineraryDetail {
    baggage_ssr?: AerTicketPaxSSRJourneyMap;
    meals_ssr?: AerTicketPaxSSRJourneyMap;
    seats_ssr?: AerTicketPaxSSRJourneyMap;
    special_services?: AerTicketPaxSSRJourneyMap;
    supplier_ticket_id?: string;
    supplier_pax_id?: string;
    // "N/A" when not yet issued.
    supplier_ticket_number?: string;
    // null when nothing was ever requested; "Cancelled" when fully cancelled;
    // otherwise prefixed "CANCELLATION ..." (e.g. "CANCELLATION REQUESTED").
    cancellation_status?: string | null;
    cancellation_info?: string;
}

export interface AerTicketTicketPaxDetail {
    id: string;
    type: AerTicketPaxType;
    title: string;
    firstName: string;
    lastName: string;
    nationality?: string;
    gender: string;
    dob?: string;
    passport?: string;
    passport_expiry?: string;
    passport_issue_date?: string;
    passport_issue_country_code?: string;
    address_1?: string;
    address_2?: string;
    pan?: string;
    // Dynamic keys, one per itinerary_key — omitted from the index signature's type
    // union deliberately (see GetTicketStatusResponse) since it's only ever read via
    // an `as` cast in ticket-status.service.ts.
    [key: string]: any;
}

export interface AerTicketAccessLease {
    status: boolean;
    info: string;
}

// GetTicketStatusResponse mixes fixed top-level fields with one dynamic key per
// itinerary (holding AerTicketTicketItinerarySnapshot) — same pattern as
// FlightSearchDataResponse/FlightAirPricing, but with enough heterogeneous fixed
// fields that a precise index-signature union isn't worth it; dynamic itinerary
// keys are read via `as` casts in ticket-status.service.ts instead.
export interface GetTicketStatusResponse {
    // "success" on 201; the 404 error path returns {status: "failure"} only.
    status: string;
    session_id: string;
    booking_id: string;
    booked_at: string;
    display_id: string;
    search_details: AerTicketSearchDetails;
    organization_details: AerTicketOrganizationDetails;
    contact: AerTicketContact;
    // Keyed by itinerary_key.
    booking_details: { [itineraryKey: string]: AerTicketBookingDetail };
    // Keyed by itinerary_key.
    fareDetails: { [itineraryKey: string]: AerTicketTicketFareDetail };
    gst_details?: AerTicketBookingGstDetails;
    pax_details: AerTicketTicketPaxDetail[];
    itineraries: string[];
    // Marketing/branding assets (airline logos, ticket-copy banners) — deliberately
    // not modeled or surfaced in the normalized response; add if a consumer needs them.
    airlines?: Record<string, string>;
    access: AerTicketAccessLease;
    Adds?: { column: number; images: string[] };
    [itineraryKey: string]: any;
}

// POST /flights/cancellation-charges
export interface GetCancellationChargesRequest {
    booking_id: string;
    // The itinerary_id from Ticket Status' booking_details[<itineraryKey>].itinerary_id
    // (a UUID), not the itinerary_key string.
    itinerary_id: string;
    pax_ids: string[];
}

export interface GetCancellationChargesResponse {
    status: string;
    cancellation_charge: number;
    currency: string;
    refund_amount: number;
    info: string;
}

// POST /flights/cancel-ticket
export interface CancelTicketRequest {
    booking_id: string;
    itinerary_id: string;
    remarks: string;
    pax_ids: string[];
}

export interface CancelTicketResponse {
    // "success" by default; other values (e.g. a pending/rejected state) are
    // possible — see the operation description ("if status is apart from
    // CANCELLATION REJECTED, call Ticket Status for the latest state").
    status: string;
    info?: string;
}

// POST /flights/get-reissue-pax-info/
export interface GetReissuePaxInfoRequest {
    old_booking_id: string;
    old_itinerary_id: string;
    is_reissue: true;
}

export interface AerTicketReissuePassenger {
    pax_type: AerTicketPaxType;
    title: string;
    first_name: string;
    last_name: string;
    gender: string;
    // ISO date-time.
    dob: string;
    passport?: string;
    // YYYY-MM-DD (note: unlike Create Booking's pax_details, these two dates are
    // plain dates here, not full ISO date-times).
    passport_expiry?: string;
    passport_issue_date?: string;
    passport_issue_country_code?: string;
    is_lead_pax: boolean;
}

export interface GetReissuePaxInfoResponse {
    reissue_info: {
        pax_info: AerTicketReissuePassenger[];
        contact: AerTicketContact;
        gst_details?: AerTicketBookingGstDetails;
    };
}

// POST /flights/post-booking-ssr/fetch
export interface PostBookingSSRFetchRequest {
    booking_id: string;
    itinerary_id: string;
    pax_ids: string[];
}

// Post-booking SSR options have a different (leaner) shape than pre-booking
// AerTicketSSROption — no applicable_pax/emd_number, but an `ispostSSR` flag instead.
// Kept as its own type rather than reusing AerTicketSSROption to stay faithful to
// what the vendor actually returns here.
export interface AerTicketPostBookingSSROption {
    Code: string;
    Weight?: string;
    Unit?: string;
    Description: string;
    Quantity?: string;
    Price: number;
    Currency: string;
    ssr_id: string;
    status?: string;
    ispostSSR?: boolean;
}

export interface AerTicketPostBookingItinerarySSR {
    baggage: { [journeySegment: string]: AerTicketPostBookingSSROption[] };
    meals: { [journeySegment: string]: AerTicketPostBookingSSROption[] };
    // Seat catalogue shape is unchanged from pre-booking SSR.
    seats: { [journeySegment: string]: AerTicketSeatSegment };
    special_services: { [journeySegment: string]: AerTicketPostBookingSSROption[] };
    // Segments where that ancillary type can no longer be added (already booked/blocked).
    blockedBagSegs: string[];
    blockedMealSegs: string[];
    blockedSeatSegs: string[];
    blockedScSegs: string[];
}

export interface AerTicketPostBookingPax {
    pax_id: string;
    first_name: string;
    last_name: string;
    // Dynamic keys, one per itinerary_key.
    [itineraryKey: string]: string | AerTicketPostBookingItinerarySSR;
}

export interface PostBookingSSRFetchResponse {
    status: "success" | "failure";
    info: string;
    pax_ssr: AerTicketPostBookingPax[];
    // Field name -> validation error message. Empty object on success.
    errors?: Record<string, string>;
}

// POST /flights/post-booking-ssr/book
// Trimmed compared to the fetch response's options — status/ispostSSR are dropped,
// only the identifying/pricing fields plus ssr_id are echoed back.
export interface AerTicketPostBookingSelection {
    Code: string;
    Weight?: string;
    Unit?: string;
    Description: string;
    Quantity?: string;
    Price: number;
    Currency: string;
    ssr_id: string;
}

export interface AerTicketPostBookingSeatSelection extends AerTicketPostBookingSelection {
    isBooked?: boolean;
    seatType?: number | null;
    info?: string;
}

export interface AerTicketPostBookingItinerarySelection {
    // baggage/meals/seats: at most one option per journey_segment (single object,
    // not a list). special_services: a list — multiple per journey_segment allowed.
    baggage: { [journeySegment: string]: AerTicketPostBookingSelection };
    meals: { [journeySegment: string]: AerTicketPostBookingSelection };
    seats: { [journeySegment: string]: AerTicketPostBookingSeatSelection };
    special_services: { [journeySegment: string]: AerTicketPostBookingSelection[] };
}

export interface PostBookingSSRBookRequest {
    booking_id: string;
    itinerary_id: string;
    // pax_id -> itinerary_key -> selection. All four service-type keys must be
    // present per itinerary even when empty (use {} for none selected).
    pax_ssr: {
        [paxId: string]: {
            [itineraryKey: string]: AerTicketPostBookingItinerarySelection;
        };
    };
}

export interface PostBookingSSRBookResponse {
    // "success" can still mean the supplier marked it Pending — check `info` and
    // poll Ticket Status for the final state.
    status: "success" | "failure";
    info: string;
    errors?: Record<string, string>;
}
