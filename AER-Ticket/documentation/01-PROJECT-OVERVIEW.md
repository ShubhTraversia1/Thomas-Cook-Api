# 01 — Project Overview & Architecture

## What the Project Does

AER-Ticket is a Node.js/TypeScript microservice. It connects the **Crux** flight platform to **AerTicket**, the supplier for SOTO flights. It is one of several supplier microservices behind **API-Gateway**. The gateway sends every supplier the same common request (`vendorList`, `journey[]`, `sectors[]`, and so on) to a fixed URL per domain, and expects one synchronous response in the common `journey` / `itinerary` / `airSegments` shape.

AerTicket's own API is REST/JSON:

- **Authentication.** A long-lived agency **refresh token** is exchanged for a short-lived **Bearer access token** (`POST /auth/token/refresh`). This service mints a new access token on every incoming request and caches nothing.
- **Numbered endpoints.** The Flights API is numbered `01`–`22` and is mostly called in that order (search → fare details → pricing → SSR → create booking → purchase → purchase status → ticket status, plus cancellation, reissue and post-booking SSR).
- **Sessions.** Flight search returns a `session_id`. Pre-booking calls must replay it. If a response comes back with `response_meta_data.session_break: true`, the flow must restart from search.

The service:

- Builds AerTicket requests from the gateway's common fields, including fields AerTicket needs but the gateway does not send directly (cabin class, direct-flight flag).
- Hides AerTicket's multi-step flows behind single gateway calls: booking, cancellation and post-booking ancillaries.
- Maps AerTicket responses back into the shared contract.
- Logs every AerTicket call to MongoDB.

---

## Core Capabilities

| Capability | Route | AerTicket API | Called by API-Gateway |
|-----------|-------|---------------|-----------------------|
| Flight search | `POST /api/flight/search` | 01 StartFlightSearch + 02 GetFlightSearchData (polled) | Yes. Search through the gateway was tested end to end on 2026-08-12. |
| Fare details | `POST /api/flight/fare-details` | 03 GetFareDetails | No (direct callers only) |
| Fare rule | `POST /api/fare/farerules` | 18 GetFareRule | Path matches the gateway URL. The request body is AerTicket-native (see 09, AER-12). |
| Pricing (revalidation) | `POST /api/pricing/airPricing` | 05 GetUpdatedPricing | Path matches. Body is AerTicket-native (AER-12). |
| SSR (pre-booking ancillaries) | `POST /api/ssr/getSSR` | 06 GetSSRDetails | Path matches. Body is AerTicket-native (AER-12). |
| Create booking | `POST /api/booking/create-booking` | 07 CreateBooking | No |
| Purchase (ticketing payment) | `POST /api/booking/purchase` | 11 PurchaseTicket | No |
| Purchase status | `POST /api/booking/purchase-status` | 10 GetPurchaseStatus | No |
| Ticket status (booking read-back) | `POST /api/booking/ticket-status` | 15 TicketStatus | No |
| **Gateway booking composite** | `POST /api/booking/airBooking` | 07 → 11 → poll 10 → 15 | Yes |
| Cancellation charges | `POST /api/cancel/cancellation-charges` | 16 CancellationCharges | No |
| Cancel ticket | `POST /api/cancel/cancel-ticket` | 17 CancelTicket | No |
| **Gateway cancel composite** | `POST /api/cancel/cancelPNR` | 15 → 16 → 17 → 15 | Yes (cancel and auto-cancellation) |
| Reissue pax info | `POST /api/flight/reissue-pax-info` | 19 GetReissuePaxInfo | No |
| Post-booking SSR fetch | `POST /api/postbooking/getSSR` | 21 PostBookingSSRFetch | Path matches. Request and response shapes are AerTicket-native (AER-12, AER-13). |
| Post-booking SSR book | `POST /api/postbooking/post-booking-ssr/book` | 22 PostBookingSSRBook | No (reached through the composite below) |
| **Gateway post-booking composite** | `POST /api/postbooking/airBooking` | 15 → 22 (only if selections are present) → 15 | Yes |
| Metrics | `GET /metrics` | n/a | Prometheus scraper |

Not implemented: 04 fare upsell, 08 check hold (deprecated by the vendor), 09 hold booking, 12 repricing, 13 convert hold to ticket, 14 release hold, 20 offline cancellation, and the Misc, Wallet and Health endpoints.

---

## Full Tech Stack

Versions are the ones installed in `node_modules` on 2026-11-30.

| Layer | Technology | Version | Purpose |
|-------|-----------|---------|---------|
| Runtime | Node.js | 18+ (developed on a recent release) | JavaScript runtime |
| Language | TypeScript | 5.9.3 | `strict: true`, ES2020, CommonJS |
| Web framework | Express | 4.22.2 | HTTP server and routing |
| Async errors | express-async-errors | 3.1.1 | Forwards async throws to `errorHandler` |
| Validation | express-validator | 7.3.2 | Request validation chains |
| HTTP client | axios | 1.19.0 | AerTicket calls (keep-alive agents) |
| Database | MongoDB | n/a | Vendor logs; read-only airport coordinates |
| ODM | mongoose | 8.24.2 | Vendor-log models |
| Logging | winston + winston-daily-rotate-file | 3.19.0 / 5.0.0 | App log and timing log |
| Metrics | prom-client | 15.1.3 | Default Node.js metrics at `/metrics` |
| Compression | compression | 1.8.1 | gzip when the client accepts it |
| Env | dotenv | 16.6.1 | Two-stage `.env` loading |
| Dates | dayjs | 1.11.21 | `DD-MM-YYYY` validation |
| Dev | ts-node | 10.9.2 | Runs TypeScript directly |
| Dev | nodemon | **not installed** | `npm run dev` expects it on PATH |

The service has no Redis, no auth library and no SOAP. Unlike the Sabre and Amadeus services, it has no airline or airport master-data cache.

---

## High-Level Architecture Diagram

```
             ┌───────────────────────────────┐
  Client ───▶│          API-Gateway          │  common request (ISearchRQ, IBookRQ, ...)
 (Astra /    │  getBaseUrl('AER') =          │  requestBody(): clone + vendorList:[AER cred]
  TravelOne) │  AERHost:AERPort              │
             └──────────────┬────────────────┘
                            │ POST /api/<domain>/<action>
                            ▼
┌──────────────────────────────────────────────────────────────────────┐
│ AER-Ticket (port 5008)                                               │
│                                                                      │
│  routes ─▶ express-validator ─▶ validateRequest ─▶ controller        │
│                                                       │              │
│                                                       ▼              │
│  services/<feature>/*.service.ts                                     │
│    ├─ granular services (one AerTicket API each)                     │
│    └─ composite services (air-booking, air-cancel,                   │
│       post-booking-amendment) that call the granular ones            │
│                                                       │              │
│  src/aerticket/                                       ▼              │
│    auth.ts ── POST /auth/token/refresh ──▶ access token per request  │
│    aerticket-http.client.ts ── Bearer POST ─▶ /flights/...           │
│    aerticket-mappers.ts / aerticket-types.ts                         │
│                                                                      │
│  utils/vendor-log.ts ─▶ MongoDB vendor*Log collections               │
│  utils/nearby-airport.ts ─▶ MongoDB airports / airportdetaillatlongs │
│  utils/logger.ts, request-timing.ts ─▶ log files                     │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTPS, JSON, Authorization: Bearer <access>
                                ▼
                  ┌──────────────────────────────┐
                  │ AerTicket                    │
                  │ TEST: dev-booking.aerticket  │
                  │       .in/api                │
                  │ LIVE: (not configured)       │
                  └──────────────────────────────┘
```

---

## Complete Directory Tree

```
AER-Ticket/
├── .env                      # NODE_ENV only
├── .env.development          # PORT, MONGO_URL, APPLICATION_LOG_PATH, EXTERNAL_API_TIMEOUT_IN_SECONDS
├── .env.sit / .env.staging / .env.tcdev   # PORT, APPLICATION_LOG_PATH
├── .env.uat / .env.production             # PORT, MONGO_URL
├── .gitignore
├── CLAUDE.md                 # Developer guide for Claude Code
├── README.md
├── documentation/            # This documentation set (00–14)
├── logs/                     # Git-ignored; dev-logs/ holds DEVELOPMENT JSON dumps
├── nodemon.json              # exec: ts-node src/main.ts
├── package.json / package-lock.json
├── tsconfig.json
└── src/
    ├── main.ts                           # Express app, route mounting, Mongo connect, listen
    ├── aerticket/
    │   ├── auth.ts                       # getAccessToken(config, refreshToken, timeoutMs?)
    │   ├── aerticket-http.client.ts      # postAerTicket(config, endpoint, body, token, headers?, timeoutMs?)
    │   ├── aerticket-mappers.ts          # cabin maps, mapFlightSegment(s), SSR/seat mappers, buildReissueFields
    │   └── aerticket-types.ts            # Raw AerTicket request/response types (snake_case)
    ├── configs/
    │   ├── config.ts                     # configureEnvironment, MongoUrl, getConfig(TEST|LIVE), DEFAULTS
    │   └── connection.ts                 # mongoose.connect
    ├── interfaces/                       # Normalized (camelCase) request/response contracts
    │   ├── common.interface.ts           # SystemDetails, Vendor, Credential(refreshToken), ReissueFields
    │   ├── search.interface.ts           # SearchRequest, Journey, Itinerary, AirSegment
    │   ├── pricing.interface.ts          # FareDetails*, PricingRequest/Response, SegmentSelection
    │   ├── fare-rule.interface.ts, ssr.interface.ts, booking.interface.ts
    │   ├── ticket-status.interface.ts, cancellation.interface.ts, reissue.interface.ts
    │   ├── post-booking-ssr.interface.ts
    │   ├── air-booking.interface.ts, air-cancel.interface.ts, post-booking-amendment.interface.ts  # gateway shapes
    │   └── vendorLog.interface.ts        # ServiceName / Status enums, IVendorLog
    ├── middleware/
    │   ├── errorHandler.ts               # Fallback error envelope
    │   ├── validateRequest.ts            # 400 with errorInfo[]
    │   └── requestTiming.middleware.ts   # Search route only
    ├── models/                           # 14 vendor*Log mongoose models (identical schema)
    ├── services/<feature>/               # routes / controller / service trio per feature (17 features)
    └── utils/
        ├── api.ts                        # axios instance, timing interceptors
        ├── vendor-log.ts                 # saveVendorLog() → model by serviceName
        ├── save-log.ts                   # saveLogInFile() → logs/dev-logs (DEVELOPMENT only)
        ├── logger.ts                     # winston console + daily file
        ├── request-timing.ts             # timing logs (shared module across Crux services)
        ├── nearby-airport.ts             # nearbyDistanceKm on search results
        ├── CustomError.ts, error.util.ts, compression.ts, root-dir.ts
        └── validations/*.validations.ts  # one chain per route + common.validations.ts
```

---

## User Roles and Permissions

**N/A.** This is a service-to-service API with no users, roles or login. API-Gateway is the only intended caller, and it should be the only network peer that can reach port 5008. AerTicket access is scoped to the agency refresh token the gateway puts in `vendorList` on each request.

---

## Design Principles and Patterns

| Principle | How it shows up |
|-----------|-----------------|
| **Vendor gaps are solved inside this microservice, not in API-Gateway** | This is the standing design decision for all Crux vendors. Two kinds of gap occur: (1) *field derivation*, where AerTicket needs `cabin_class` and `is_direct_flight` and the service derives them from `sectors[0].cabinClass` and `maxStops === 0` (same approach as `Tbo-Services`); (2) *multi-step flows behind one endpoint*, where AerTicket booking (07 → 11 → poll 10 → 15), cancellation (15 → 16 → 17 → 15) and post-booking SSR (15 → 22 → 15) each sit behind the single gateway URL for that domain (same approach as `Amadeus-SOAP-Services`' own `airBooking` and `cancelPNR`). Gateway edits are limited to wiring (`getBaseUrl('AER')`, `refreshToken` forwarding, cabin-class allow-list, dev vendor entry). Only gaps with no upstream equivalent (`fareType`) are product decisions. |
| Pass-through fields instead of gateway changes | The gateway's `requestBody()` clones the incoming request and only replaces `vendorList`. AerTicket-only fields a client adds (`fareType`, `selectedSSR`, `aerSelectedSSR`) therefore reach this service unchanged. |
| Granular + composite | Each AerTicket API has its own granular route and service. The three composite services call those granular services in sequence. They never call AerTicket directly. |
| Thin controllers | Controllers log, call one service method, and wrap the result in `{ success, status, message, data }`. |
| Separate vendor layer | `src/aerticket/` holds raw types, auth, the HTTP client and shared mappers (mirrors `Tbo-Services/src/tbo/`). |
| Stateless auth | No token cache. Every incoming request mints its own access token. |
| Report state, don't throw on it | `purchase-status`, `cancel-ticket`, `cancellation-charges` and `post-booking-ssr-book` return vendor status strings as data. The composites return `pnrStatus` / `status` in an HTTP 200 and do not roll back partial work (same as Amadeus). |
| `recordLocator` = AerTicket `bookingId` | The booking ID is the one handle every post-booking call needs, so it round-trips through the gateway as `recLocInfo[{type:"Airline", pnr: bookingId}]`. |
| One vendor log per logical operation | A whole search (01 plus every 02 poll) is one `search` log entry. Each other granular call writes one entry. |
