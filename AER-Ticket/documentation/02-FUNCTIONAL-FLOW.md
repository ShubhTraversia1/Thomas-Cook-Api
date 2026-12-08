# 02 — End-to-End Functional Flows

## AerTicket's numbered workflow

AerTicket numbers its Flights endpoints `01`–`22` and expects them to be called roughly in that order. The **Search-and-Book** path implemented here is:

```
01 Start search ─▶ 02 Search data (poll) ─▶ 03 Fare details ─▶ (18 Fare rule)
      ─▶ 05 Updated pricing ─▶ (06 SSR) ─▶ 07 Create booking ─▶ 11 Purchase
      ─▶ 10 Purchase status (poll) ─▶ 15 Ticket status

Post-booking:  15 ─▶ 16 Cancellation charges ─▶ 17 Cancel ticket ─▶ 15
               15 ─▶ 21 Post-booking SSR fetch ─▶ 22 Post-booking SSR book ─▶ 15
Reissue:       01..05 with reissue flags ─▶ 19 Reissue pax info ─▶ 07 ─▶ 11 ─▶ 10 ─▶ 15
```

Not implemented: Hold-then-Confirm (09 hold → 13 convert or 14 release), 12 repricing, 04 upsell, 20 offline cancellation.

### Every vendor call does the same thing

All granular services follow one pattern:

1. `getConfig(request.credentialType)` picks the base URL and endpoint paths (TEST or LIVE).
2. `getAccessToken(config, vendorList[0].credential.refreshToken)` calls `POST /auth/token/refresh`. A missing token gives 401; a response with no `access` field gives 502.
3. `postAerTicket(config, endpoint, body, accessToken, { traceId, uniqueKey })` sends the call.
4. The service checks `response_meta_data.session_break`. If it is true, the service throws `CustomError(..., 510)`. The caller must restart from search.
5. The response is mapped to the normalized contract.
6. In `finally`, `saveVendorLog({... serviceName ...})` writes one MongoDB log entry.

So **every incoming request costs one extra token-refresh call**. Inside a composite route, each granular step mints its own token: a booking with 3 purchase-status polls makes 6 token calls.

### Where the IDs come from

| ID | First returned by | Needed by |
|----|-------------------|-----------|
| `session_id` → `sessionId` / `Itinerary.sessionKey` | 01 search | 02, 03, 18, 05, 06, 07, 11, 10. Valid 15 minutes (vendor docs, noted in `search.interface.ts`). |
| `itinerary_key` → `Journey.journeyKey` (e.g. `BLR_MAA_1809`) | 02 search data | 07 (`itineraries[]`); key into dynamic response objects |
| `segmentID` → `Itinerary.key` / `AirSegment.key` (search) | 02 | 03 |
| `fare_id` + per-fare `segment_id` | 03 fare details | 18, 05, 06, 07. Use **the pair exactly as 03 returned it** (see Flow 2). |
| `fare_id` → `Itinerary.key` (pricing) | 05 | 07 (via `airBooking`) |
| `booking_id` → `bookingId` = gateway `recordLocator` | 07 | 11, 10, 15, 16, 17, 21, 22, 19 (`oldBookingId`) |
| `itinerary_id` (UUID) → `bookingDetails[].itineraryId` | 15 | 16, 17, 21, 22, 19 (`oldItineraryId`) |
| pax `id` → `passengers[].id` = gateway `travellerId` | 15 | 16, 17 (`pax_ids`), 21, 22 |

---

## Flow 1: Flight Search (01 + 02 polling)

```
API-Gateway                 AER-Ticket                              AerTicket
   │ POST /api/flight/search    │                                       │
   │ (sectors, paxDetail,       │ requestTimingMiddleware (traceId)     │
   │  typeOfTrip, travelType,   │ searchValidations (fareType required) │
   │  maxStops, vendorList,     │                                       │
   │  fareType*)                │                                       │
   │───────────────────────────▶│  POST /auth/token/refresh             │
   │                            │──────────────────────────────────────▶│
   │                            │◀──────────────── { access, expires_at }
   │                            │  01 POST /flights/flight-search       │
   │                            │──────────────────────────────────────▶│
   │                            │◀──────────── { status, session_id }   │
   │                            │                                       │
   │                            │  loop attempt 1..40:                  │
   │                            │   02 POST /flights/flight-search-data │
   │                            │──────────────────────────────────────▶│
   │                            │◀── flight_search_response ────────────│
   │                            │   session_break? ─▶ 510               │
   │                            │   is_complete?   ─▶ stop polling      │
   │                            │   else wait 3 s                       │
   │                            │  after 40 attempts ─▶ 504             │
   │                            │                                       │
   │                            │  buildJourneys(): one Journey per     │
   │                            │  itinerary_key, one Itinerary per     │
   │                            │  flight+fare option                   │
   │                            │  addNearbyAirportDistance()           │
   │                            │  saveVendorLog(search) — one entry    │
   │◀── { success, data: { uniqueKey, traceId, journey[] } }            │
```

**Request building** (`buildStartFlightSearchRequest`):

| AerTicket field | Source |
|-----------------|--------|
| `flight_type` | `travelType` (`DOM` / `INT`) |
| `journey_type` | `typeOfTrip`: `ONEWAY`→`One Way`, `ROUNDTRIP`→`Round Trip`, `MULTICITY`→`Multi City` |
| `journey_details[]` | `sectors[]`: `origin`, `destination`, `departureDate` (DD-MM-YYYY) |
| `passenger_details` | `paxDetail.adults/children/infants` |
| `cabin_class` | `cabinClass` override, else `sectors[0].cabinClass`, else `Economy`, then mapped to the vendor name |
| `fare_type` | `fareType`. **Required, and the gateway has no source for it** (see 09, AER-05). |
| `preffered_airline` | `vendorList[0].includeAirlines` (at most 10, validated) |
| `is_direct_flight` | `isDirectFlight` override, else `maxStops === 0` (missing `maxStops` counts as 3, so false) |
| `combinational` | `combinational` (optional boolean) |
| `is_reissue`, `old_booking_id`, `old_itinerary_id` | Only sent when `isReissue === true` |

**Polling and timeouts**

- `DEFAULTS.SEARCH_POLL_INTERVAL_MS = 3000` and `SEARCH_POLL_MAX_ATTEMPTS = 40`, about 120 s of waiting plus call time. AerTicket leaves the interval to the caller. The values were widened from 15 × 2 s on 2026-08-12.
- No per-call timeout applies unless `EXTERNAL_API_TIMEOUT_IN_SECONDS` is set. Only `.env.development` sets it (40 s).
- When the window runs out: `CustomError("AerTicket search did not complete within the polling window", 504)`.
- **Gateway limit:** in every non-development gateway env file, `SEARCH_API_TIMEOUT_IN_SECONDS = 15`. Any AerTicket search that runs longer than 15 s is dropped by the gateway even though this service keeps polling (see 09, AER-14).
- Observed on TEST, 2026-08-12: BLR→MAA once completed in 3 polls (about 9 s) and once ran past 40 polls. DEL→BOM never completed because the TEST account has no inventory for that route.

**Output:** see the field mapping in [13-BUSINESS-RULES-ENGINE.md](13-BUSINESS-RULES-ENGINE.md). Search returns complete prices, because AerTicket includes `offerFare` and `Tax` on each option, but `priceBreakup` is `[]`.

---

## Flow 2: Fare Details (03) and Fare Rule (18)

```
Caller ─▶ POST /api/flight/fare-details { sessionId, segmentId }
          └─▶ 03 POST /flights/fare-details { session_id, segment_id }
          ◀── fares[] (fareId, segmentId, fareType, publishedFare, offeredFare,
                       discount, isRefundable, isFreeMealAvailable, fareBreakdown[])

Caller ─▶ POST /api/fare/farerules { sessionId, fareId, segmentId }
          └─▶ 18 POST /flights/get-fare-rule { session_id, fare_id, segment_id }
          ◀── { fareRule (HTML text), miniFareRules { reissue, cancellation, noShow, seatChargeable } }
```

**Gotcha, confirmed with real TEST data on 2026-08-12:** each fare option returned by 03 has its *own* `segmentId`. It is narrower, scoped to one leg, and differs from the search-level `segmentId` used to request 03. Always send `fareId` and `segmentId` together **as 03 returned them**. If a 03 `fareId` is paired with the search-level `segmentId`, AerTicket answers `session_break: true` even though the session is still alive. Whether 05 has the same rule has not been tested with real data.

---

## Flow 3: Pricing / Revalidation (05)

```
Caller ─▶ POST /api/pricing/airPricing { sessionId, segments:[{segmentId, fareId}], reissue fields? }
          └─▶ 05 POST /flights/air-pricing { session_id, segments:[{segment_id, fare_id}] }
          session_break ─▶ 510;  status !== "success" ─▶ 510
          ◀── { sessionId, isPriceChanged, journey[], airValidations,
                itineraryValidations, gstDetails }
```

- 05 is **mandatory** before booking. `isPriceChanged` comes from the vendor's `IsPriceChanged`.
- `journey[]` is rebuilt from `fareDetails[itinerary_key]` plus the dynamic `flight_air_pricing[itinerary_key]` segment block. Here `Itinerary.key` = `fare_id` (what booking needs) and `AirSegment.key` = `segmentID`.
- `airValidations` and `itineraryValidations` are 30+ vendor flags (for example passport or PAN required). They are passed through raw, and decide which passenger fields 07 will insist on.
- One `segments[]` entry per itinerary for non-combinational Round Trip / Multi City; one entry for One Way and for combinational searches.

---

## Flow 4: SSR — Pre-booking Ancillaries (06)

```
Caller ─▶ POST /api/ssr/getSSR { sessionId, segments[] }   (segments must equal what 05 received)
          └─▶ 06 POST /flights/flight-ssr { session_id, segments, version: 2 }
          ◀── itineraries[]: { itineraryKey, baggage{seg:[]}, meals{seg:[]},
                               seats{seg:{seatMap,rows,columns}}, specialServices{seg:[]},
                               ssrSegments[] }
```

A selected option must be sent back **whole** in 07. The client echoes the normalized `SSROption` / `Seat` objects in `passengers[].selectedSSR` (granular) or `travellerDetails[].selectedSSR` (gateway composite). `create-booking` maps them back to AerTicket field names and adds `selected: true` on seats.

---

## Flow 5: Granular booking routes (07, 11, 10, 15)

For direct callers and testing. The gateway uses Flow 6.

| Step | Route | AerTicket | Notes |
|------|-------|-----------|-------|
| 07 | `POST /api/booking/create-booking` | `/flights/create-booking` | Sends `session_id`, `segments`, `itineraries`, `pax_details[]`, `contact` and `gstDetails`. Dates `YYYY-MM-DD` become `YYYY-MM-DDT00:00:00.000Z`. `session_break` or a falsy `status` gives 510, with `response_meta_data.errors` as the reason. Returns `bookingId`, `sessionId` and `displayId` (FLT-XXXX-XXXX). |
| 11 | `POST /api/booking/purchase` | `/flights/purchase` | Sends `amount` (string), `payment_mode` (`Wallet` or `razorpay`), and optional `book_break` / `book_proceed`. Returns `gatewayUrl` (from `gateway_url`, falling back to the deprecated `razorpay_url`) and `paymentId`. Empty for Wallet. |
| 10 | `POST /api/booking/purchase-status` | `/flights/purchase-status` | Poll until `status` is no longer `In-Progress`. **Never throws on `failure` or `In-Progress`**: those are booking state. Returns per-itinerary `status` and `isSoftFail`, plus `bookBreak` and raw `bookBreakDetails` (fare or schedule change mid-booking; resume through 11 with `bookBreak` / `bookProceed`). |
| 15 | `POST /api/booking/ticket-status` | `/flights/ticket-status` | Needs only `bookingId`. Returns the full read-back: `bookingDetails[]` (airline/GDS PNR, status, `itineraryId`, `cancelAvailable`, `isReissueAvailable`, `postSSRAvailable`, `paxwiseCancel`), `fareDetails[]`, `passengers[]` with per-itinerary SSRs and cancellation state, `journey[]`, and the `access` lease. A vendor `status` other than `success` gives 404. |

---

## Flow 6: Gateway composite — `POST /api/booking/airBooking` (07 → 11 → poll 10 → 15)

```
API-Gateway                    AER-Ticket (air-booking.service.ts)                AerTicket
   │ POST /api/booking/airBooking │                                                 │
   │ { journey[]: { journeyKey,   │ sessionId = journey[0].itinerary[0].sessionKey  │
   │   itinerary[] (priced),      │   (missing ─▶ 400)                              │
   │   travellerDetails[] },      │                                                 │
   │   gstDetails, vendorList,    │                                                 │
   │   reissue fields? }          │                                                 │
   │─────────────────────────────▶│ 07 CreateBooking  (token + call, 90 s each)      │
   │                              │────────────────────────────────────────────────▶│
   │                              │◀── booking_id, session_id ──────────────────────│
   │                              │ 11 Purchase (paymentMode default "Wallet",      │
   │                              │    amount = Σ itinerary.totalPrice, 2 dp)       │
   │                              │────────────────────────────────────────────────▶│
   │                              │◀── gateway_url? ────────────────────────────────│
   │                              │                                                 │
   │                              │ gateway_url present?                            │
   │                              │   └─ yes: 15 TicketStatus ─▶ pnrStatus "Pending"│
   │                              │           + paymentGatewayUrl ─▶ respond        │
   │                              │                                                 │
   │                              │ loop attempt 1..15:                             │
   │                              │   10 PurchaseStatus ───────────────────────────▶│
   │                              │   status !== "In-Progress" ─▶ stop              │
   │                              │   else wait 2 s                                 │
   │                              │ (exhausted ─▶ continue anyway, no error)        │
   │                              │ 15 TicketStatus ───────────────────────────────▶│
   │                              │ buildBookingResponse()                          │
   │◀── { success:true, data:{ uniqueKey, traceId, journey[] } } (HTTP 200)         │
```

**Input mapping**

- `segments` = for each `journey[].itinerary[]`: `{ segmentId: itinerary.airSegments[0].key || itinerary.key, fareId: itinerary.key }`. Built for the **priced** itinerary, where `Itinerary.key` = `fare_id` and `AirSegment.key` = `segmentID`.
- `itineraries` = `journey[].journeyKey`.
- `passengers` = `journey[0].travellerDetails` only, mapped as described in [13](13-BUSINESS-RULES-ENGINE.md). Travellers on later journeys are ignored.
- `contact` = the lead `ADT` traveller's `contactDetails` (`isdCode`, `mobile` or `phone`, `email`).
- `gstDetails`: `fullName`→`name`, `emailAddress`→`email`, `workPhone` or `homePhone`→`phone`, `gstNumber`, `addressLine1 + addressLine2`→`address`.
- Ancillaries come only from the pass-through `travellerDetails[].selectedSSR`. The gateway's GDS-style `seatPreferences`, `mealPreferences` and so on are ignored.

**Timeouts and polling**

- Every call in this route, token refresh included, uses `DEFAULTS.BOOKING_API_TIMEOUT_MS = 90000`.
- Purchase-status polling: `PURCHASE_POLL_MAX_ATTEMPTS = 15` × `PURCHASE_POLL_INTERVAL_MS = 2000`, about 30 s of waiting plus call time.
- If the status is still `In-Progress` after 15 polls, the route **does not fail**. It reads 15 and maps whatever status AerTicket reports, which is typically `Pending`.
- A thrown error at any step (for example 07 rejecting missing passenger fields) returns non-200 from this route **with no rollback** of earlier steps. A booking created by 07 but never purchased stays on AerTicket's side.

**Output** (`buildBookingResponse`): one entry per ticket-status journey, each with `status: { pnrStatus, paymentStatus }`, `errorInfo`, `recLocInfo` and `travellerDetails`. The rules are in [13](13-BUSINESS-RULES-ENGINE.md). `recLocInfo = [{ type:"Airline", pnr: bookingId }, { type:"AirlinePNR", pnr: airlinePnr }?]`.

---

## Flow 7: Granular cancellation routes (16, 17)

| Step | Route | AerTicket | Notes |
|------|-------|-----------|-------|
| 16 | `POST /api/cancel/cancellation-charges` | `/flights/cancellation-charges` | Sends `booking_id`, `itinerary_id` (UUID from 15) and `pax_ids`. No session. Returns `cancellationCharge`, `refundAmount`, `currency`, `status` and `info`. AerTicket requires 16 before 17. |
| 17 | `POST /api/cancel/cancel-ticket` | `/flights/cancel-ticket` | Same IDs plus `remarks`. Full or passenger-wise cancellation, depending on `pax_ids`. The response is only an acknowledgement; read 15 for the final `cancellationStatus`. Does not throw on non-`success` status values. |

---

## Flow 8: Gateway composite — `POST /api/cancel/cancelPNR` (15 → 16 → 17 → 15)

```
API-Gateway (cancel / auto-cancellation)     AER-Ticket (air-cancel.service.ts)        AerTicket
   │ { journey[]: { origin, destination,        │                                          │
   │   itinerary[]: { recordLocator=bookingId,  │  for EVERY journey × itinerary,          │
   │   cancelType, cancelRemarks,               │  in parallel (Promise.all):              │
   │   travellerDetails[{travellerId}] } } }    │                                          │
   │───────────────────────────────────────────▶│ 15 TicketStatus(bookingId) ─────────────▶│
   │                                            │   itineraryKey = journey whose origin/   │
   │                                            │   destination match, else first          │
   │                                            │   bookingDetail ─▶ itineraryId           │
   │                                            │   paxIds = all passengers if cancelType  │
   │                                            │   is empty/"ALL" or no travellerDetails, │
   │                                            │   else travellerDetails[].travellerId    │
   │                                            │ 16 CancellationCharges ─────────────────▶│
   │                                            │ 17 CancelTicket (remarks default         │
   │                                            │    "Cancelled via API-Gateway") ────────▶│
   │                                            │ 15 TicketStatus (final state) ──────────▶│
   │◀── { status, message, journeyKey, journey[] }                                         │
```

- **No polling.** Each step runs once. The final 15 shows whatever AerTicket reports at that moment; it may still be processing.
- **No confirmation step.** The charges from 16 are accepted automatically and only reported in `message`: `"<17 info> | Cancellation charge: <charge> <currency>, refund: <refund> <currency>"`.
- Timeouts: the default axios timeout (`EXTERNAL_API_TIMEOUT_IN_SECONDS`, unset outside development). The 90 s booking timeout does **not** apply here.
- `status` = the first non-`success` result if there is one, else the first result. `message` joins every itinerary's message with `||`.
- A missing `recordLocator` gives 400. A booking with no `bookingDetails` gives 404.

---

## Flow 9: Reissue (19 plus reissue flags)

AerTicket reissue is a variant of the whole Search-and-Book flow:

```
01/02 search  (isReissue, oldBookingId, oldItineraryId)
  ─▶ 03 ─▶ (18) ─▶ 05 pricing (same reissue fields)
  ─▶ 19 POST /api/flight/reissue-pax-info { oldBookingId, oldItineraryId }
        └─▶ /flights/get-reissue-pax-info/ { old_booking_id, old_itinerary_id, is_reissue:true }
        ◀── passengers[], contact, gstDetails from the original booking
  ─▶ 07 create-booking (reissue fields + passengers/contact/gst from 19)
  ─▶ 11 purchase (reissue fields) ─▶ 10 ─▶ 15
```

- `search`, `pricing`, `create-booking`, `purchase` and `airBooking` accept `isReissue`, `oldBookingId` and `oldItineraryId`. `buildReissueFields()` forwards them only when `isReissue === true`. Validation requires the two IDs when `isReissue` is true.
- **Only 19 has its own route.** No route answers the gateway's reissue URLs (`/api/dateChange/dateChangeSearch`, `/api/dateChange/airBooking`), so reissue through the gateway is not wired (09, AER-07).

---

## Flow 10: Post-booking SSR (21, 22) and the gateway composite

Granular routes:

| Step | Route | AerTicket | Notes |
|------|-------|-----------|-------|
| 21 | `POST /api/postbooking/getSSR` | `/flights/post-booking-ssr/fetch` | Sends `bookingId`, `itineraryId` and `paxIds`. Returns per-passenger, per-itinerary baggage, meals, seats and special services, plus blocked segment lists. Only allowed when 15 shows `postSSRAvailable`. |
| 22 | `POST /api/postbooking/post-booking-ssr/book` | `/flights/post-booking-ssr/book` | `selections[paxId][itineraryKey][journeySegment] = { baggage?, meal?, seat?, specialServices?[] }`. At most one baggage, meal or seat per segment; special services can be several. Each itinerary always sends all four keys (`{}` when empty). `ssrId` must be echoed from 21. `success` can still mean Pending; read 15 for the final state. |

Gateway composite: `POST /api/postbooking/airBooking` (15 → 22 → 15), in `post-booking-amendment.service.ts`:

```
for EVERY journey (parallel):
  15 TicketStatus(journey.recordLocator = bookingId)
     itineraryKey by origin/destination match, else first ─▶ itineraryId
  selections = travellerDetails[].aerSelectedSSR[itineraryKey]   (keyed by travellerId = AerTicket pax id)
  selections empty?  ─▶ skip 22, message "No AerTicket-supported ancillary selection present — nothing to book."
  else 22 PostBookingSSRBook
  15 TicketStatus (final)
  journey.travellerDetails[] = { travellerId, title, firstName, lastName, aerPostBookingSSR[] }
```

`aerPostBookingSSR` deliberately avoids the names `seatPreferences`, `mealPreferences`, `baggagePreferences` and `ffwdPreferences`. The gateway's `mapTravellerDetails` filters fields with those names on every post-booking response.

---

## Data Flow Summary

| Flow | AerTicket calls per request | MongoDB log entries (`serviceName`) | Timeout per call |
|------|-----------------------------|-------------------------------------|------------------|
| Search | token + 01 + up to 40 × 02 | 1 × `search` | `EXTERNAL_API_TIMEOUT_IN_SECONDS` or none |
| Fare details / fare rule / pricing / SSR | token + 1 | 1 (`fare_details` / `fare_rule` / `air_pricing` / `ssr`) | same |
| airBooking | (token + 07) + (token + 11) + N × (token + 10) + (token + 15) | `air_booking`, `purchase`, N × `purchase_status`, `ticket_status` | 90 s |
| cancelPNR (per itinerary) | (token + 15) + (token + 16) + (token + 17) + (token + 15) | 2 × `ticket_status`, `cancellation_charges`, `cancel_ticket` | default |
| postbooking airBooking (per journey) | (token + 15) + [token + 22] + (token + 15) | 2 × `ticket_status`, [`post_booking_ssr_book`] | default |
| reissue-pax-info | token + 19 | `reissue_pax_info` | default |

### Test status (from development notes, 2026-08-12, not re-run for this documentation)

| Area | Status |
|------|--------|
| Search (direct and through the gateway), fare details, fare rule | Tested with a real TEST refresh token on BLR→MAA |
| Pricing, SSR, booking chain, ticket status, cancellation, reissue, post-booking SSR, all three composites | Smoke-tested only: the request was built and reached AerTicket's auth step with a fake token. Not tested end to end with real data. |
