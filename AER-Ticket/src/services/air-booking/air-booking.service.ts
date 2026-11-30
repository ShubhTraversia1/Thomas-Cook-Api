import { randomUUID } from "crypto";

import { DEFAULTS, getConfig } from "../../configs/config";
import CreateBookingService from "../create-booking/create-booking.service";
import PurchaseService from "../purchase/purchase.service";
import PurchaseStatusService from "../purchase-status/purchase-status.service";
import TicketStatusService from "../ticket-status/ticket-status.service";
import {
    AirBookingJourney,
    AirBookingRequest,
    GatewayGstDetails,
    GatewayTraveller,
} from "../../interfaces/air-booking.interface";
import { CreateBookingRequest, ContactDetails, Passenger, PaxType, BookingGstDetails } from "../../interfaces/booking.interface";
import { SegmentSelection } from "../../interfaces/pricing.interface";
import { SystemDetails } from "../../interfaces/common.interface";
import { TicketPassenger, TicketStatusResponse } from "../../interfaces/ticket-status.interface";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";
import CustomError from "../../utils/CustomError";

function systemDetailsFrom(request: AirBookingRequest): SystemDetails {
    return {
        typeOfTrip: request.typeOfTrip,
        credentialType: request.credentialType,
        travelType: request.travelType,
        systemEntity: request.systemEntity,
        systemName: request.systemName,
        corpCode: request.corpCode,
        requestorCode: request.requestorCode,
        empCode: request.empCode,
        uniqueKey: request.uniqueKey,
        traceId: request.traceId,
        vendorList: request.vendorList,
    };
}

function mapPaxType(gatewayType: string): PaxType {
    const type = (gatewayType || "").toUpperCase();
    if (type === "CHD") return "child";
    if (type === "INF") return "infant";
    return "adults";
}

function mapGender(gatewayGender: string | undefined): "Male" | "Female" {
    return (gatewayGender || "").toUpperCase().startsWith("F") ? "Female" : "Male";
}

// Only YYYY-MM-DD matters to create-booking.service.ts#toVendorDate — trims any
// time/offset the gateway might send.
function trimDate(date: string | undefined): string | undefined {
    return date ? date.slice(0, 10) : undefined;
}

function mapGatewayTraveller(traveller: GatewayTraveller): Passenger {
    return {
        type: mapPaxType(traveller.type),
        title: traveller.title,
        firstName: traveller.firstName,
        lastName: traveller.lastName,
        gender: mapGender(traveller.gender),
        dob: trimDate(traveller.dob),
        passport: traveller.passportDetails?.number,
        passportExpiry: trimDate(traveller.passportDetails?.expiryDate),
        passportIssueCountryCode: traveller.passportDetails?.issuingCountry,
        nationality: traveller.nationality,
        ffn: traveller.frequentFlyer?.[0]?.ffNumber,
        // Passed straight through to CreateBookingService's mapPassengerToVendor,
        // which already knows how to convert Seat/SSROption objects into the
        // vendor's exact payload — see GatewayTraveller.selectedSSR doc comment.
        selectedSSR: traveller.selectedSSR,
    };
}

// AerTicket's Create Booking takes ONE booking-level contact, unlike the gateway's
// per-traveller contactDetails — the lead adult's contact is used, matching how
// most GDS integrations derive a single booking contact from the traveller list.
function buildContact(travellers: GatewayTraveller[]): ContactDetails {
    const lead = travellers.find((t) => (t.type || "").toUpperCase() === "ADT") || travellers[0];
    const contactDetails = lead?.contactDetails;
    return {
        phoneCode: contactDetails?.isdCode || "",
        phone: contactDetails?.mobile || contactDetails?.phone || "",
        email: contactDetails?.email || "",
    };
}

function mapGstDetails(gst: GatewayGstDetails | null | undefined): BookingGstDetails | undefined {
    if (!gst) return undefined;
    return {
        name: gst.fullName,
        email: gst.emailAddress,
        phone: gst.workPhone || gst.homePhone,
        gstNumber: gst.gstNumber,
        address: [gst.addressLine1, gst.addressLine2].filter(Boolean).join(", ") || undefined,
    };
}

function buildSegments(journeys: AirBookingJourney[]): SegmentSelection[] {
    return journeys.flatMap((journey) =>
        journey.itinerary.map((itinerary) => ({
            segmentId: itinerary.airSegments?.[0]?.key || itinerary.key,
            fareId: itinerary.key,
        }))
    );
}

function totalAmount(journeys: AirBookingJourney[]): string {
    const total = journeys.reduce(
        (sum, journey) => sum + journey.itinerary.reduce((itSum, itinerary) => itSum + (Number(itinerary.totalPrice) || 0), 0),
        0
    );
    return total.toFixed(2);
}

// AerTicket booking status strings (e.g. "Confirmed", "Ticketing-Failed",
// "On-Hold") aren't formally enumerated anywhere this service has visibility into
// (see PurchaseStatusResponse/BookingDetail.status doc comments) — this maps by
// keyword the same way sibling status fields are interpreted elsewhere in this
// service (see PurchaseStatusResponse.status usage below), matching the vocabulary
// API-Gateway/Amadeus-SOAP-Services already use for `status.pnrStatus`
// ("Confirm"/"Hold"/"Pending"/"Failed" — see Amadeus-SOAP-Services'
// commonBookingResponce.ts) so the gateway's existing merge/display logic doesn't
// need AER-specific handling.
function mapPnrStatus(status: string | undefined): "Confirm" | "Hold" | "Pending" | "Failed" {
    const s = (status || "").toLowerCase();
    if (s.includes("fail")) return "Failed";
    if (s.includes("hold")) return "Hold";
    if (s.includes("confirm") || s.includes("success")) return "Confirm";
    return "Pending";
}

function mapTicketPassengerToGatewayTraveller(pax: TicketPassenger): any {
    return {
        travellerId: pax.id,
        type: pax.type === "child" ? "CHD" : pax.type === "infant" ? "INF" : "ADT",
        title: pax.title,
        firstName: pax.firstName,
        lastName: pax.lastName,
        dob: pax.dob,
        gender: pax.gender,
        passportDetails: {
            number: pax.passport,
            issuingCountry: pax.passportIssueCountryCode,
            expiryDate: pax.passportExpiry,
        },
        nationality: pax.nationality,
        seatPreferences: [],
        baggagePreferences: [],
        mealPreferences: [],
        ffwdPreferences: [],
        frequentFlyer: [],
        department: "",
        designation: "",
    };
}

// Builds the gateway-shaped { uniqueKey, traceId, journey: [...] } response from a
// GetTicketStatus read-back — reuses ticketStatus.journey (already the shared
// Journey[]/Itinerary[]/AirSegment[] contract) and layers on the booking-specific
// envelope fields (status/recLocInfo/errorInfo/travellerDetails) API-Gateway's
// airBooking.helpers.ts merge logic expects (see the commented sample response in
// API-Gateway/src/services/booking/airBooking.service.ts).
function buildBookingResponse(ticketStatus: TicketStatusResponse, purchaseInfo: string | undefined) {
    const travellerDetails = ticketStatus.passengers.map(mapTicketPassengerToGatewayTraveller);

    const journeys = ticketStatus.journey.map((journey) => {
        const detail = ticketStatus.bookingDetails.find((d) => d.itineraryKey === journey.journeyKey);
        const pnrStatus = mapPnrStatus(detail?.status);
        const errorInfo = [detail?.error, detail?.warning, pnrStatus === "Failed" ? purchaseInfo : undefined]
            .filter((message): message is string => !!message)
            .map((errorMessage) => ({ uid: randomUUID(), errorCode: pnrStatus === "Failed" ? 510 : 0, errorMessage }));

        return {
            ...journey,
            errorInfo: errorInfo.length ? errorInfo : null,
            status: { pnrStatus, paymentStatus: pnrStatus === "Confirm" ? "Paid" : "Unpaid" },
            // AerTicket has no separate GDS/airline-PNR concept the gateway needs to
            // track — `bookingId` is the only handle every downstream AerTicket call
            // (ticket-status, cancellation, post-booking-ssr, reissue) keys on, so it
            // plays the role a GDS recordLocator plays elsewhere. The real airline PNR
            // (when present) is exposed for display via a second, non-"Airline"-typed
            // entry consumers can ignore if they only care about the round-trip key.
            recLocInfo: [
                { type: "Airline", pnr: ticketStatus.bookingId },
                ...(detail?.airlinePnr ? [{ type: "AirlinePNR", pnr: detail.airlinePnr }] : []),
            ],
            travellerDetails,
        };
    });

    return {
        uniqueKey: ticketStatus.uniqueKey,
        traceId: ticketStatus.traceId,
        journey: journeys,
    };
}

class AirBookingService {
    // Gateway-facing orchestration: create-booking -> purchase -> poll
    // purchase-status -> ticket-status, returning ONE response — see
    // "Gateway-facing orchestration" in CLAUDE.md for the full rationale (mirrors
    // Amadeus-SOAP-Services' airBooking.service.ts: sequential vendor calls, no
    // rollback on partial failure, caller inspects `status.pnrStatus`).
    static async airBooking(request: AirBookingRequest) {
        const journeys = request.journey || [];
        const leadItinerary = journeys[0]?.itinerary?.[0];
        if (!leadItinerary?.sessionKey) throw new CustomError("journey[0].itinerary[0].sessionKey is required", 400);

        const sessionId = leadItinerary.sessionKey;
        const travellers = journeys[0]?.travellerDetails || [];
        const config = await getConfig(request.credentialType);

        const createBookingRequest: CreateBookingRequest = {
            ...systemDetailsFrom(request),
            sessionId,
            segments: buildSegments(journeys),
            itineraries: journeys.map((journey) => journey.journeyKey),
            passengers: travellers.map(mapGatewayTraveller),
            contact: buildContact(travellers),
            gstDetails: mapGstDetails(request.gstDetails),
            isReissue: request.isReissue,
            oldBookingId: request.oldBookingId,
            oldItineraryId: request.oldItineraryId,
        };

        logger.info("Gateway airBooking: starting Create Booking");
        const created = await CreateBookingService.createBooking(createBookingRequest, DEFAULTS.BOOKING_API_TIMEOUT_MS);

        const paymentMode = request.paymentMode || "Wallet";
        logger.info(`Gateway airBooking: starting Purchase (mode=${paymentMode})`);
        const purchase = await PurchaseService.purchaseTicket({
            ...systemDetailsFrom(request),
            sessionId: created.sessionId,
            bookingId: created.bookingId,
            amount: totalAmount(journeys),
            paymentMode,
            isReissue: request.isReissue,
            oldBookingId: request.oldBookingId,
            oldItineraryId: request.oldItineraryId,
        }, DEFAULTS.BOOKING_API_TIMEOUT_MS);

        if (purchase.gatewayUrl) {
            // Online payment gateways require the end user to complete a browser
            // redirect — that can't resolve inside a single synchronous gateway call
            // (there is no polling loop that would ever see it settle here). Report
            // "Pending" with the checkout URL rather than hanging or failing, mirroring
            // Amadeus's own "never block/rollback, expose real state" behavior.
            const ticketStatus = await TicketStatusService.getTicketStatus({
                ...systemDetailsFrom(request),
                bookingId: created.bookingId,
            }, DEFAULTS.BOOKING_API_TIMEOUT_MS);
            const response = buildBookingResponse(ticketStatus, `Payment pending — complete checkout at ${purchase.gatewayUrl}`);
            response.journey.forEach((journey: any) => {
                journey.status.pnrStatus = "Pending";
                journey.paymentGatewayUrl = purchase.gatewayUrl;
            });
            return response;
        }

        logger.info("Gateway airBooking: polling Purchase Status");
        let lastStatusInfo: string | undefined;
        for (let attempt = 1; attempt <= DEFAULTS.PURCHASE_POLL_MAX_ATTEMPTS; attempt++) {
            const statusResponse = await PurchaseStatusService.getPurchaseStatus({
                ...systemDetailsFrom(request),
                sessionId: created.sessionId,
                bookingId: created.bookingId,
            }, DEFAULTS.BOOKING_API_TIMEOUT_MS);
            saveLogInFile(`purchase-status-attempt-${attempt}.json`, statusResponse as any);
            lastStatusInfo = statusResponse.info;

            if (statusResponse.status !== "In-Progress") break;
            logger.info(`Gateway airBooking: purchase status still In-Progress (attempt ${attempt}/${DEFAULTS.PURCHASE_POLL_MAX_ATTEMPTS})`);
            await new Promise((resolve) => setTimeout(resolve, DEFAULTS.PURCHASE_POLL_INTERVAL_MS));
        }

        logger.info("Gateway airBooking: fetching final Ticket Status");
        const ticketStatus = await TicketStatusService.getTicketStatus({
            ...systemDetailsFrom(request),
            bookingId: created.bookingId,
        }, DEFAULTS.BOOKING_API_TIMEOUT_MS);

        return buildBookingResponse(ticketStatus, lastStatusInfo);
    }
}

export default AirBookingService;
