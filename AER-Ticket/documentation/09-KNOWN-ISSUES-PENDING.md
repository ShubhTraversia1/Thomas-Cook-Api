# 09 — Known Issues & Pending Tasks

Status as of **2026-11-30**. Handover deadline: **2026-12-31**.

## Known Issues and Pending Work

| ID | Issue | Status | Next step |
|----|-------|--------|-----------|
| AER-01 | **The service is not under version control.** `AER-Ticket/` has no git repository, so there is no history, no remote and no review trail. | Open | Create a repository, review the `.env*` files (the `.gitignore` lines for them are commented out) and `logs/`, push before handover, and give the receiving team access. |
| AER-02 | **The LIVE base URL is not configured.** `liveCreds.BASE_URL` in `src/configs/config.ts` is `""` with a TODO. Every `credentialType: "LIVE"` call fails. | Blocked on AerTicket / business | Get the production host from AerTicket, fill in `BASE_URL`, and confirm the LIVE endpoint paths are the same as TEST. |
| AER-03 | **Vendor code `AER` is a placeholder** awaiting business confirmation. TODOs sit in the gateway (`config/config.ts` `getBaseUrl`, `interfaces/common.interface.ts` `IProvider`, `utils/defaults.ts` `SUPPORTED_CABIN_CLASSES`, `core/vendor.helpers.ts` dev entry) and in this service (`DEFAULTS.SUPPLIER_CODE`). | Blocked on business | Confirm the code. Replace it in all of those places plus the gateway env keys `AERHost` / `AERPort`. Vendor logs and `Itinerary.provider` carry the code. |
| AER-04 | **SOTO-flag gating in the gateway vendor list is not implemented.** AerTicket should only be returned in `vendorList` when the request's SOTO flag is true. Today the only AER entry is the DEVELOPMENT-only fallback in `API-Gateway/src/core/vendor.helpers.ts`. | Open | Decide how the vendor-list API (Astra / TravelOne) returns the AER credential for SOTO requests. The SOTO gating needs a product decision and will touch the gateway; get explicit approval first, because gateway changes are restricted. |
| AER-05 | **The `fareType` search input has no source.** `search.validations.ts` requires `fareType`, and it must match an AerTicket fare-type `internal_name`. The gateway's common search request has no such field, so gateway searches without it fail with 400. | Product decision pending | Choose (a) the client sends `fareType` for SOTO searches (it passes through the gateway clone), or (b) AER-Ticket resolves a default itself from AerTicket's fare-types endpoint (not implemented or typed yet). |
| AER-06 | **Hold-then-confirm (09/13/14) and reprice (12) are not implemented.** Only immediate purchase (11) exists. Also not implemented: 04 upsell, 20 offline cancellation, the Misc, Wallet and Health endpoints. | Not started | Re-fetch the AerTicket OpenAPI spec first (see [10](10-SOPS-REFERENCE.md#sop-how-to-fetch-the-aerticket-api-spec)), then add the endpoints using the SOP. |
| AER-07 | **Reissue covers only the pax-info lookup (19).** The reissue flags are accepted by search, pricing, create-booking, purchase and airBooking, but the service has no route for the gateway's reissue/date-change URLs (`/api/dateChange/dateChangeSearch`, `/api/dateChange/airBooking`). | Partial | Build the gateway-shaped date-change routes inside this service (composite, like airBooking), mapping the gateway request to the reissue flags plus 19. |
| AER-08 | **The recLocInfo airlineCode change is pending.** Every other vendor's `recLocInfo` `type:"Airline"` entry carries the bare airline PNR plus `airlineCode` (portal requirement, 2026-09-28). AER-Ticket was deliberately left out, because its `Airline` entry holds the AerTicket `bookingId` that cancel and post-booking read back as `recordLocator`. | Pending (deliberately deferred) | Decide the target shape with the portal team, for example keep `bookingId` as the round-trip key and add `airlineCode` to the airline-PNR entry, then update `air-booking.service.ts#buildBookingResponse` and every reader of `recordLocator`. |
| AER-09 | **Error responses include internal details; remove.** Applies to every controller's error response. | Open | Drop the extra field from the 17 controllers' `catch` blocks, ideally as part of AER-10. |
| AER-10 | **The error envelope differs from the other services.** Controllers reply directly with `message: "Something went wrong"` and the real cause in `reason`. Granular routes also drop `CustomError.reason`. Siblings call `next(err)`, so `errorHandler` returns `message = err.message`. API-Gateway shows the vendor `message`, so AER failures appear as "Something went wrong". | Open | Change the controllers to `next(error)` (as `Sabre-SOAP-Services` does) and let `errorHandler` produce `{ success, status, message, reason }`. |
| AER-11 | **Test inventory: BLR-MAA has TEST inventory, DEL-BOM does not.** On the TEST account, DEL→BOM searches never complete (empty itinerary, no error, until the poll window runs out). BLR→MAA returned real 6E options (observed 2026-08-12). | Known environment limitation | Use BLR→MAA, or ask AerTicket which routes are seeded, for every TEST run. Do not treat an empty DEL→BOM result as a code bug. |

---

## Additional findings from the source review (2026-11-30)

These come from reading the code of AER-Ticket and the related API-Gateway files while writing this documentation. They have **not** been tested end to end.

| ID | Issue | Status | Next step |
|----|-------|--------|-----------|
| AER-12 | **Gateway pricing, fare rule, SSR and post-booking getSSR send a `journey[]`-shaped body, but these AER routes validate AerTicket-native top-level fields** (`sessionId` + `segments[]`; `sessionId`, `fareId`, `segmentId`; `bookingId`, `itineraryId`, `paxIds[]`). The route paths match, but through the gateway these calls fail validation (400) unless the client adds the native fields. Only search was tested through the gateway. | Open | Derive the native fields inside each AER route from the gateway body: `journey[0].itinerary[0].sessionKey`, `itinerary.key`, `airSegments[].key`, and for post-booking a ticket-status lookup by `recordLocator`. Same approach as airBooking. |
| AER-13 | **Gateway post-booking SSR expects `data.journey[0]`.** `API-Gateway/src/services/post-booking-ssr/post-booking-ssr.service.ts` treats a response without it as a failure, but `/api/postbooking/getSSR` returns `data.passengers[]`. The gateway's handling of the pricing and SSR response shapes has not been checked either. | Open | Map the 21 response (and check 05 and 06) into the gateway's journey shape inside this service. |
| AER-14 | **The gateway search timeout is shorter than AerTicket's polling.** The gateway sets `SEARCH_API_TIMEOUT_IN_SECONDS = 15` in SIT, STAGING, TCDEV, UAT and PRODUCTION; AER-Ticket polls 02 for up to about 120 s. Searches longer than 15 s are dropped by the gateway (no AER results) while AER keeps polling. | Open | Agree a budget: either shorten the AER window to fit (and return partial results), or have the gateway timeout raised for AER. A gateway change needs approval. |
| AER-15 | `npm run dev` needs **nodemon**, which is not in `package.json`. | Open | Add `nodemon` to `devDependencies` (package change, not done in this documentation pass). |
| AER-16 | Outside development, **AerTicket calls other than airBooking have no timeout** (`EXTERNAL_API_TIMEOUT_IN_SECONDS` is only set in `.env.development`). | Open | Add the key to every env file. |
| AER-17 | **Unimplemented gateway domains get a fake success.** The `/api` catch-all answers with `200 {"message":"AER Tickets API"}`, so a gateway call AER does not support (seat map, import PNR, ticket, split PNR, RBD, date change, air penalty, passive PNR, post-booking seat map) gets HTTP 200 with no `data` instead of a 404. | Open | Return 404 / 501 for unknown routes. |
| AER-18 | **The gateway only allows Economy for AER** (`SUPPORTED_CABIN_CLASSES.AER = ["ECONOMY"]`), so other cabins never reach this service, although it maps all four. | Business decision | Confirm which cabins SOTO should offer. |
| AER-19 | **`AERPort` exists only in the gateway's `.env.development`.** | Open | Add `AERHost` / `AERPort` per gateway environment at deployment. |
| AER-20 | **No indexes or TTL on vendor-log collections**; `requestDateTimeStamp` and `responseDateTimeStamp` are both the log-write time. | Open | Add `{ uniqueKey, traceId }` and `vendorRequest.booking_id` indexes plus a TTL policy; record the real request start time. |
| AER-21 | **airBooking only uses `journey[0].travellerDetails`**, and continues silently after 15 `In-Progress` polls (the result is then usually `Pending`). There is no rollback when a later step fails after 07 created a booking. | By design (mirrors Amadeus); document for ops | Ops: check AerTicket for bookings left without a purchase. Consider a status re-check endpoint. |
| AER-22 | **cancelPNR accepts AerTicket's cancellation charges automatically** (no confirm step) and does not poll for the final cancellation state. | By design | The business should confirm that automatic acceptance is acceptable. |
| AER-23 | **No tests, linter or CI** (same as the other Crux services). | Open | At minimum, add mapper unit tests for `aerticket-mappers.ts`, `mapPnrStatus` and `buildBookingResponse`. |
| AER-24 | AerTicket deprecated `razorpay_url` in favour of `gateway_url` (removal date 2026-11-01 in the vendor types). The code already prefers `gateway_url`. | Low | Remove the fallback once confirmed gone. |
| AER-25 | Pricing `priceBreakup[].noOfPassenger` is always `0`, because AerTicket gives unit prices per passenger type, not head counts. | Known limitation | Fill it from the caller's `paxDetail`, if a consumer needs it. |

---

## Features Not Yet Implemented

| Feature | AerTicket API | Notes |
|---------|---------------|-------|
| Fare upsell | 04 `/flights/fare-upsell/` | Optional |
| Check hold | 08 `/flights/check-hold` | Deprecated by the vendor; use the `isHoldA` / `isHoldWssr` pricing flags |
| Hold booking | 09 `/flights/hold-booking` | Hold-then-confirm |
| Repricing | 12 `/flights/repricing` | Reprice held tickets |
| Convert hold to ticket | 13 `/flights/convert-hold-to-ticket` | |
| Release hold | 14 `/flights/release-hold` | |
| Offline cancellation | 20 `/flights/request-offline-cancellation` | |
| Fare types, airport and airline lookup | Misc `GET /flights/fare-types`, `/flights/search_airport`, `/flights/search_airline` | `fare-types` could solve AER-05 |
| Wallet balance | `GET /flights/credit-balance` | Useful before Wallet purchases |
| Vendor health | `GET /flights/health/` | |

The endpoint paths for 04, 08, 09, 12, 13, 14, 20 and Misc/Wallet/Health come from `CLAUDE.md` (copied from the vendor spec). They are not in `src`; re-check them against the spec before building.

---

## Features Partially Implemented

| Feature | What works | What's missing |
|---------|-----------|----------------|
| Gateway integration | Search; booking, cancel and post-booking composites | Native-field bodies on pricing, fare rule, SSR and post-booking getSSR (AER-12, AER-13); reissue (AER-07); SOTO gating (AER-04); `fareType` (AER-05) |
| Reissue | Flags on 01, 05, 07, 11; route for 19 | Gateway date-change routes |
| Ancillaries | 06 fetch and selection echo in 07; 21 and 22 | Client must populate `selectedSSR` / `aerSelectedSSR` (pass-through fields) |
| Payment | Wallet (synchronous) | Online payment can only return a checkout URL with `Pending` |
| Real-data testing | Search, fare details, fare rule (TEST, BLR→MAA) | Pricing onwards only smoke-tested with a fake token |

---

## Architecture Decisions (made, keep unless revisited)

| Decision | Rationale |
|----------|-----------|
| Vendor gaps are handled inside this microservice, not in API-Gateway | The standing Crux convention: the gateway sends one common request per domain; each microservice adapts it, both for field derivation (cabin class, direct flag) and for multi-step flows behind one endpoint (booking, cancellation, post-booking). |
| `recordLocator` = AerTicket `bookingId` | It is the only key every post-booking AerTicket call needs (see AER-08) |
| No token cache | Stateless; one refresh call per request |
| Report vendor state in HTTP 200 instead of throwing | Mirrors Amadeus' `airBooking` and `cancelPNR` |
| `aerPostBookingSSR` field name | Avoids the gateway's `mapTravellerDetails` filtering of `*Preferences` fields |

## Architecture Decisions Still Pending

| Decision | Options |
|----------|---------|
| `fareType` source (AER-05) | Client field vs. default resolved from AerTicket fare types |
| SOTO gating (AER-04) | Vendor-list API returns AER only for SOTO requests vs. a gateway-side filter |
| Search time budget (AER-14) | Shorter AER polling vs. a longer gateway timeout for AER |
| Final vendor code (AER-03) | Business to confirm |
