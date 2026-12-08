# 04 — Backend Technical Guide

## Server Entry Point and Startup Sequence

`src/main.ts`, in order:

1. `configureEnvironment()` (from `configs/config.ts`) loads `.env`, then `.env.<NODE_ENV lower-cased>` with `override: true`.
2. Imports Express and `express-async-errors`, the latter so that async throws reach the error middleware.
3. Registers `process.on("uncaughtException")` and `process.on("unhandledRejection")`. Both only log; the process keeps running.
4. Reads `PORT` and `NODE_ENV` and prints them with `console.table`.
5. `express()` → `collectDefaultMetrics()` → `express.json()` → `enableGZipCompression(app)` (gzip only when the client accepts it).
6. Throws if `PORT` is missing.
7. `GET /metrics` returns the prom-client registry.
8. Mounts the routers (see [Route File Inventory](#route-file-inventory)).
9. `app.use("/api", ...)` is a **catch-all** that answers any unmatched `/api/*` request, whatever the method, with `200 {"message":"AER Tickets API"}`.
10. `connectionMongoDb(MongoUrl())` is not awaited. If the connection fails, the error is logged as an unhandled rejection and the HTTP server still starts; vendor-log writes then fail.
11. `app.listen(PORT)` prints `AER TICKETS SERVICE RUNNING ON PORT <PORT>`.
12. `app.use(errorHandler)` is registered last.

## Database Connection Configuration

`src/configs/connection.ts` calls `mongoose.connect(MongoUrl)` with no extra options. `MongoUrl()` returns `process.env.MONGO_URL` or a local default (`mongodb://127.0.0.1:27017/microservices`). On success it logs the URL. Keep `MONGO_URL` free of embedded credentials, or change that log line before using one.

MongoDB is used for:

- writing the 14 vendor-log collections ([06-DATABASE-SCHEMA.md](06-DATABASE-SCHEMA.md));
- reading `airports` and `airportdetaillatlongs` for `nearbyDistanceKm` on search results.

---

## Middleware Stack

| Middleware | File | Scope | Behaviour |
|-----------|------|-------|-----------|
| `express.json()` | built-in | all | JSON body parsing, default size limit |
| compression | `utils/compression.ts` | all | gzip only when `Accept-Encoding` includes `gzip` |
| `requestTimingMiddleware` | `middleware/requestTiming.middleware.ts` | `POST /api/flight/search` only | Sets `req.body.traceId` to a new UUID if missing, starts a `RequestTimer`, and writes a SUMMARY when the response finishes or the client disconnects |
| validation chain | `utils/validations/<feature>.validations.ts` | per route | `express-validator` `body(...)` checks |
| `validateRequest` | `middleware/validateRequest.ts` | per route | Collects errors into `errorInfo[]` and returns 400. `message` = `"Validation error: " + unique reasons joined by "; "`, because API-Gateway only passes the vendor `message` on. |
| `errorHandler` | `middleware/errorHandler.ts` | last | Fallback for errors that reach `next()`. Controllers catch their own errors, so this mostly handles JSON parse errors and unexpected throws. |

The service has no authentication middleware. It relies on being reachable only from API-Gateway.

---

## Route File Inventory

| Mount (`main.ts`) | Router file | Route | Handler |
|-------------------|-------------|-------|---------|
| `/api/flight` | `search/search.routes.ts` | `POST /search` | `SearchController.handleSearch` |
| `/api/fare` | `fare-rule/fare-rule.routes.ts` | `POST /farerules` | `FareRuleController.handleGetFareRule` |
| `/api/flight` | `fare-details/fare-details.routes.ts` | `POST /fare-details` | `FareDetailsController.handleGetFareDetails` |
| `/api/pricing` | `pricing/pricing.routes.ts` | `POST /airPricing` | `PricingController.handleGetUpdatedPricing` |
| `/api/ssr` | `ssr/ssr.routes.ts` | `POST /getSSR` | `SSRController.handleGetSSRDetails` |
| `/api/booking` | `create-booking/create-booking.routes.ts` | `POST /create-booking` | `CreateBookingController.handleCreateBooking` |
| `/api/booking` | `purchase/purchase.routes.ts` | `POST /purchase` | `PurchaseController.handlePurchaseTicket` |
| `/api/booking` | `purchase-status/purchase-status.routes.ts` | `POST /purchase-status` | `PurchaseStatusController.handleGetPurchaseStatus` |
| `/api/booking` | `ticket-status/ticket-status.routes.ts` | `POST /ticket-status` | `TicketStatusController.handleGetTicketStatus` |
| `/api/cancel` | `cancellation-charges/cancellation-charges.routes.ts` | `POST /cancellation-charges` | `CancellationChargesController.handleGetCancellationCharges` |
| `/api/cancel` | `cancel-ticket/cancel-ticket.routes.ts` | `POST /cancel-ticket` | `CancelTicketController.handleCancelTicket` |
| `/api/flight` | `reissue-pax-info/reissue-pax-info.routes.ts` | `POST /reissue-pax-info` | `ReissuePaxInfoController.handleGetReissuePaxInfo` |
| `/api/postbooking` | `post-booking-ssr-fetch/post-booking-ssr-fetch.routes.ts` | `POST /getSSR` | `PostBookingSSRFetchController.handleGetPostBookingSSR` |
| `/api/postbooking` | `post-booking-ssr-book/post-booking-ssr-book.routes.ts` | `POST /post-booking-ssr/book` | `PostBookingSSRBookController.handleBookPostBookingSSR` |
| `/api/booking` | `air-booking/air-booking.routes.ts` | `POST /airBooking` | `AirBookingController.handleAirBooking` (composite) |
| `/api/cancel` | `air-cancel/air-cancel.routes.ts` | `POST /cancelPNR` | `AirCancelController.handleCancelPNR` (composite) |
| `/api/postbooking` | `post-booking-amendment/post-booking-amendment.routes.ts` | `POST /airBooking` | `PostBookingAmendmentController.handleAirBooking` (composite) |

---

## Service Layer — Every Service File with Key Functions

| Service | AerTicket API | Key functions / behaviour | Throws |
|---------|---------------|---------------------------|--------|
| `search.service.ts` | 01, 02 | `resolveCabinClass`, `resolveIsDirectFlight`, `buildStartFlightSearchRequest`, `pollFlightSearchData` (40 × 3 s), `mapFlightOptionToItinerary`, `buildJourneys` | 510 when 01 status is not `success` or `session_break`; 504 when polling runs out |
| `fare-details.service.ts` | 03 | Maps `fareDetails[]` to `FareOption[]` | 510 on `session_break` |
| `fare-rule.service.ts` | 18 | Maps `fare_rule` and `mini_fare_rules` (REISSUE, CANCELLATION, NO_SHOW, SEAT_CHARGEABLE) | 510 on `session_break` |
| `pricing.service.ts` | 05 | `buildJourneys` from `fareDetails` + dynamic itinerary blocks; `mapGstDetails` | 510 on `session_break` or status not `success` |
| `ssr.service.ts` | 06 | `mapSSROptionMap`, `mapSeatMap`, `mapItinerarySSR`; sends `version: 2` | 510 on `session_break` |
| `create-booking.service.ts` | 07 | `toVendorDate`, `mapPassengerToVendor` (embeds `selectedSSR` under `pax_details[i][itineraryKey][journeySegment]`) | 510 on `session_break` or falsy `status` (reason = `response_meta_data.errors`) |
| `purchase.service.ts` | 11 | Maps `gateway_url` (falls back to `razorpay_url`) and `payment_id` | 510 on `session_break` or falsy `status` |
| `purchase-status.service.ts` | 10 | Per-itinerary status; `bookBreakDetails` passed through raw | Only on HTTP or network errors |
| `ticket-status.service.ts` | 15 | `mapTicketStatusFlightSegment`, `buildJourneys`, `mapBookingDetails`, `mapFareDetails`, `mapPaxItinerarySSR`, `mapPassengers` | 404 when status is not `success` |
| `cancellation-charges.service.ts` | 16 | Straight mapping | Only on HTTP or network errors |
| `cancel-ticket.service.ts` | 17 | Straight mapping; never throws on status values | Only on HTTP or network errors |
| `reissue-pax-info.service.ts` | 19 | `mapReissuePassenger`; always sends `is_reissue: true` | Only on HTTP or network errors |
| `post-booking-ssr-fetch.service.ts` | 21 | `mapPassenger` (dynamic itinerary keys besides `pax_id`, `first_name`, `last_name`) | Only on HTTP or network errors |
| `post-booking-ssr-book.service.ts` | 22 | `buildPaxSSR` (all four type keys always present) | Only on HTTP or network errors |
| `air-booking.service.ts` | 07 → 11 → 10* → 15 | `mapGatewayTraveller`, `buildContact`, `mapGstDetails`, `buildSegments`, `totalAmount`, `mapPnrStatus`, `buildBookingResponse` | 400 when `journey[0].itinerary[0].sessionKey` is missing; otherwise whatever a granular step throws |
| `air-cancel.service.ts` | 15 → 16 → 17 → 15 | `resolveItineraryKey`, `isFullCancel`, `cancelOneItinerary` (runs in parallel per itinerary) | 400 when `recordLocator` is missing; 404 when there is no booking detail |
| `post-booking-amendment.service.ts` | 15 → 22 → 15 | `resolveItineraryKey`, `buildSelections`, `mapPassengerSSRForResponse`, `amendOneJourney` (parallel per journey) | Same as air-cancel |

All granular services take an optional `timeoutMs` only where the booking composite needs it: create-booking, purchase, purchase-status and ticket-status.

---

## Vendor Layer — `src/aerticket/`

| File | Purpose |
|------|---------|
| `auth.ts` | `getAccessToken(config, refreshToken, timeoutMs?)` posts `{ refresh }` to `endpoints.refreshToken` and returns `access`. No cache. |
| `aerticket-http.client.ts` | `postAerTicket<T>(config, endpoint, body, accessToken, headers?, timeoutMs?)`. Every AerTicket Flights call is a POST with `Authorization: Bearer <access>`. Also sends `traceId` and `uniqueKey` headers. |
| `aerticket-types.ts` | Raw vendor shapes with AerTicket's field names (snake_case and mixed case). Many responses mix fixed fields with **dynamic keys per `itinerary_key`**, read through `as` casts. |
| `aerticket-mappers.ts` | `buildReissueFields`, `CABIN_CLASS_TO_VENDOR`, `mapCabinClassFromVendor`, `mapAirport`, `mapFlightSegment(s)`, `mapSSROption` / `mapSSROptionToVendor`, `mapSeat` / `mapSeatToVendor`. Reuse these instead of writing new mappings. |

---

## Validators

One chain per route in `src/utils/validations/`. `check(key)` maps to `body(key)`; a leading `?` or `:` would map to query or param, but no route uses them.

| Shared chain | Rules |
|--------------|-------|
| `vendorListValidations` | `vendorList` is a non-empty array; `vendorCode`; **`credential.refreshToken` required**; `corporatedealCode` is an array (each with `airlineCode`, `dealCode`, `dealCodeType` ∈ TMC/Corporate/Agent); `fareTypes`, `includeAirlines` and `excludeAirlines` are arrays. `userId` and `password` are not required. |
| `reissueFieldsValidations` | `isReissue` optional boolean; `oldBookingId` and `oldItineraryId` required when `isReissue === true` |

Every route also requires `credentialType` ∈ {TEST, LIVE} and `uniqueKey`. Per-route rules are in [05-API-REFERENCE.md](05-API-REFERENCE.md). The composite routes validate loosely, because their shape is the gateway's contract. The services fail with a clear `CustomError` when something they need is missing.

---

## Error Handling Pattern and HTTP Status Codes

### Custom Error Class (`src/utils/CustomError.ts`)

`new CustomError(message, status?, reason?)`. `status` defaults to `null` and is treated as 500 later; `reason` carries vendor detail.

### Error Codes (`src/utils/error.util.ts`)

| Constant | Value | Used for |
|----------|-------|----------|
| `VALIDATION_FAILED` | 400 | Validation, missing `sessionKey` or `recordLocator` |
| `UNAUTHORIZED` | 401 | Missing refresh token (`auth.ts`) |
| `NOT_FOUND` | 404 | Ticket status not `success`; no booking detail |
| `INTERNAL_SERVER_ERROR` | 500 | Default |
| `SUPPLIER_ERROR` | 510 | `session_break`, vendor failure status |
| `UNEXPECTED_ERROR` | 520 | Defined, not used |
| `PRICE_CHANGED` | 530 | Defined, not used. Pricing returns `isPriceChanged` instead. |

Also used: 502 (token refresh returned no `access`) and 504 (search polling ran out). When AerTicket answers with an HTTP error, axios throws and `error.status` carries AerTicket's status code. The response then holds the axios message ("Request failed with status code 400"). AerTicket's error body appears only in the vendor log.

### Error Response Formats

The service has **three** error envelopes, with a variant on the second:

| Source | Shape |
|--------|-------|
| `validateRequest` | `{ success:false, status:400, message:"Validation error: <reasons>", errorInfo:[{uid, errorCode:400, errorMessage}] }` |
| Controller `catch`, granular routes | `{ success:false, status, message:"Something went wrong", reason: error.message }` plus internal error details. `CustomError.reason` (for example 07's `response_meta_data.errors`) is **not** included. |
| Controller `catch`, composite routes | `{ success:false, status, message:"Something went wrong", reason: error.reason or error.message }` plus internal error details |
| `errorHandler` (fallback) | `{ success:false, status, message: err.message, reason }` |

Sibling services (for example `Sabre-SOAP-Services`) pass errors to `errorHandler` with `next(err)`, so their `message` holds the real cause. Here the controllers answer directly with a generic `message`, so the gateway, which shows the vendor `message`, displays "Something went wrong". Error responses also include internal details that should be removed. See 09, AER-09 and AER-10.

---

## Logging Architecture

### Application Logging (`src/utils/logger.ts`)

Winston at level `info`, writing to the console (colorized) and to a daily-rotated file: `${APPLICATION_LOG_PATH}/app-%DATE%.log`, or `logs/app.log` when the path is unset. Format: `YYYY-MM-DD HH:mm:ss [level]: message`.

### Vendor API Logging (`src/utils/vendor-log.ts`)

`saveVendorLog(logData)` picks the mongoose model by `serviceName` and saves it. It is called in every granular service's `finally`, **without `await`**. Failures go to `console.error` and are swallowed. See [06-DATABASE-SCHEMA.md](06-DATABASE-SCHEMA.md).

### HTTP Request Logging (`src/utils/api.ts`)

Shared axios instance with keep-alive agents and a timeout from `EXTERNAL_API_TIMEOUT_IN_SECONDS` (none when unset).

- Request interceptor: logs the IST time and URL.
- Response interceptor: logs the duration.
- Error interceptor: logs the error and, when a response exists, the request URL, headers and body plus the response body and headers.
- `attachAxiosTiming(api)` records downstream calls for the timing log.

### Timing Logs (`src/utils/request-timing.ts`)

The same module exists in API-Gateway and every Crux supplier service, so lines can be joined on `traceId` and `uniqueKey`. It is only active on the search route. Output goes under `TIMING_LOG_PATH`, `APPLICATION_LOG_PATH` or `logs`:

- `timing/<SERVICE_NAME>/<date>/<time>_<traceId>.log`, one readable file per search;
- `timing-<SERVICE_NAME>-<date>.log`, combined JSON lines.

`SERVICE_NAME` defaults to `AER-Ticket`. Set `TIMING_LOG_ENABLED=false` to turn it off.

### Development File Logging (`src/utils/save-log.ts`)

`saveLogInFile(name, data)` writes `logs/dev-logs/<epoch>-<name>.log.json`, **only when `NODE_ENV === "DEVELOPMENT"`** (exact uppercase). Write errors are swallowed silently. If `logs/dev-logs/` does not exist (for example on a fresh clone, since `logs/` is git-ignored), nothing is written and no error appears.
