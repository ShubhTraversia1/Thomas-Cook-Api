import { CabinClass, ReissueFields, SystemDetails } from "./common.interface";

export interface Sector {
    origin: string;
    destination: string;
    // DD-MM-YYYY
    departureDate: string;
    // Matches the per-sector cabinClass every other vendor microservice receives
    // from API-Gateway's ISearchRQ. AerTicket's vendor API only accepts one
    // cabin_class for the whole search, so sectors[0].cabinClass is used — see
    // resolveCabinClass() in search.service.ts.
    cabinClass?: CabinClass;
}

export interface PaxDetail {
    adults: number;
    children: number;
    infants: number;
}

// AerTicket's flight-search API takes a single cabin_class, fare_type, and
// is_direct_flight flag for the whole search. cabinClass/isDirectFlight are
// resolved internally from fields API-Gateway already sends to every vendor
// (sectors[].cabinClass, maxStops) — see resolveCabinClass()/resolveIsDirectFlight()
// in search.service.ts, mirroring Tbo-Services' build-air-search-rq.ts#stopFlags.
// fareType has no equivalent anywhere upstream (AerTicket-only concept, must match
// an `internal_name` from GET /flights/fare-types for this agency) and is still a
// genuine open gap — see CLAUDE.md.
export interface SearchRequest extends SystemDetails, ReissueFields {
    sectors: Sector[];
    paxDetail: PaxDetail;
    // Optional override — defaults to sectors[0].cabinClass, then "Economy".
    cabinClass?: CabinClass;
    fareType: string;
    // Optional override — defaults to maxStops === 0.
    isDirectFlight?: boolean;
    maxStops?: number;
    // Round Trip / Multi City only — combine legs into a single itinerary.
    combinational?: boolean;
}

export interface SearchResponse {
    uniqueKey: string;
    traceId: string;
    journey: Journey[];
}

export interface Journey {
    journeyKey: string;
    origin: string;
    destination: string;
    itinerary: Itinerary[];
}

export interface Itinerary {
    uid: string;
    indexNumber: number;
    baseFare: number;
    taxes: number;
    totalPrice: number;
    currency: string;
    provider: string;
    promoCodeType: string;
    valCarrier: string;
    fareFamily: string;
    airSegments: AirSegment[];
    priceBreakup: PriceBreakup[];
    freeSeat: boolean;
    freeMeal: boolean;
    carbonEmission: string;
    refundableFare: string;
    fareType: string;
    promotionalCode: string;
    // AerTicket's segmentID for this flight+fare option — required by
    // GetFareDetails/GetFareRule/CreateBooking in later steps of the flow.
    key: string;
    hostTokens: any[];
    // AerTicket's session_id for the search that produced this itinerary — expires
    // 15 minutes after the Flight Search call; must be replayed on every subsequent
    // call in the booking flow.
    sessionKey: string;
    inPolicy: boolean;
    isRecommended: boolean;
}

export interface AirSegment {
    airlineCode: string;
    airlineName: string;
    fltNum: string;
    classofService: string;
    cabinClass: CabinClass;
    departure: AirportDetail;
    arrival: AirportDetail;
    operatingCarrier: OperatingCarrier;
    flyingTime: string;
    travelTime: string;
    equipType: string;
    // AerTicket trip_key this segment belongs to (== itinerary key for a single-leg
    // trip; distinct per leg for combinational Round Trip/Multi City).
    group: string;
    baggageInfo: string;
    handBaggage: string;
    productClass: string;
    noSeats: number;
    fareBasisCode: string;
    isConnect: boolean;
    key: string;
}

export interface AirportDetail {
    code: string;
    date: string;
    time: string;
    name: string;
    terminal: string;
    cityCode: string;
    cityName: string;
    countryCode: string;
    countryName: string;
}

export interface OperatingCarrier {
    code: string;
}

export interface PriceBreakup {
    passengerType: string;
    noOfPassenger: number;
    baseFare: number;
    tax: number;
    taxBreakup: TaxBreakup[];
    key: string;
}

export interface TaxBreakup {
    taxType: string;
    amount: number;
}
