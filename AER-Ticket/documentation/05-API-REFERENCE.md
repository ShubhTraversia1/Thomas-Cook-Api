# 05 — Complete REST API Catalog

## Base Configuration

| Item | Value |
|------|-------|
| Base URL | `http://<host>:5008` |
| Content type | `application/json` |
| Method | `POST` for every business route |
| Envelope (success) | `{ "success": true, "status": 200, "message": "<text>", "data": { ... } }` |
| Envelope (errors) | See [04-BACKEND-TECHNICAL-GUIDE.md](04-BACKEND-TECHNICAL-GUIDE.md#error-response-formats) |
| Unknown `/api/*` path | `200 {"message":"AER Tickets API"}` (catch-all, not a 404) |

There is no Postman collection or OpenAPI file for this service yet. The examples below are trimmed. `<refresh-token>` is a placeholder; never paste a real token into docs or tickets.

### Common request block (every route)

Every request extends `SystemDetails` (`src/interfaces/common.interface.ts`):

| Field | Required | Notes |
|-------|----------|-------|
| `credentialType` | yes | `TEST` or `LIVE`. Picks the AerTicket host. |
| `uniqueKey` | yes | Correlation key; stored on every vendor log |
| `traceId` | no | Correlation ID; stored on vendor logs. Search generates one if it is missing. |
| `typeOfTrip` | search, airBooking | `ONEWAY`, `ROUNDTRIP` or `MULTICITY` |
| `travelType` | search, airBooking | `DOM` or `INT` |
| `systemEntity`, `systemName`, `corpCode`, `requestorCode`, `empCode` | no | Passed through; `systemEntity` is logged |
| `vendorList[]` | yes | At least one entry. Only `vendorList[0]` is used. |
| `vendorList[].vendorCode` | yes | `AER` from the gateway |
| `vendorList[].credential.refreshToken` | yes | AerTicket agency refresh token |
| `vendorList[].corporatedealCode` | yes (array, may be empty) | Each item: `airlineCode`, `dealCode`, `dealCodeType` ∈ TMC/Corporate/Agent. Not used by AerTicket. |
| `vendorList[].fareTypes`, `includeAirlines`, `excludeAirlines` | yes (arrays) | `includeAirlines` → `preffered_airline` (at most 10) on search |

```json
"vendorList": [{
  "vendorCode": "AER",
  "credential": { "refreshToken": "<refresh-token>" },
  "corporatedealCode": [], "fareTypes": [], "includeAirlines": [], "excludeAirlines": []
}]
```

Reissue fields, accepted by search, pricing, create-booking, purchase and airBooking: `isReissue` (boolean); `oldBookingId` and `oldItineraryId` (required when `isReissue` is true).

---

## Flight Search

### POST `/api/flight/search`

**AerTicket:** 01 `/flights/flight-search`, then 02 `/flights/flight-search-data` polled up to 40 × 3 s. **Gateway:** yes.

| Field | Required | Notes |
|-------|----------|-------|
| `sectors[]` | yes | `origin`, `destination`, `departureDate` (`DD-MM-YYYY`, strict), optional `cabinClass` (`Economy`, `Business`, `PremiumEconomy`, `First`) |
| `paxDetail` | yes | `adults` ≥ 1, `children` ≥ 0, `infants` ≥ 0 |
| `fareType` | **yes** | Must match an AerTicket fare-type `internal_name`. The gateway has no source for it (09, AER-05). |
| `cabinClass` | no | Overrides `sectors[0].cabinClass` |
| `isDirectFlight` | no | Overrides `maxStops === 0` |
| `maxStops` | no | Integer ≥ 0 |
| `combinational` | no | Round Trip / Multi City: combine legs into one itinerary |

```json
{
  "typeOfTrip": "ONEWAY", "credentialType": "TEST", "travelType": "DOM",
  "uniqueKey": "u-123", "traceId": "t-123", "fareType": "<fare-type internal_name>",
  "sectors": [{ "origin": "BLR", "destination": "MAA", "departureDate": "18-12-2026", "cabinClass": "Economy" }],
  "paxDetail": { "adults": 1, "children": 0, "infants": 0 },
  "maxStops": 0,
  "vendorList": [ { "vendorCode": "AER", "credential": { "refreshToken": "<refresh-token>" }, "corporatedealCode": [], "fareTypes": [], "includeAirlines": [], "excludeAirlines": [] } ]
}
```

**Response `data`:** `{ uniqueKey, traceId, journey: Journey[] }`. Each journey is `{ journeyKey (= itinerary_key), origin, destination, itinerary[] }`. Each itinerary carries `key` (= `segmentID`), `sessionKey` (= `session_id`), `baseFare`, `taxes`, `totalPrice`, `currency`, `provider: "AER"`, `valCarrier`, `refundableFare`, `fareType`, `priceBreakup: []` and `airSegments[]`. Each segment's departure and arrival carry `nearbyDistanceKm` / `searchedAirport` (null unless a nearby airport was substituted).

**Errors:** 400 validation; 401 missing token; 510 session not created or `session_break`; 504 polling window exhausted.

---

## Fare Details

### POST `/api/flight/fare-details`

**AerTicket:** 03 `/flights/fare-details`. **Gateway:** no.

| Field | Required | Notes |
|-------|----------|-------|
| `sessionId` | yes | From search `sessionKey` |
| `segmentId` | yes | From search itinerary `key` |

**Response `data`:** `{ uniqueKey, traceId, sessionId, fares: [{ fareId, segmentId, fareType, supplierFareType, publishedFare, offeredFare, discount, currency, isRefundable, isFreeMealAvailable, isUpsellAllowed, fareBreakdown:[{ passengerType, baseFare, tax }] }] }`

Use each fare's own `fareId` + `segmentId` pair in later calls.

---

## Fare Rules

### POST `/api/fare/farerules`

**AerTicket:** 18 `/flights/get-fare-rule`. **Gateway:** the path matches `fareRule.service.ts`, but this route needs the AerTicket-native fields below (09, AER-12).

| Field | Required |
|-------|----------|
| `sessionId`, `fareId`, `segmentId` | yes |

**Response `data`:** `{ uniqueKey, traceId, fareRule: "<html/text>", miniFareRules: { reissue[], cancellation[], noShow[], seatChargeable[] } }`

---

## Air Pricing

### POST `/api/pricing/airPricing`

**AerTicket:** 05 `/flights/air-pricing`. **Gateway:** the path matches `airPricing.service.ts`; the body is AerTicket-native (09, AER-12).

| Field | Required | Notes |
|-------|----------|-------|
| `sessionId` | yes | |
| `segments[]` | yes | `{ segmentId, fareId }`, at least one |
| reissue fields | no | |

```json
{ "credentialType": "TEST", "uniqueKey": "u-123", "sessionId": "<session_id>",
  "segments": [{ "segmentId": "<segment_id from 03>", "fareId": "<fare_id from 03>" }],
  "vendorList": [ ... ] }
```

**Response `data`:** `{ uniqueKey, traceId, sessionId, isPriceChanged, journey[] (itinerary.key = fare_id, priceBreakup per passenger type with noOfPassenger 0), airValidations {...raw}, itineraryValidations {...raw}, gstDetails | null }`

**Errors:** 510 on `session_break` or a non-`success` status.

---

## SSR (Pre-booking Ancillaries)

### POST `/api/ssr/getSSR`

**AerTicket:** 06 `/flights/flight-ssr` (sent with `version: 2`). **Gateway:** the path matches `ssr.service.ts`; the body is AerTicket-native (09, AER-12).

| Field | Required | Notes |
|-------|----------|-------|
| `sessionId` | yes | |
| `segments[]` | yes | Must be identical to the pricing `segments` |

**Response `data`:** `{ uniqueKey, traceId, sessionId, itineraries: [{ itineraryKey, baggage{journeySegment: SSROption[]}, meals{...}, seats{journeySegment: {seatMap:[{row, seats: Seat[]}], rows, columns}}, specialServices{...}, ssrSegments[] }] }`

`SSROption` = `{ code, weight?, unit?, description, quantity?, price, currency, ssrId, applicablePax[], status, emdNumber }`. `Seat` = `{ code, description?, isBooked, price, seatType, info?, currency, ssrId?, applicablePax?, status?, emdNumber? }`.

---

## Booking — granular routes

### POST `/api/booking/create-booking`

**AerTicket:** 07 `/flights/create-booking`.

| Field | Required | Notes |
|-------|----------|-------|
| `sessionId` | yes | |
| `segments[]` | yes | Same as pricing |
| `itineraries[]` | yes | `itinerary_key` values |
| `passengers[]` | yes | `type` ∈ `adults`/`child`/`infant`; `title`, `firstName`, `lastName`; `gender` ∈ `Male`/`Female`. Optional: `dob`, `passportExpiry` (validated as `YYYY-MM-DD`, sent as `YYYY-MM-DDT00:00:00.000Z`), `passport`, `passportIssueDate`, `passportIssueCountryCode`, `nationality`, `pan`, `ffn`, `profileId`, `documentId`, `docIssueDate`, `docExpDate`, `aii`, `selectedSSR{itineraryKey:{journeySegment:{seat?, baggage?, meal?, specialServices?[]}}}` |
| `contact` | yes | `phoneCode`, `phone`, `email` (valid email) |
| `gstDetails` | no | `name`, `email`, `phone`, `phoneCode`, `gstNumber`, `address` |
| reissue fields | no | |

**Response `data`:** `{ uniqueKey, traceId, sessionId, bookingId, displayId }`. **Errors:** 510 with the vendor's message; the vendor's field errors go to the log only (see 04).

### POST `/api/booking/purchase`

**AerTicket:** 11 `/flights/purchase`.

| Field | Required | Notes |
|-------|----------|-------|
| `sessionId`, `bookingId` | yes | |
| `amount` | yes | String, for example `"3396.00"` |
| `paymentMode` | yes | `Wallet` or `razorpay` |
| `bookBreak`, `bookProceed` | no | Resume after a `bookBreak` from purchase-status |

**Response `data`:** `{ uniqueKey, traceId, status (boolean), gatewayUrl, paymentId }`

### POST `/api/booking/purchase-status`

**AerTicket:** 10 `/flights/purchase-status`. Required: `sessionId`, `bookingId`.

**Response `data`:** `{ uniqueKey, traceId, status ("success" | "failure" | "In-Progress"), info, displayId, isSoftFail, bookBreak, bookBreakDetails {...raw}, itineraries:[{ itineraryKey, status, isSoftFail }] }`. A `failure` comes back as HTTP 200 data, not an error.

### POST `/api/booking/ticket-status`

**AerTicket:** 15 `/flights/ticket-status`. Required: `bookingId`.

**Response `data`:** `{ uniqueKey, traceId, status, sessionId, bookingId, bookedAt, displayId, organizationDetails, contact, gstDetails, bookingDetails[], fareDetails[], passengers[], journey[], access{status, info} }`

- `bookingDetails[]` = `{ itineraryKey, airlinePnr, gdsPnr, date, status, isSoftFail, error, warning, itineraryId, isReissueAvailable, cancelAvailable, postSSRAvailable, paxwiseCancel, holdValidTill, trip }`.
- `passengers[]` = `{ id, type, title, firstName, lastName, nationality, gender, dob, passport..., pan, itineraries:[{ itineraryKey, ssr[], supplierTicketId, supplierPaxId, supplierTicketNumber, cancellationStatus, cancellationInfo }] }`.
- Logos, banners and barcodes from the vendor response are deliberately left out.

**Errors:** 404 when the vendor status is not `success`.

---

## Booking — gateway composite

### POST `/api/booking/airBooking`

**AerTicket:** 07 → 11 → poll 10 (15 × 2 s) → 15, each call with a 90 s timeout. **Gateway:** yes (`airBooking.service.ts`). Flow details: [02 Flow 6](02-FUNCTIONAL-FLOW.md#flow-6-gateway-composite--post-apibookingairbooking-07--11--poll-10--15).

| Field | Required | Notes |
|-------|----------|-------|
| `typeOfTrip`, `travelType`, `credentialType`, `uniqueKey`, `vendorList` | yes | |
| `journey[]` | yes | `{ journeyKey, origin, destination, itinerary[] (priced: key = fare_id, sessionKey, totalPrice, airSegments[].key = segmentID), travellerDetails[] }` |
| `journey[0].itinerary[0].sessionKey` | yes (checked in service, 400) | |
| `journey[].travellerDetails[]` | yes (non-empty) | Gateway `ITraveller`: `type` (ADT/CHD/INF), `title`, `firstName`, `lastName`, `dob`, `gender`, `passportDetails{number, issuingCountry, expiryDate}`, `nationality`, `frequentFlyer[0].ffNumber`, `contactDetails{isdCode, mobile|phone, email}`, **`selectedSSR`** (AerTicket pass-through). Only `journey[0]`'s travellers are used. |
| `gstDetails` | no | `fullName`, `emailAddress`, `workPhone`/`homePhone`, `gstNumber`, `addressLine1/2` |
| `paymentMode` | no | Defaults to `Wallet`; `razorpay` gives a Pending result with a checkout URL |
| reissue fields | no | |

**Response `data`:**

```json
{
  "uniqueKey": "u-123", "traceId": "t-123",
  "journey": [{
    "journeyKey": "BLR_MAA_1812", "origin": "BLR", "destination": "MAA",
    "itinerary": [ { "...": "rebuilt from ticket status" } ],
    "status": { "pnrStatus": "Confirm", "paymentStatus": "Paid" },
    "errorInfo": null,
    "recLocInfo": [ { "type": "Airline", "pnr": "<AerTicket bookingId>" },
                    { "type": "AirlinePNR", "pnr": "<airline PNR>" } ],
    "travellerDetails": [ { "travellerId": "<AerTicket pax id>", "type": "ADT", "...": "..." } ],
    "paymentGatewayUrl": "<only when purchase returned a gateway URL>"
  }]
}
```

---

## Cancellation — granular routes

### POST `/api/cancel/cancellation-charges`

**AerTicket:** 16 `/flights/cancellation-charges`. Required: `bookingId`, `itineraryId` (UUID from ticket-status), `paxIds[]` (at least one).

**Response `data`:** `{ uniqueKey, traceId, status, cancellationCharge, currency, refundAmount, info }`

### POST `/api/cancel/cancel-ticket`

**AerTicket:** 17 `/flights/cancel-ticket`. Required: `bookingId`, `itineraryId`, `remarks`, `paxIds[]`.

**Response `data`:** `{ uniqueKey, traceId, status, info }`. This is an acknowledgement only; read ticket-status for the result.

---

## Cancellation — gateway composite

### POST `/api/cancel/cancelPNR`

**AerTicket:** 15 → 16 → 17 → 15 per itinerary, all itineraries in parallel, no polling. **Gateway:** yes (`cancel.service.ts`, `auto-cancellation.service.ts`).

| Field | Required | Notes |
|-------|----------|-------|
| `credentialType`, `uniqueKey`, `vendorList` | yes | |
| `journey[]` | yes | `{ origin, destination, itinerary[] }` |
| `journey[].itinerary[].recordLocator` | yes | AerTicket `bookingId` (from booking `recLocInfo`) |
| `journey[].itinerary[].cancelType` | no | Empty or `ALL` cancels every passenger; any other value uses `travellerDetails` |
| `journey[].itinerary[].travellerDetails[].travellerId` | no | AerTicket pax ids |
| `journey[].itinerary[].cancelRemarks` | no | Default `"Cancelled via API-Gateway"` |

**Response `data`:** `{ uniqueKey, traceId, status, message ("<info> | Cancellation charge: …, refund: …" joined by " || "), journeyKey, journey[] (from the final ticket-status) }`

---

## Reissue

### POST `/api/flight/reissue-pax-info`

**AerTicket:** 19 `/flights/get-reissue-pax-info/`. Required: `oldBookingId`, `oldItineraryId`.

**Response `data`:** `{ uniqueKey, traceId, passengers:[{ type, title, firstName, lastName, gender, dob, passport, passportExpiry, passportIssueDate, passportIssueCountryCode, isLeadPax }], contact, gstDetails | null }`. Feed these into create-booking (or airBooking) with `isReissue: true`.

---

## Post-booking SSR — granular routes

### POST `/api/postbooking/getSSR`

**AerTicket:** 21 `/flights/post-booking-ssr/fetch`. **Gateway:** the path matches `post-booking-ssr.service.ts`, but the request and response shapes differ (09, AER-12 and AER-13). Required: `bookingId`, `itineraryId`, `paxIds[]`.

**Response `data`:** `{ uniqueKey, traceId, status, info, passengers:[{ paxId, firstName, lastName, itineraries:[{ itineraryKey, baggage{}, meals{}, seats{}, specialServices{}, blockedBaggageSegments[], blockedMealSegments[], blockedSeatSegments[], blockedSpecialServiceSegments[] }] }] }`

### POST `/api/postbooking/post-booking-ssr/book`

**AerTicket:** 22 `/flights/post-booking-ssr/book`. Required: `bookingId`, `itineraryId`, and `selections` (non-empty object):

```json
"selections": {
  "<paxId>": { "<itineraryKey>": { "<journeySegment>": {
      "baggage": { "code": "...", "description": "...", "price": 0, "currency": "INR", "ssrId": "<from 21>" },
      "meal": { "...": "..." },
      "seat": { "...": "...", "isBooked": false, "seatType": 1, "info": "..." },
      "specialServices": [ { "...": "..." } ] } } }
}
```

**Response `data`:** `{ uniqueKey, traceId, status, info }`. `success` can still mean Pending.

---

## Post-booking — gateway composite

### POST `/api/postbooking/airBooking`

**AerTicket:** 15 → 22 (only if selections exist) → 15, per journey in parallel. **Gateway:** yes (`post-booking.service.ts`).

| Field | Required | Notes |
|-------|----------|-------|
| `credentialType`, `uniqueKey`, `vendorList` | yes | |
| `journey[].recordLocator` | yes | AerTicket `bookingId` |
| `journey[].origin`, `destination` | used | Match the itinerary in ticket-status (falls back to the first itinerary) |
| `journey[].travellerDetails[].travellerId` | used | AerTicket pax id |
| `journey[].travellerDetails[].aerSelectedSSR` | used | `{ itineraryKey: { journeySegment: { baggage?, meal?, seat?, specialServices?[] } } }`, items echoed from getSSR |

**Response `data`:** `{ uniqueKey, traceId, status, message, journey:[{ ...ticket-status journey, travellerDetails:[{ travellerId, title, firstName, lastName, aerPostBookingSSR: PaxJourneySSR[] }] }] }`. When no selection is present: `status: "success"` and the message "No AerTicket-supported ancillary selection present — nothing to book."

---

## Prometheus Metrics

### GET `/metrics`

prom-client default Node.js process metrics. No custom metrics.

## Catch-all

### ANY `/api/*` (unmatched)

Returns `200 {"message":"AER Tickets API"}`. Useful as a liveness probe, but it means a mistyped route never returns 404.
