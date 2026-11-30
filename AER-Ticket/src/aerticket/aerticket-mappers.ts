// Shared AerTicket vendor-shape -> normalized-contract mapping helpers, reused by
// any feature service that receives AerTicketFlightSegment data (search, pricing,
// and — later — SSR/booking read-backs).

import { AerTicketCabinClass, AerTicketFlightSegment, AerTicketSeat, AerTicketSelectedSeat, AerTicketSSROption } from "./aerticket-types";
import { AirportDetail, AirSegment } from "../interfaces/search.interface";
import { CabinClass, ReissueFields } from "../interfaces/common.interface";
import { Seat, SSROption } from "../interfaces/ssr.interface";

// Only forward is_reissue/old_booking_id/old_itinerary_id to AerTicket when
// isReissue is actually true — the vendor docs say these fields "must be included
// in the request payload only when the request is for a reissue." Shared by
// search/pricing/create-booking/purchase, the four request builders that accept
// ReissueFields per the vendor's Reissue workflow.
export function buildReissueFields(request: ReissueFields): { is_reissue?: true; old_booking_id?: string; old_itinerary_id?: string } {
    if (!request.isReissue) return {};
    return {
        is_reissue: true,
        old_booking_id: request.oldBookingId,
        old_itinerary_id: request.oldItineraryId,
    };
}

export const CABIN_CLASS_TO_VENDOR: Record<Exclude<CabinClass, "">, AerTicketCabinClass> = {
    Economy: "Economy",
    Business: "Business Class",
    PremiumEconomy: "Premium Economy",
    First: "First Class",
};

const CABIN_CLASS_FROM_VENDOR: Record<string, CabinClass> = {
    ECONOMY: "Economy",
    "BUSINESS CLASS": "Business",
    "PREMIUM ECONOMY": "PremiumEconomy",
    "FIRST CLASS": "First",
};

export function mapCabinClassFromVendor(vendorCabinClass: string): CabinClass {
    return CABIN_CLASS_FROM_VENDOR[vendorCabinClass?.toUpperCase?.()] || "";
}

export function mapAirport(airport: AerTicketFlightSegment["departure"] | AerTicketFlightSegment["arrival"]): AirportDetail {
    const datetime = airport.departureDatetime || airport.arrivalDatetime || "";
    const [date, time] = datetime.split("T");
    return {
        code: airport.airportCode,
        date: date || "",
        time: time || "",
        name: airport.airportName,
        terminal: airport.terminal,
        cityCode: "",
        cityName: airport.city,
        countryCode: airport.countryCode,
        countryName: airport.country,
    };
}

export function mapFlightSegment(segment: AerTicketFlightSegment, tripKey: string, segmentID: string): AirSegment {
    return {
        airlineCode: segment.airlineCode,
        airlineName: segment.airlineName,
        fltNum: segment.flightNumber,
        classofService: segment.cabin || segment.fare_class || "",
        cabinClass: mapCabinClassFromVendor(segment.cabinClass),
        departure: mapAirport(segment.departure),
        arrival: mapAirport(segment.arrival),
        operatingCarrier: { code: segment.operating_carrier || segment.airlineCode },
        flyingTime: String(segment.durationInMinutes),
        travelTime: String(segment.durationInMinutes),
        equipType: segment.equipmentType,
        group: tripKey,
        baggageInfo: "",
        handBaggage: "",
        productClass: segment.cabin || "",
        noSeats: segment.seatsRemaining,
        fareBasisCode: segment.fareBasisCode,
        isConnect: segment.stop > 0,
        key: segmentID,
    };
}

// Maps a { [tripKey]: AerTicketFlightSegment[] } bundle (shared by search's
// AerTicketFlightOption and pricing's AerTicketPricingItineraryFlight) into a flat
// AirSegment[], attaching each trip's default baggage allowance.
export function mapFlightSegments(
    flightSegments: { [tripKey: string]: AerTicketFlightSegment[] },
    defaultBaggage: { [tripKey: string]: { checkInBag: string; cabinBag: string } } | undefined,
    segmentID: string
): AirSegment[] {
    return Object.keys(flightSegments).flatMap((tripKey) => {
        const baggage = defaultBaggage?.[tripKey];
        return flightSegments[tripKey].map((segment) => {
            const mapped = mapFlightSegment(segment, tripKey, segmentID);
            mapped.baggageInfo = baggage?.checkInBag || "";
            mapped.handBaggage = baggage?.cabinBag || "";
            return mapped;
        });
    });
}

// SSR option / seat mapping, shared between src/services/ssr (vendor -> normalized,
// for display) and src/services/booking (normalized -> vendor, to echo the selected
// SSR back in Create Booking — see the "SSR notes" section in CLAUDE.md for why SSR
// options are normalized field-by-field rather than passed through raw).
export function mapSSROption(option: AerTicketSSROption): SSROption {
    return {
        code: option.Code,
        weight: option.Weight,
        unit: option.Unit,
        description: option.Description,
        quantity: option.Quantity,
        price: option.Price,
        currency: option.Currency,
        ssrId: option.ssr_id,
        applicablePax: option.applicable_pax || [],
        status: option.status,
        emdNumber: option.emd_number,
    };
}

export function mapSSROptionToVendor(option: SSROption): AerTicketSSROption {
    return {
        Code: option.code,
        Weight: option.weight,
        Unit: option.unit,
        Description: option.description,
        Quantity: option.quantity,
        Price: option.price,
        Currency: option.currency,
        ssr_id: option.ssrId,
        applicable_pax: option.applicablePax || [],
        status: option.status,
        emd_number: option.emdNumber,
    };
}

export function mapSeat(seat: AerTicketSeat): Seat {
    return {
        code: seat.Code,
        description: seat.Description,
        isBooked: !!seat.isBooked,
        price: seat.Price,
        seatType: seat.seatType,
        info: seat.info,
        currency: seat.Currency,
        ssrId: seat.ssr_id,
        applicablePax: seat.applicable_pax,
        status: seat.status,
        emdNumber: seat.emd_number,
    };
}

// Create Booking requires the selected seat's raw object plus `selected: true`.
export function mapSeatToVendor(seat: Seat): AerTicketSelectedSeat {
    return {
        Code: seat.code,
        Description: seat.description,
        isBooked: !!seat.isBooked,
        Price: seat.price,
        seatType: seat.seatType,
        info: seat.info,
        Currency: seat.currency,
        ssr_id: seat.ssrId,
        applicable_pax: seat.applicablePax,
        status: seat.status,
        emd_number: seat.emdNumber,
        selected: true,
    };
}
