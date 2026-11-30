import environment from 'dotenv';
import { resolve } from "path";
import { ROOT_DIR } from '../utils/root-dir';
console.log({ ROOT_DIR });

export function configureEnvironment() {
    environment.config({
        path: resolve(ROOT_DIR, '.env'),
        encoding: "utf-8",
        debug: true
    });
    const NODE_ENV = process.env.NODE_ENV?.toLowerCase?.();
    console.log({ NODE_ENV });

    environment.config({
        path: resolve(ROOT_DIR, `.env.${NODE_ENV}`),
        override: true,
        encoding: "utf-8",
        debug: true,
    })
}

export function MongoUrl() {
    return process.env.MONGO_URL || "mongodb://127.0.0.1:27017/microservices";
}

export interface Config {
    BASE_URL: string;
    endpoints: {
        refreshToken: string;
        startFlightSearch: string;
        getFlightSearchData: string;
        getFareDetails: string;
        getUpdatedPricing: string;
        getFareRule: string;
        getSSRDetails: string;
        createBooking: string;
        purchaseTicket: string;
        getPurchaseStatus: string;
        getTicketStatus: string;
        getCancellationCharges: string;
        cancelTicket: string;
        getReissuePaxInfo: string;
        postBookingSSRFetch: string;
        postBookingSSRBook: string;
    }
};

const testCreds: Config = {
    BASE_URL: "https://dev-booking.aerticket.in/api",
    endpoints: {
        refreshToken: "/auth/token/refresh",
        startFlightSearch: "/flights/flight-search",
        getFlightSearchData: "/flights/flight-search-data",
        getFareDetails: "/flights/fare-details",
        getUpdatedPricing: "/flights/air-pricing",
        getFareRule: "/flights/get-fare-rule",
        getSSRDetails: "/flights/flight-ssr",
        createBooking: "/flights/create-booking",
        purchaseTicket: "/flights/purchase",
        getPurchaseStatus: "/flights/purchase-status",
        getTicketStatus: "/flights/ticket-status",
        getCancellationCharges: "/flights/cancellation-charges",
        cancelTicket: "/flights/cancel-ticket",
        getReissuePaxInfo: "/flights/get-reissue-pax-info/",
        postBookingSSRFetch: "/flights/post-booking-ssr/fetch",
        postBookingSSRBook: "/flights/post-booking-ssr/book",
    }
};

// TODO: LIVE host not yet confirmed by AerTicket/business — fill in once known.
const liveCreds: Config = {
    BASE_URL: "",
    endpoints: {
        refreshToken: "/auth/token/refresh",
        startFlightSearch: "/flights/flight-search",
        getFlightSearchData: "/flights/flight-search-data",
        getFareDetails: "/flights/fare-details",
        getUpdatedPricing: "/flights/air-pricing",
        getFareRule: "/flights/get-fare-rule",
        getSSRDetails: "/flights/flight-ssr",
        createBooking: "/flights/create-booking",
        purchaseTicket: "/flights/purchase",
        getPurchaseStatus: "/flights/purchase-status",
        getTicketStatus: "/flights/ticket-status",
        getCancellationCharges: "/flights/cancellation-charges",
        cancelTicket: "/flights/cancel-ticket",
        getReissuePaxInfo: "/flights/get-reissue-pax-info/",
        postBookingSSRFetch: "/flights/post-booking-ssr/fetch",
        postBookingSSRBook: "/flights/post-booking-ssr/book",
    }
};

export async function getConfig(ENV: string): Promise<Config> {
    switch (ENV) {
        case "TEST": return testCreds;
        case "LIVE": return liveCreds;
        default: return testCreds;
    }
}

// TODO: confirm AER Tickets' actual vendor/supplier code with business (used as
// `provider`/`valCarrier` on normalized itineraries and as the vendorCode logged
// against every vendor call) and extend this map with other supplier-wide constants
// as needed (as done in sibling services' DEFAULTS).
export const DEFAULTS = {
    SUPPLIER_CODE: "AER",
    // Polling defaults for GetFlightSearchData (see src/services/search/search.service.ts).
    // AerTicket's own docs explicitly leave the interval/timeout to the caller
    // ("the polling interval can be determined by the user") — no vendor-mandated
    // value. Widened from 15x2s=30s to 40x3s=120s on 2026-08-12 after real-credential
    // testing showed real searches did not complete within 30s (no error — just
    // never-completing is_complete=false) across 3 different route/date/direct-flight
    // combinations; 30s was likely just too short for real aggregation, not a bug.
    SEARCH_POLL_INTERVAL_MS: 3000,
    SEARCH_POLL_MAX_ATTEMPTS: 40,
    // Polling defaults for GetPurchaseStatus after a Wallet-mode Purchase, used by
    // the gateway-facing orchestrating booking endpoint (see
    // src/services/air-booking/air-booking.service.ts). Same rationale as the search
    // poll defaults — not vendor-mandated.
    PURCHASE_POLL_INTERVAL_MS: 2000,
    PURCHASE_POLL_MAX_ATTEMPTS: 15,
    // Hardcoded 90s timeout for booking-flow vendor calls only (create-booking,
    // purchase, purchase-status poll, ticket-status read-back) — the shared
    // api.ts default (EXTERNAL_API_TIMEOUT_IN_SECONDS, used by search and
    // everything else) is left untouched.
    BOOKING_API_TIMEOUT_MS: 90_000,
} as const;
