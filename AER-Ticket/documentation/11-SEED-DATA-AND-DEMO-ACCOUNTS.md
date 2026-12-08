# 11 — Seed Data & Demo Accounts

> This file partly applies. AER-Ticket has no user accounts, no seed scripts and no master data of its own. It covers what a tester needs instead: test credentials, routes with TEST inventory, and sample calls.

## Seeded User Accounts

**N/A.** The service has no login or user store. Callers are identified only by the `vendorList` credential and the correlation keys.

---

## Test Credentials

| Credential | Where it comes from |
|------------|---------------------|
| AerTicket TEST refresh token | Gateway vendor list. In local development, the DEVELOPMENT-only fallback entry in `API-Gateway/src/core/vendor.helpers.ts`. Ask the platform team for a token when calling AER-Ticket directly. |
| AerTicket docs portal login | Platform team (see [10](10-SOPS-REFERENCE.md#sop-how-to-fetch-the-aerticket-api-spec)) |

Never put real tokens into this repository, docs, tickets or committed test files. When testing, delete `logs/dev-logs/*`, `logs/app*.log` and gateway local logs afterwards, because request bodies (which include the token) can appear in error logs.

---

## TEST Inventory

| Route | TEST inventory | Observation (2026-08-12) |
|-------|----------------|--------------------------|
| **BLR → MAA** | **Yes** | Completed in 3 polls (about 9 s); 7 real 6E options, ₹3,396–3,749. A later run took longer than 40 polls, so TEST timing varies. |
| DEL → BOM | **No** | Four tries (two dates, direct and connecting, 30 s and 120 s windows): itinerary key created, always empty, no error, ends with 504 |

Use BLR→MAA (or a route AerTicket confirms is seeded) for every TEST flow.

---

## How to Test the API

### Step 1: Search (direct to AER-Ticket)

```bash
curl -s http://localhost:5008/api/flight/search -H "Content-Type: application/json" -d '{
  "typeOfTrip":"ONEWAY","credentialType":"TEST","travelType":"DOM",
  "uniqueKey":"test-u-1","traceId":"test-t-1",
  "fareType":"<fare-type internal_name>",
  "sectors":[{"origin":"BLR","destination":"MAA","departureDate":"<DD-MM-YYYY>","cabinClass":"Economy"}],
  "paxDetail":{"adults":1,"children":0,"infants":0},
  "vendorList":[{"vendorCode":"AER","credential":{"refreshToken":"<refresh-token>"},
                 "corporatedealCode":[],"fareTypes":[],"includeAirlines":[],"excludeAirlines":[]}]
}'
```

`fareType` must be one of the agency's AerTicket fare types. `"Regular"` was used in a 2026-08-12 test; confirm current values from AerTicket's fare-types endpoint.

### Step 2: Fare details → fare rule → pricing

1. From the search response, take `journey[i].itinerary[j].sessionKey` and `.key`, then call `POST /api/flight/fare-details` with `{ sessionId, segmentId }`.
2. Pick a fare and keep its own `fareId` and `segmentId`.
3. `POST /api/fare/farerules` with `{ sessionId, fareId, segmentId }`.
4. `POST /api/pricing/airPricing` with `{ sessionId, segments:[{ segmentId, fareId }] }`.

### Step 3: Flow testing (booking and after)

| Flow | Calls |
|------|-------|
| Book (granular) | `create-booking` → `purchase` (`paymentMode: "Wallet"`) → `purchase-status` until it is no longer `In-Progress` → `ticket-status` |
| Book (gateway-shaped) | `POST /api/booking/airBooking` with the priced journey and `travellerDetails` |
| Cancel | `ticket-status` → `cancellation-charges` → `cancel-ticket` → `ticket-status`, or `POST /api/cancel/cancelPNR` with `recordLocator = bookingId` |
| Post-booking SSR | `ticket-status` → `POST /api/postbooking/getSSR` → `post-booking-ssr/book`, or `POST /api/postbooking/airBooking` with `aerSelectedSSR` |
| Reissue pax info | `POST /api/flight/reissue-pax-info` with `oldBookingId` and `oldItineraryId` from ticket-status |

Wallet purchases on TEST draw on the agency's TEST wallet. Coordinate with AerTicket before running booking tests. Pricing onwards had not been tested with real data as of 2026-11-30.

---

## Seeded Reference/Lookup Data

AER-Ticket owns no reference data. It only **reads** the shared Crux master collections for the nearby-airport distance:

| Collection | Owner / seeding | Used for |
|------------|-----------------|----------|
| `airports` | Shared platform master data | Coordinates by `airportCode` |
| `airportdetaillatlongs` | API-Gateway seeder (`API-Gateway/src/seeders/airportDetailLatLong.seeder.ts`) | Coordinates by `iatacode` |

When neither is present, search still works; `nearbyDistanceKm` stays `null`.

---

## Seed Commands

None.

---

## How to Reset Test Data

### Clear Vendor Logs (Development Only)

```javascript
// mongosh, local development database only
["vendorapisearchlogs","vendorfaredetailslogs","vendorfarerulelogs","vendorairpricinglogs","vendorssrlogs",
 "vendorairbookinglogs","vendorpurchaselogs","vendorpurchasestatuslogs","vendorticketstatuslogs",
 "vendorcancellationchargeslogs","vendorcancelticketlogs","vendorreissuepaxinfologs",
 "vendorpostbookingssrfetchlogs","vendorpostbookingssrbooklogs"].forEach(c => db.getCollection(c).deleteMany({}))
```

### Clear local files

```bash
rm -f logs/dev-logs/* logs/app*.log
```
