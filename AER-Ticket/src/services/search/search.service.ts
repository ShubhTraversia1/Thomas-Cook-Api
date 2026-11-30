import { randomUUID } from "crypto";

import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { CABIN_CLASS_TO_VENDOR, buildReissueFields, mapFlightSegments } from "../../aerticket/aerticket-mappers";
import {
    AerTicketFlightOption,
    AerTicketJourneyType,
    FlightSearchDataRequest,
    FlightSearchDataResponse,
    StartFlightSearchRequest,
    StartFlightSearchResponse,
} from "../../aerticket/aerticket-types";
import { Itinerary, Journey, SearchRequest, SearchResponse } from "../../interfaces/search.interface";
import { CabinClass, TypeOfTrip } from "../../interfaces/common.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";
import CustomError from "../../utils/CustomError";

const JOURNEY_TYPE_MAP: Record<TypeOfTrip, AerTicketJourneyType> = {
    ONEWAY: "One Way",
    ROUNDTRIP: "Round Trip",
    MULTICITY: "Multi City",
};

// AerTicket's vendor API takes one cabin_class for the whole search. API-Gateway
// (like every other vendor) only sends cabinClass per-sector, never top-level — so
// fall back to the first sector's value, then "Economy", matching how
// Tbo-Services#cabinToTboCode defaults an unspecified cabin to Economy.
function resolveCabinClass(request: SearchRequest): CabinClass {
    return request.cabinClass || request.sectors[0]?.cabinClass || "Economy";
}

// API-Gateway's ISearchRQ has no isDirectFlight flag for any vendor — only
// maxStops. Derive it the same way Tbo-Services' build-air-search-rq.ts#stopFlags
// does for its DirectFlight field.
function resolveIsDirectFlight(request: SearchRequest): boolean {
    if (typeof request.isDirectFlight === "boolean") return request.isDirectFlight;
    return (request.maxStops ?? 3) === 0;
}

function buildStartFlightSearchRequest(request: SearchRequest): StartFlightSearchRequest {
    const includeAirlines = request.vendorList[0]?.includeAirlines || [];
    return {
        flight_type: request.travelType,
        journey_type: JOURNEY_TYPE_MAP[request.typeOfTrip],
        journey_details: request.sectors.map((sector) => ({
            source_city: sector.origin,
            destination_city: sector.destination,
            travel_date: sector.departureDate,
        })),
        passenger_details: {
            adults: Number(request.paxDetail.adults) || 0,
            children: Number(request.paxDetail.children) || 0,
            infants: Number(request.paxDetail.infants) || 0,
        },
        cabin_class: CABIN_CLASS_TO_VENDOR[resolveCabinClass(request) as Exclude<CabinClass, "">] || "Economy",
        fare_type: request.fareType,
        preffered_airline: includeAirlines,
        is_direct_flight: resolveIsDirectFlight(request),
        combinational: !!request.combinational,
        ...buildReissueFields(request),
    };
}

async function pollFlightSearchData(
    config: Awaited<ReturnType<typeof getConfig>>,
    accessToken: string,
    sessionId: string,
    headers: Record<string, string>
): Promise<FlightSearchDataResponse> {
    const body: FlightSearchDataRequest = { session_id: sessionId };

    for (let attempt = 1; attempt <= DEFAULTS.SEARCH_POLL_MAX_ATTEMPTS; attempt++) {
        const response = await postAerTicket<FlightSearchDataResponse>(
            config, config.endpoints.getFlightSearchData, body, accessToken, headers
        );
        saveLogInFile(`flight-search-data-attempt-${attempt}.json`, response as any);

        if (response.response_meta_data?.session_break) {
            throw new CustomError(
                response.response_meta_data.info || "AerTicket session expired during search",
                510
            );
        }
        if (response.flight_search_response?.search_metadata?.is_complete) return response;

        logger.info(`AerTicket search not complete yet (attempt ${attempt}/${DEFAULTS.SEARCH_POLL_MAX_ATTEMPTS}), polling again`);
        await new Promise((resolve) => setTimeout(resolve, DEFAULTS.SEARCH_POLL_INTERVAL_MS));
    }

    throw new CustomError("AerTicket search did not complete within the polling window", 504);
}

function mapFlightOptionToItinerary(option: AerTicketFlightOption, request: SearchRequest, sessionId: string): Itinerary {
    const airSegments = mapFlightSegments(option.flightSegments, option.default_baggage, option.segmentID);

    return {
        uid: randomUUID(),
        indexNumber: 0,
        baseFare: option.offerFare - option.Tax,
        taxes: option.Tax,
        totalPrice: option.offerFare,
        currency: option.currency,
        provider: DEFAULTS.SUPPLIER_CODE,
        promoCodeType: "",
        valCarrier: airSegments[0]?.airlineCode || "",
        fareFamily: "",
        airSegments,
        // Per-passenger fare breakup isn't available from the search step — AerTicket
        // returns it from GetFareDetails (03), called once a fare is selected.
        priceBreakup: [],
        freeSeat: false,
        freeMeal: false,
        carbonEmission: "",
        refundableFare: option.isRefundable ? "Refundable" : "Non-Refundable",
        fareType: request.fareType,
        promotionalCode: "",
        key: option.segmentID,
        hostTokens: [],
        sessionKey: sessionId,
        inPolicy: false,
        isRecommended: false,
    };
}

function buildJourneys(flightSearchResponse: FlightSearchDataResponse["flight_search_response"], request: SearchRequest, sessionId: string): Journey[] {
    return flightSearchResponse.itineraries.map((itineraryKey) => {
        const flightOptions = (flightSearchResponse[itineraryKey] as AerTicketFlightOption[]) || [];
        const itinerary = flightOptions.map((option, idx) => {
            const mapped = mapFlightOptionToItinerary(option, request, sessionId);
            mapped.indexNumber = idx;
            return mapped;
        });
        const allSegments = itinerary.flatMap((entry) => entry.airSegments);
        return {
            journeyKey: itineraryKey,
            origin: allSegments[0]?.departure.code || "",
            destination: allSegments[allSegments.length - 1]?.arrival.code || "",
            itinerary,
        };
    });
}

class SearchService {
    static async handleFlightSearch(request: SearchRequest): Promise<SearchResponse> {
        const traceId = request.traceId || randomUUID();
        const uniqueKey = request.uniqueKey || randomUUID();

        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId, uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;
        let journeyList: Journey[] = [];

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "");

            const startRequest = buildStartFlightSearchRequest(request);
            vendorRequest = { startFlightSearch: startRequest };
            saveLogInFile("start-flight-search-request.json", startRequest as any);

            logger.info("Hit AerTicket Start Flight Search");
            const startResponse = await postAerTicket<StartFlightSearchResponse>(
                config, config.endpoints.startFlightSearch, startRequest, accessToken, headers
            );
            saveLogInFile("start-flight-search-response.json", startResponse as any);

            if (startResponse.status !== "success" || !startResponse.session_id) {
                throw new CustomError(startResponse.info || "AerTicket did not return a search session", 510, startResponse);
            }

            logger.info(`AerTicket session created: ${startResponse.session_id}`);
            const searchDataResponse = await pollFlightSearchData(config, accessToken, startResponse.session_id, headers);
            vendorResponse = searchDataResponse;

            journeyList = buildJourneys(searchDataResponse.flight_search_response, request, startResponse.session_id);
            saveLogInFile("journey.json", journeyList as any);
        } catch (error: any) {
            logger.error(`Error in AerTicket Search Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey,
                traceId,
                serviceName: "search",
                systemName: config.endpoints.startFlightSearch,
                systemEntity: request?.systemEntity || "",
                vendorCode: DEFAULTS.SUPPLIER_CODE,
                vendorRequest,
                requestDateTimeStamp: new Date(),
                vendorResponse,
                responseDateTimeStamp: new Date(),
                status: vendorResponse?.error ? "failure" : "success",
            });
        }

        return {
            uniqueKey,
            traceId,
            journey: journeyList,
        };
    }
}

export default SearchService;
