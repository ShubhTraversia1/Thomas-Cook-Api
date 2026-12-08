# 12 — Third-Party Integrations

## 1. AerTicket (supplier API)

### Overview

| Item | Value |
|------|-------|
| Purpose | SOTO flight content: search, fares, pricing, ancillaries, booking/ticketing, cancellation, reissue, post-booking ancillaries |
| Protocol | HTTPS REST, JSON bodies; every Flights call is a `POST` |
| Spec | Swagger 2.0 (drf-yasg), login-protected ReDoc page on the TEST portal (see [10](10-SOPS-REFERENCE.md#sop-how-to-fetch-the-aerticket-api-spec)) |
| TEST base URL | `https://dev-booking.aerticket.in/api` |
| LIVE base URL | Not configured (`""` in `src/configs/config.ts`) |
| Client code | `src/aerticket/` (auth, HTTP client, types, mappers) on the shared axios instance `src/utils/api.ts` |

### Authentication Flow

```
AER-Ticket                                             AerTicket
   │ POST {BASE_URL}/auth/token/refresh                    │
   │ { "refresh": "<agency refresh token>" }               │
   │──────────────────────────────────────────────────────▶│
   │◀────────────── { "access": "<JWT>", "expires_at": "<unix ts>" }
   │                                                       │
   │ POST {BASE_URL}/flights/...                           │
   │ Authorization: Bearer <access>                        │
   │ traceId: <traceId>, uniqueKey: <uniqueKey>            │
   │──────────────────────────────────────────────────────▶│
```

- The refresh token is agency-specific and long-lived. It arrives in **every** request at `vendorList[0].credential.refreshToken`; AER-Ticket never stores it.
- A new access token is minted for every granular service call, and nothing is cached. `expires_at` is ignored.
- Errors: missing refresh token → 401; no `access` in the response → 502; HTTP error from AerTicket → that status, with the axios message.

### Credentials Structure

| Field (`vendorList[0].credential`) | Used | Notes |
|------------------------------------|------|-------|
| `refreshToken` | **Yes** | Required by validation |
| `userId`, `password`, `pseudoCityCode`, `wSAP_TargetBranch`, `accountNumber` | No | GDS-style fields from the common contract; optional here |

### AerTicket Endpoints Used

| # | Name | Path | Session | Service |
|---|------|------|---------|---------|
| — | Token refresh | `/auth/token/refresh` | — | `aerticket/auth.ts` |
| 01 | Start flight search | `/flights/flight-search` | creates `session_id` | search |
| 02 | Get flight search data | `/flights/flight-search-data` | yes | search (polled) |
| 03 | Get fare details | `/flights/fare-details` | yes | fare-details |
| 05 | Get updated pricing | `/flights/air-pricing` | yes | pricing |
| 06 | Get SSR details | `/flights/flight-ssr` | yes | ssr |
| 07 | Create booking | `/flights/create-booking` | yes | create-booking |
| 10 | Get purchase status | `/flights/purchase-status` | yes | purchase-status |
| 11 | Purchase ticket | `/flights/purchase` | yes | purchase |
| 15 | Ticket status | `/flights/ticket-status` | no (`booking_id`) | ticket-status |
| 16 | Cancellation charges | `/flights/cancellation-charges` | no | cancellation-charges |
| 17 | Cancel ticket | `/flights/cancel-ticket` | no | cancel-ticket |
| 18 | Get fare rule | `/flights/get-fare-rule` | yes | fare-rule |
| 19 | Get reissue pax info | `/flights/get-reissue-pax-info/` | no | reissue-pax-info |
| 21 | Post-booking SSR fetch | `/flights/post-booking-ssr/fetch` | no | post-booking-ssr-fetch |
| 22 | Post-booking SSR book | `/flights/post-booking-ssr/book` | no | post-booking-ssr-book |

Not used: 04, 08, 09, 12, 13, 14, 20, and the Misc, Wallet and Health endpoints ([09](09-KNOWN-ISSUES-PENDING.md#features-not-yet-implemented)).

### Session and response conventions

- `session_id` is valid for 15 minutes after 01 and is replayed on every pre-booking call.
- `response_meta_data: { session_break, info }` appears on most responses. `session_break: true` means restart from 01. AER-Ticket turns it into a 510.
- Responses use **dynamic keys**: `flight_search_response[<itinerary_key>]`, `flight_air_pricing[<itinerary_key>]`, ticket-status `[<itinerary_key>]` and `pax_details[i][<itinerary_key>]`, alongside an `itineraries: string[]` index.
- IDs (`session_id`, `segment_id`, `fare_id`, `booking_id`, `itinerary_id`, `ssr_id`) must be sent back exactly as received.
- Dates: search `travel_date` is `DD-MM-YYYY`; passenger dates are `YYYY-MM-DDT00:00:00.000Z`.

### Request/Response Example: Start Flight Search (01)

```json
// request (built by search.service.ts)
{
  "flight_type": "DOM", "journey_type": "One Way",
  "journey_details": [{ "source_city": "BLR", "destination_city": "MAA", "travel_date": "18-12-2026" }],
  "passenger_details": { "adults": 1, "children": 0, "infants": 0 },
  "cabin_class": "Economy", "fare_type": "<fare type>", "preffered_airline": [],
  "is_direct_flight": true, "combinational": false
}
// response
{ "status": "success", "session_id": "<uuid>" }
```

Then 02 `{ "session_id": "<uuid>" }` is polled until `flight_search_response.search_metadata.is_complete` is true. Each `flight_search_response[<itinerary_key>]` is an array of options with `segmentID`, `offerFare`, `publishFare`, `Discount`, `Tax`, `currency`, `isRefundable`, `flightSegments{<trip_key>: [...]}` and `default_baggage{<trip_key>: {checkInBag, cabinBag}}`.

### Proxy/Gateway Configuration

There is no proxy. Calls go straight from the AER-Ticket host to AerTicket over keep-alive HTTPS agents.

### How to Switch Between Test/Production

Per request, `credentialType: "TEST" | "LIVE"` picks the config in `getConfig()`. `NODE_ENV` plays no part. LIVE needs `liveCreds.BASE_URL` (AER-02) **and** a LIVE refresh token in the gateway vendor list.

### Rate Limits and Timeouts

AerTicket does not publish rate limits in the parts of the spec this service uses, and the code has no throttling. Timeouts are client-side:

| Calls | Timeout |
|-------|---------|
| airBooking composite (07, 11, 10, 15 and their token refreshes) | 90 s each |
| Everything else | `EXTERNAL_API_TIMEOUT_IN_SECONDS` (development: 40 s; otherwise none) |
| Search polling | 40 × 3 s interval |
| Purchase-status polling (airBooking) | 15 × 2 s interval |

### Vendor behaviour to know

- 02 can stay `is_complete: false` with an empty itinerary and no error when the route has no inventory (DEL→BOM on TEST).
- A mismatched `fare_id` / `segment_id` pair returns `session_break: true` even when the session is alive.
- `razorpay_url` is deprecated in favour of `gateway_url` (removal scheduled 2026-11-01 per the vendor types); the code reads `gateway_url` first.
- 08 check-hold is deprecated by the vendor; use the hold flags in the 05 validations.

---

## 2. API-Gateway (consumer)

| Item | Detail |
|------|--------|
| Resolution | `getBaseUrl('AER')` → `${AERHost || default host}:${AERPort}` (`API-Gateway/src/config/config.ts`) |
| Request body | `requestBody(request, vendor)`: `structuredClone` of the client request with `vendorList` replaced by the single AER vendor, `credential.refreshToken` included. Unknown client fields pass through. |
| Search filter | `SUPPORTED_CABIN_CLASSES.AER = ["ECONOMY"]`; sectors with other cabins skip AER |
| Search timeout | `SEARCH_API_TIMEOUT_IN_SECONDS` (15 outside development) |
| Vendor list | From the vendor-list API, or in development the hard-coded fallback with an AER entry. SOTO gating not implemented (AER-04). |
| Gateway URLs AER answers | `/api/flight/search`, `/api/pricing/airPricing`, `/api/fare/farerules`, `/api/ssr/getSSR`, `/api/booking/airBooking`, `/api/cancel/cancelPNR`, `/api/postbooking/getSSR`, `/api/postbooking/airBooking` (see AER-12 and AER-13 for shape gaps) |
| Constraint | Vendor gaps are solved in this service; gateway edits need explicit approval (logging-only edits are fine) |

---

## 3. MongoDB

| Use | Collections |
|-----|-------------|
| Write: vendor logs | 14 `vendor*logs` collections ([06](06-DATABASE-SCHEMA.md)) |
| Read: nearby-airport coordinates | `airports`, `airportdetaillatlongs` |

Connection: `mongoose.connect(MONGO_URL)`, not awaited at startup.

---

## 4. Prometheus (prom-client)

### Metrics Exposed

`GET /metrics` returns `collectDefaultMetrics()` output: Node.js process CPU, memory, event-loop lag, GC and handles. There are no custom business metrics (no per-AerTicket-endpoint latency or error counters).

---

## 5. Log files (winston)

| File | Content |
|------|---------|
| `${APPLICATION_LOG_PATH}/app-<date>.log` or `logs/app.log` | Application log, including axios request/response timing and error details |
| `timing-AER-Ticket-<date>.log`, `timing/AER-Ticket/<date>/*.log` | Search timing (same format as the gateway and the other suppliers) |
| `logs/dev-logs/*.log.json` | DEVELOPMENT-only request and response dumps |

---

## Third-Party Dev Tools

None are configured: no Postman collection, OpenAPI file, Docker, CI, linter or test runner in this repository.
