import { randomUUID } from "crypto";

import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { mapAirport, mapCabinClassFromVendor, mapSSROption, mapSeat } from "../../aerticket/aerticket-mappers";
import {
    AerTicketBookingDetail,
    AerTicketPaxItineraryDetail,
    AerTicketSSROption,
    AerTicketSeat,
    AerTicketTicketFareDetail,
    AerTicketTicketItinerarySnapshot,
    AerTicketTicketPaxDetail,
    AerTicketTicketStatusFlightSegment,
    GetTicketStatusRequest,
    GetTicketStatusResponse,
} from "../../aerticket/aerticket-types";
import { AirSegment, Journey } from "../../interfaces/search.interface";
import {
    BookingDetail,
    OrganizationDetails,
    PaxItineraryDetail,
    PaxJourneySSR,
    TicketFareDetail,
    TicketPassenger,
    TicketStatusRequest,
    TicketStatusResponse,
} from "../../interfaces/ticket-status.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";
import CustomError from "../../utils/CustomError";

function mapTicketStatusFlightSegment(segment: AerTicketTicketStatusFlightSegment, tripKey: string, segmentID: string): AirSegment {
    return {
        airlineCode: segment.airlineCode,
        airlineName: segment.airlineName,
        fltNum: segment.flightNumber,
        classofService: segment.fare_class || "",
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
        productClass: segment.fare_class || "",
        noSeats: segment.seatsRemaining || 0,
        fareBasisCode: segment.fareBasisCode,
        // `stop` here is the leg's position within the trip (0 = first hop), not a
        // stop count — position > 0 means this leg continues an earlier connection.
        isConnect: segment.stop > 0,
        key: segmentID,
    };
}

function buildJourneys(response: GetTicketStatusResponse): Journey[] {
    return response.itineraries.map((itineraryKey) => {
        const snapshot = response[itineraryKey] as AerTicketTicketItinerarySnapshot | undefined;
        const airSegments: AirSegment[] = [];
        for (const [tripKey, segments] of Object.entries(snapshot?.flightSegments || {})) {
            const baggage = snapshot?.default_baggage?.[tripKey];
            for (const segment of segments) {
                const mapped = mapTicketStatusFlightSegment(segment, tripKey, snapshot?.segmentID || "");
                mapped.baggageInfo = baggage?.checkInBag || snapshot?.CheckIn_Baggage || "";
                mapped.handBaggage = baggage?.cabinBag || snapshot?.Cabin_Baggage || "";
                airSegments.push(mapped);
            }
        }

        const fare = response.fareDetails?.[itineraryKey];
        const totalTax = (fare?.fareBreakdown || []).reduce((sum, breakdown) => sum + breakdown.tax, 0);

        return {
            journeyKey: itineraryKey,
            origin: airSegments[0]?.departure.code || "",
            destination: airSegments[airSegments.length - 1]?.arrival.code || "",
            itinerary: [{
                uid: randomUUID(),
                indexNumber: 0,
                baseFare: (snapshot?.offerFare || 0) - totalTax,
                taxes: totalTax,
                totalPrice: snapshot?.offerFare || 0,
                currency: snapshot?.currency || fare?.currency || "",
                provider: DEFAULTS.SUPPLIER_CODE,
                promoCodeType: "",
                valCarrier: airSegments[0]?.airlineCode || "",
                fareFamily: "",
                airSegments,
                priceBreakup: (fare?.fareBreakdown || []).map((breakdown) => ({
                    passengerType: breakdown.passengerType,
                    noOfPassenger: 0,
                    baseFare: breakdown.baseFare,
                    tax: breakdown.tax,
                    taxBreakup: [],
                    key: fare?.fare_id || "",
                })),
                freeSeat: false,
                freeMeal: false,
                carbonEmission: "",
                refundableFare: fare?.isRefundable ? "Refundable" : "Non-Refundable",
                fareType: fare?.fareType || "",
                promotionalCode: "",
                key: fare?.fare_id || snapshot?.segmentID || "",
                hostTokens: [],
                sessionKey: response.session_id,
                inPolicy: false,
                isRecommended: false,
            }],
        };
    });
}

function mapBookingDetails(bookingDetails: GetTicketStatusResponse["booking_details"]): BookingDetail[] {
    return Object.entries(bookingDetails || {}).map(([itineraryKey, detail]: [string, AerTicketBookingDetail]) => ({
        itineraryKey,
        airlinePnr: detail.airline_pnr,
        gdsPnr: detail.gds_pnr,
        date: detail.date,
        status: detail.status,
        isSoftFail: !!detail.is_soft_fail,
        error: detail.error,
        warning: detail.warning,
        itineraryId: detail.itinerary_id,
        isReissueAvailable: !!detail.is_reissue_available,
        cancelAvailable: !!detail.cancel_available,
        postSSRAvailable: !!detail.postSSR_available,
        paxwiseCancel: !!detail.paxwise_cancel,
        holdValidTill: detail.hold_valid_till,
        trip: detail.trip,
    }));
}

function mapFareDetails(fareDetails: GetTicketStatusResponse["fareDetails"]): TicketFareDetail[] {
    return Object.entries(fareDetails || {}).map(([itineraryKey, fare]: [string, AerTicketTicketFareDetail]) => ({
        itineraryKey,
        fareId: fare.fare_id,
        discount: fare.Discount,
        currency: fare.currency,
        currencySymbol: fare.currency_symbol || "",
        fareType: fare.fareType,
        supplierFareType: fare.supplier_fareType || "",
        fareRule: fare.fare_rule || "",
        offeredFare: fare.offeredFare,
        publishedFare: fare.publishedFare,
        isRefundable: fare.isRefundable,
        fareBreakdown: (fare.fareBreakdown || []).map((breakdown) => ({
            passengerType: breakdown.passengerType,
            baseFare: breakdown.baseFare,
            tax: breakdown.tax,
        })),
        checkInBaggage: fare.default_baggage?.CheckIn_Baggage || "",
        cabinBaggage: fare.default_baggage?.Cabin_Baggage || "",
        seatsPrice: fare.seats_price || 0,
        mealsPrice: fare.meals_price || 0,
        baggagePrice: fare.baggage_price || 0,
        specialServicePrice: fare.special_service_price || 0,
    }));
}

// Merges the four independently-keyed SSR category maps (baggage_ssr/meals_ssr/
// seats_ssr/special_services) into one PaxJourneySSR[] keyed by journey_segment.
function mapPaxItinerarySSR(detail: AerTicketPaxItineraryDetail): PaxJourneySSR[] {
    const byJourneySegment = new Map<string, PaxJourneySSR>();
    const ensure = (journeySegment: string): PaxJourneySSR => {
        let entry = byJourneySegment.get(journeySegment);
        if (!entry) {
            entry = { journeySegment, baggage: [], meals: [], seats: [], specialServices: [] };
            byJourneySegment.set(journeySegment, entry);
        }
        return entry;
    };

    for (const journeySegment of detail.baggage_ssr?.journey || []) {
        ensure(journeySegment).baggage = ((detail.baggage_ssr?.[journeySegment] as AerTicketSSROption[]) || []).map(mapSSROption);
    }
    for (const journeySegment of detail.meals_ssr?.journey || []) {
        ensure(journeySegment).meals = ((detail.meals_ssr?.[journeySegment] as AerTicketSSROption[]) || []).map(mapSSROption);
    }
    for (const journeySegment of detail.seats_ssr?.journey || []) {
        ensure(journeySegment).seats = ((detail.seats_ssr?.[journeySegment] as AerTicketSeat[]) || []).map(mapSeat);
    }
    for (const journeySegment of detail.special_services?.journey || []) {
        ensure(journeySegment).specialServices = ((detail.special_services?.[journeySegment] as AerTicketSSROption[]) || []).map(mapSSROption);
    }
    return Array.from(byJourneySegment.values());
}

function mapPassengers(paxDetails: AerTicketTicketPaxDetail[], itineraryKeys: string[]): TicketPassenger[] {
    return (paxDetails || []).map((pax) => {
        const itineraries: PaxItineraryDetail[] = itineraryKeys
            .filter((itineraryKey) => pax[itineraryKey])
            .map((itineraryKey) => {
                const detail = pax[itineraryKey] as AerTicketPaxItineraryDetail;
                return {
                    itineraryKey,
                    ssr: mapPaxItinerarySSR(detail),
                    supplierTicketId: detail.supplier_ticket_id || "",
                    supplierPaxId: detail.supplier_pax_id || "",
                    supplierTicketNumber: detail.supplier_ticket_number || "",
                    cancellationStatus: detail.cancellation_status ?? null,
                    cancellationInfo: detail.cancellation_info || "",
                };
            });

        return {
            id: pax.id,
            type: pax.type,
            title: pax.title,
            firstName: pax.firstName,
            lastName: pax.lastName,
            nationality: pax.nationality || "",
            gender: pax.gender,
            dob: pax.dob || "",
            passport: pax.passport || "",
            passportExpiry: pax.passport_expiry || "",
            passportIssueDate: pax.passport_issue_date || "",
            passportIssueCountryCode: pax.passport_issue_country_code || "",
            address1: pax.address_1 || "",
            address2: pax.address_2 || "",
            pan: pax.pan || "",
            itineraries,
        };
    });
}

function mapOrganizationDetails(org: GetTicketStatusResponse["organization_details"]): OrganizationDetails {
    return {
        supportEmail: org.support_email,
        supportPhone: org.support_phone,
        profileImgUrl: org.profile_img_url,
        profileAddress: org.profile_address,
        profileName: org.profile_name,
    };
}

class TicketStatusService {
    static async getTicketStatus(request: TicketStatusRequest, timeoutMs?: number): Promise<TicketStatusResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "", timeoutMs);

            const statusRequest: GetTicketStatusRequest = { booking_id: request.bookingId };
            vendorRequest = statusRequest;
            saveLogInFile("get-ticket-status-request.json", statusRequest as any);

            logger.info("Hit AerTicket Get Ticket Status");
            const response = await postAerTicket<GetTicketStatusResponse>(
                config, config.endpoints.getTicketStatus, statusRequest, accessToken, headers, timeoutMs
            );
            vendorResponse = response;
            saveLogInFile("get-ticket-status-response.json", response as any);

            if (response.status !== "success") {
                throw new CustomError("AerTicket booking could not be resolved", 404, response);
            }

            const journeyList = buildJourneys(response);
            saveLogInFile("ticket-status-journey.json", journeyList as any);

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                status: response.status,
                sessionId: response.session_id,
                bookingId: response.booking_id,
                bookedAt: response.booked_at,
                displayId: response.display_id,
                organizationDetails: mapOrganizationDetails(response.organization_details),
                contact: response.contact,
                gstDetails: response.gst_details || null,
                bookingDetails: mapBookingDetails(response.booking_details),
                fareDetails: mapFareDetails(response.fareDetails),
                passengers: mapPassengers(response.pax_details, response.itineraries),
                journey: journeyList,
                access: response.access,
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Ticket Status Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "ticket_status",
                systemName: config.endpoints.getTicketStatus,
                systemEntity: request?.systemEntity || "",
                vendorCode: DEFAULTS.SUPPLIER_CODE,
                vendorRequest,
                requestDateTimeStamp: new Date(),
                vendorResponse,
                responseDateTimeStamp: new Date(),
                status: vendorResponse?.error ? "failure" : "success",
            });
        }
    }
}

export default TicketStatusService;
