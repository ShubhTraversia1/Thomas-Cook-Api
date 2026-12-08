# 06 — Database Schema & Queries

## Database Engine

| Item | Value |
|------|-------|
| Engine | MongoDB |
| ODM | mongoose 8 |
| Connection | `MONGO_URL`, or the local default `mongodb://127.0.0.1:27017/microservices` (`src/configs/config.ts#MongoUrl`) |
| Written by this service | 14 vendor-log collections |
| Read by this service | `airports`, `airportdetaillatlongs` (shared master data; read-only, search only) |
| Owned master data | None. The service seeds nothing and has no migrations. |

---

## Complete Collection Catalog

mongoose derives each collection name from the model name: lower-cased, with an `s` appended.

| Model (`src/models/`) | Collection | `serviceName` | Written by | AerTicket API (`systemName`) |
|-----------------------|------------|---------------|------------|------------------------------|
| `VendorApiSearchLog` | `vendorapisearchlogs` | `search` | `search.service.ts` | 01 `/flights/flight-search` (whole search incl. all 02 polls) |
| `VendorFareDetailsLog` | `vendorfaredetailslogs` | `fare_details` | `fare-details.service.ts` | 03 `/flights/fare-details` |
| `VendorFareRuleLog` | `vendorfarerulelogs` | `fare_rule` | `fare-rule.service.ts` | 18 `/flights/get-fare-rule` |
| `VendorAirPricingLog` | `vendorairpricinglogs` | `air_pricing` | `pricing.service.ts` | 05 `/flights/air-pricing` |
| `VendorSsrLog` | `vendorssrlogs` | `ssr` | `ssr.service.ts` | 06 `/flights/flight-ssr` |
| `VendorAirBookingLog` | `vendorairbookinglogs` | `air_booking` | `create-booking.service.ts` | 07 `/flights/create-booking` |
| `VendorPurchaseLog` | `vendorpurchaselogs` | `purchase` | `purchase.service.ts` | 11 `/flights/purchase` |
| `VendorPurchaseStatusLog` | `vendorpurchasestatuslogs` | `purchase_status` | `purchase-status.service.ts` | 10 `/flights/purchase-status` |
| `VendorTicketStatusLog` | `vendorticketstatuslogs` | `ticket_status` | `ticket-status.service.ts` | 15 `/flights/ticket-status` |
| `VendorCancellationChargesLog` | `vendorcancellationchargeslogs` | `cancellation_charges` | `cancellation-charges.service.ts` | 16 `/flights/cancellation-charges` |
| `VendorCancelTicketLog` | `vendorcancelticketlogs` | `cancel_ticket` | `cancel-ticket.service.ts` | 17 `/flights/cancel-ticket` |
| `VendorReissuePaxInfoLog` | `vendorreissuepaxinfologs` | `reissue_pax_info` | `reissue-pax-info.service.ts` | 19 `/flights/get-reissue-pax-info/` |
| `VendorPostBookingSSRFetchLog` | `vendorpostbookingssrfetchlogs` | `post_booking_ssr_fetch` | `post-booking-ssr-fetch.service.ts` | 21 `/flights/post-booking-ssr/fetch` |
| `VendorPostBookingSSRBookLog` | `vendorpostbookingssrbooklogs` | `post_booking_ssr_book` | `post-booking-ssr-book.service.ts` | 22 `/flights/post-booking-ssr/book` |

The composite routes write nothing of their own. They produce the logs of the granular services they call. The token refresh call is never logged to MongoDB.

> The collection names are close to, but not necessarily the same as, those of the sibling services. Check before running cross-vendor queries.

---

## Schema Definitions

### Vendor Log Schema (all 14 models are identical)

`src/models/vendor*Log.model.ts` and `src/interfaces/vendorLog.interface.ts`:

| Field | Type | Default / constraint | Content |
|-------|------|----------------------|---------|
| `uniqueKey` | String | `""` | From the request (gateway `uniqueKey`). Search generates a UUID if it is missing. |
| `traceId` | String | `""` | From the request (gateway `traceId`). Search generates a UUID if it is missing. |
| `serviceName` | String | enum `ServiceName`; default per model | See the catalog |
| `systemName` | String | `""` | AerTicket endpoint path that was called (for example `/flights/air-pricing`). **Not** the gateway `systemName`. |
| `systemEntity` | String | `""` | From the request |
| `vendorCode` | String | `""` | Always `DEFAULTS.SUPPLIER_CODE` = `AER` |
| `vendorRequest` | Mixed | optional | The AerTicket request body. Search stores `{ startFlightSearch: <01 body> }`. |
| `requestDateTimeStamp` | Date | required | Time the log was written (see gotchas) |
| `vendorResponse` | Mixed | optional | The AerTicket response. Search stores the **final** 02 poll response. On failure: `{ vendorResponse: <whatever was received>, error: { message, stack, reason } }`. |
| `responseDateTimeStamp` | Date | required | Time the log was written |
| `status` | String | enum `success`, `failure`, `timeout`; default `success` | `failure` when `vendorResponse.error` is set, else `success`. `timeout` is never written. |

### Read-only collections (search nearby-airport distance)

| Collection | Fields read | Filter |
|------------|-------------|--------|
| `airports` | `airportCode`, `latitude`, `longitude` | `airportCode ∈ codes`, `airportName` not matching `/metropolitan area/i` |
| `airportdetaillatlongs` | `iatacode`, `latitude`, `longitude` | `iatacode ∈ codes`, `airport` not matching `/metropolitan area/i` |

Coordinates found are cached in process memory for the life of the process; misses are not cached. If neither collection exists, `nearbyDistanceKm` simply stays `null`.

---

## Entity Relationship Diagram

The logs have no foreign keys. They are joined by correlation keys:

```
 gateway uniqueKey + traceId ─────────┬──────────────────────────────────────┐
                                      │                                      │
 vendorapisearchlogs ──(session_id in vendorResponse)──▶ vendorfaredetailslogs, vendorfarerulelogs,
                                                         vendorairpricinglogs, vendorssrlogs,
                                                         vendorairbookinglogs, vendorpurchaselogs,
                                                         vendorpurchasestatuslogs
 vendorairbookinglogs ──(booking_id in vendorResponse)──▶ vendorpurchaselogs, vendorpurchasestatuslogs,
                                                         vendorticketstatuslogs, vendorcancellationchargeslogs,
                                                         vendorcancelticketlogs, vendorpostbookingssr*logs,
                                                         vendorreissuepaxinfologs (old_booking_id)
```

---

## Index Definitions

**None.** No model declares an index, and no TTL is configured. Every query apart from `_id` is a collection scan, and the collections grow without limit (09, AER-20).

---

## Migration Scripts Inventory

None. The collections are created on first write.

---

## Common Query Patterns

```javascript
// Everything for one gateway request: always filter by uniqueKey AND traceId.
// A traceId-only query on large, unindexed vendor-log collections has been seen to time out on sibling services.
db.vendorairbookinglogs.find({ uniqueKey: "<uniqueKey>", traceId: "<traceId>" })

// Full booking chain for an AerTicket booking id
db.vendorpurchasestatuslogs.find({ "vendorRequest.booking_id": "<bookingId>" }).sort({ _id: 1 })
db.vendorticketstatuslogs.find({ "vendorRequest.booking_id": "<bookingId>" }).sort({ _id: 1 })

// Failed AerTicket calls in the last day
db.vendorairpricinglogs.find({ status: "failure", requestDateTimeStamp: { $gt: new Date(Date.now() - 864e5) } })

// Sessions killed by AerTicket
db.vendorairpricinglogs.find({ "vendorResponse.vendorResponse.response_meta_data.session_break": true })
```

Write path (`src/utils/vendor-log.ts`): `saveVendorLog(logData)` → `switch (serviceName)` → `new Model(logData).save()`. An unknown `serviceName` only prints `console.error`.

---

## Database Gotchas and Quirks

| Gotcha | Detail |
|--------|--------|
| Timestamps are equal | `requestDateTimeStamp` and `responseDateTimeStamp` are both set to `new Date()` in the `finally` block, so they cannot measure vendor latency. Use the timing logs (search) or the app log instead. |
| Fire-and-forget | `saveVendorLog` is not awaited, and its errors are swallowed. A missing log does not mean the call did not happen. |
| Search = one entry | Only the 01 request and the final 02 response are stored. Earlier polls exist only in `logs/dev-logs` (DEVELOPMENT). |
| Mongo down at startup | The service still starts; log writes fail (mongoose buffering then errors). |
| PII | `vendorRequest` and `vendorResponse` hold full passenger data (names, DOB, passport, contact). Treat the collections as personal data. |
| Dynamic keys | AerTicket responses use `itinerary_key` values (for example `BLR_MAA_1812`) as object keys. Query them with the exact key, or project the whole document. |
