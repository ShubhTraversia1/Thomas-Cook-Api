# 13 — Business Rules & Logic

All rules below are taken from `src/`. The file and function are named for each one.

## Journey Type Mapping (`search.service.ts#JOURNEY_TYPE_MAP`)

| `typeOfTrip` | AerTicket `journey_type` |
|--------------|--------------------------|
| `ONEWAY` | `One Way` |
| `ROUNDTRIP` | `Round Trip` |
| `MULTICITY` | `Multi City` |

`flight_type` = `travelType` (`DOM` / `INT`) unchanged.

## Cabin Class Mapping

### Search request (`search.service.ts#resolveCabinClass`, `aerticket-mappers.ts#CABIN_CLASS_TO_VENDOR`)

Resolution order: top-level `cabinClass`, then `sectors[0].cabinClass`, then `Economy`. AerTicket takes **one** cabin for the whole search, so sector cabins after the first are ignored.

| Common | AerTicket |
|--------|-----------|
| `Economy` | `Economy` |
| `PremiumEconomy` | `Premium Economy` |
| `Business` | `Business Class` |
| `First` | `First Class` |

### Response (`aerticket-mappers.ts#mapCabinClassFromVendor`)

Case-insensitive reverse mapping. An unknown value gives `""`.

Note: API-Gateway only sends AER Economy sectors (`SUPPORTED_CABIN_CLASSES.AER`).

## Direct-Flight Rule (`search.service.ts#resolveIsDirectFlight`)

`isDirectFlight` if it is a boolean in the request, else `(maxStops ?? 3) === 0`. Same approach as `Tbo-Services`.

## Preferred Airlines

`vendorList[0].includeAirlines` becomes `preffered_airline` (vendor spelling). Validation caps it at **10**. `excludeAirlines` is not sent.

## Passenger Counts

`passenger_details` = `Number(paxDetail.x) || 0`. Validation: adults ≥ 1, children and infants ≥ 0.

## Fare Calculations

| Context | `totalPrice` | `taxes` | `baseFare` | `priceBreakup` |
|---------|--------------|---------|------------|----------------|
| Search (`mapFlightOptionToItinerary`) | `offerFare` | `Tax` | `offerFare - Tax` | `[]` |
| Pricing (`pricing.service.ts#buildJourneys`) | `fareDetails[k].offeredFare` | Σ `fareBreakdown[].tax` | `offeredFare - Σtax` | one row per passenger type: unit `baseFare` and `tax`, `noOfPassenger: 0`, `key: fare_id` |
| Ticket status (`ticket-status.service.ts#buildJourneys`) | snapshot `offerFare` | Σ `fareBreakdown[].tax` | `offerFare - Σtax` | as pricing |

`publishFare` and `Discount` are not reflected in `Itinerary`. Fare details exposes `publishedFare`, `offeredFare` and `discount` separately. Pricing taxes are **per-type unit** sums, not multiplied by headcount.

**airBooking purchase amount** (`air-booking.service.ts#totalAmount`): Σ `Number(itinerary.totalPrice)` over every journey and itinerary in the gateway request, formatted with 2 decimals. It uses the price the caller sends, so the caller should send the **priced** itinerary.

## Refundability

`refundableFare` = `"Refundable"` when the vendor `isRefundable` is truthy, else `"Non-Refundable"`. There is no partial-refund state.

## Itinerary and Segment Identity

| Field | Search | Pricing | Ticket status |
|-------|--------|---------|---------------|
| `Journey.journeyKey` | `itinerary_key` | `itinerary_key` | `itinerary_key` |
| `Itinerary.key` | `segmentID` | `fare_id` (else `segmentID`) | `fare_id` (else `segmentID`) |
| `Itinerary.sessionKey` | `session_id` | `session_id` | `session_id` |
| `AirSegment.key` | `segmentID` | `segmentID` | `segmentID` |
| `AirSegment.group` | `trip_key` | `trip_key` | `trip_key` |
| `provider` | `AER` | `AER` | `AER` |
| `valCarrier` | first segment airline | same | same |

- A combinational itinerary (several `trip_key`s) is flattened into one `airSegments` list. `Journey.origin` and `destination` come from the first and last segment.
- `isConnect` = `segment.stop > 0`. In ticket status `stop` is a leg position, so this is an approximation.
- `classofService` = `cabin` or `fare_class`; `productClass` = `cabin` (ticket status: `fare_class`).
- `flyingTime` = `travelTime` = `durationInMinutes` as a string.
- Baggage: `baggageInfo` / `handBaggage` from `default_baggage[trip_key].checkInBag` / `cabinBag` (ticket status falls back to `CheckIn_Baggage` / `Cabin_Baggage`).
- Airport `date` and `time` come from splitting the vendor datetime at `T`. `cityCode` is always `""`.
- Fixed values: `freeSeat` / `freeMeal` = false, `carbonEmission` = `""`, `inPolicy` / `isRecommended` = false, `hostTokens` = `[]`.

## Nearby Airport Distance (`utils/nearby-airport.ts`)

Applied to search responses only. For each leg (grouped by `AirSegment.group`), compare the first departure and the last arrival with the searched sector. If the airport code differs, set `nearbyDistanceKm` (Haversine, rounded) and `searchedAirport`. Every other airport gets `null`. Coordinates come from `airports`, then `airportdetaillatlongs`; "metropolitan area" rows are skipped, and a distance of 0 (copied coordinates) is ignored.

## Passenger Type Rules

### Gateway → AerTicket (`air-booking.service.ts`)

| Gateway | AerTicket |
|---------|-----------|
| `type`: `CHD` | `child` |
| `type`: `INF` | `infant` |
| `type`: anything else (`ADT`) | `adults` |
| `gender` starting with `F` (any case) | `Female`, else `Male` |
| `dob`, `passportDetails.expiryDate` | first 10 characters (`YYYY-MM-DD`) |
| `passportDetails.number` / `issuingCountry` | `passport` / `passportIssueCountryCode` |
| `nationality` | `nationality` |
| `frequentFlyer[0].ffNumber` | `ffn` |
| `selectedSSR` | `pax_details[i][itineraryKey][journeySegment]` (seat gets `selected: true`) |
| `seatPreferences`, `mealPreferences`, `baggagePreferences`, `ffwdPreferences` | ignored |

### AerTicket → Gateway (`mapTicketPassengerToGatewayTraveller`)

`travellerId` = AerTicket pax `id`; `child` → `CHD`, `infant` → `INF`, else `ADT`; the four preference arrays and `frequentFlyer` are empty.

### Title convention (from the vendor docs, `booking.interface.ts`)

Mr (adult male), Mrs / Ms (adult female), Master (child or infant male), Miss (child or infant female). The service passes `title` through unchanged.

### Mandatory passenger fields

The service only requires type, title, names and gender. Which other fields (passport, PAN, nationality, GST) are mandatory is decided by AerTicket per booking through `airValidations` / `itineraryValidations` from pricing. The service does not enforce them; AerTicket rejects the booking instead.

## Contact and GST (airBooking)

- **Contact:** the first traveller with `type` `ADT`, else the first traveller. `phoneCode` = `isdCode`, `phone` = `mobile` or `phone`, `email`.
- **GST:** `name` ← `fullName`, `email` ← `emailAddress`, `phone` ← `workPhone` or `homePhone`, `gstNumber`, `address` ← `addressLine1, addressLine2`. An empty object is sent to AerTicket when the gateway has no GST block.

## Price Change Detection

Pricing returns `isPriceChanged = !!flight_air_pricing.IsPriceChanged` as reported by AerTicket. The service does not compare prices itself, and the `PRICE_CHANGED` (530) code is unused.

## Booking Status Rules

### PNR Status (`air-booking.service.ts#mapPnrStatus`)

Applied to `bookingDetails[itinerary].status` from ticket status (lower-cased, checked in this order):

| Contains | `pnrStatus` |
|----------|-------------|
| `fail` | `Failed` |
| `hold` | `Hold` |
| `confirm` or `success` | `Confirm` |
| anything else | `Pending` |

AerTicket per-itinerary values (from the vendor types): Enquiry → Pending; Ticketing-Initiated → Pending; Hold-Initiated → Hold; Ticketing-Failed → Failed; Hold-Failed → Failed; Hold-Unavailable → Hold; Confirmed → Confirm; On-Hold → Hold.

Override: when purchase returns a `gatewayUrl`, every journey is set to `Pending` and `paymentGatewayUrl` is added.

### Payment Status

`Paid` when `pnrStatus === "Confirm"`, else `Unpaid`.

### errorInfo

Built from `bookingDetails.error`, `bookingDetails.warning`, and (only when `Failed`) the last purchase-status `info` or the payment-pending message. `errorCode` is 510 when `Failed`, else 0. `null` when there are no entries.

### recLocInfo

`[{ type: "Airline", pnr: <AerTicket bookingId> }]`, plus `{ type: "AirlinePNR", pnr: <airline_pnr> }` when the airline PNR exists. The `Airline` entry is the round-trip key that cancel and post-booking read back as `recordLocator`. It does not carry `airlineCode` (AER-08).

### Vendor states returned, not thrown

| Service | Values passed through as data |
|---------|-------------------------------|
| purchase-status | `success`, `failure`, `In-Progress`, `isSoftFail`, `bookBreak` |
| cancel-ticket, cancellation-charges | any `status` |
| post-booking-ssr-book | `success` may mean Pending |
| composites | `pnrStatus` / `status` in HTTP 200 |

## Cancellation Rules (`air-cancel.service.ts`)

- `cancelType` empty or `ALL` (any case), **or** no `travellerDetails`, cancels all passengers on the booking. Otherwise only the listed `travellerId`s.
- Itinerary: the ticket-status journey whose `origin` and `destination` equal the gateway journey's, else the first booking detail.
- The charges from 16 are accepted automatically; 17 always follows.
- Remarks default to `"Cancelled via API-Gateway"`.

## SSR Rules

- Pre-booking: selected `SSROption` / `Seat` objects must be echoed whole. The service renames fields back to vendor names; `ssr_id` is opaque.
- Post-booking book: at most **one** baggage, meal or seat per `journeySegment`; **many** special services. All four type keys are always sent (`{}` when empty).
- Post-booking items have no `applicablePax` or `emdNumber`; they carry `isPostSSR`.

## Reissue Rule (`aerticket-mappers.ts#buildReissueFields`)

`is_reissue`, `old_booking_id` and `old_itinerary_id` are added to 01, 05, 07 and 11 **only** when `isReissue === true`. 19 always sends `is_reissue: true`.

## Date Format Conventions

| Where | Format |
|-------|--------|
| Search `sectors[].departureDate` (request), AerTicket `travel_date` | `DD-MM-YYYY` (strict validation) |
| create-booking passenger dates (in) | `YYYY-MM-DD` (validated for `dob`, `passportExpiry`) |
| Passenger dates sent to AerTicket | `YYYY-MM-DDT00:00:00.000Z` (`toVendorDate`) |
| Gateway traveller dates (airBooking) | Truncated to the first 10 characters |
| Response airport `date` / `time` | Vendor ISO datetime split at `T` |

## Polling Rules

| Loop | Stop when | Interval × max | On exhaustion |
|------|-----------|----------------|---------------|
| 02 search data | `search_metadata.is_complete`; `session_break` → 510 | 3 s × 40 | 504 |
| 10 purchase status (airBooking) | `status !== "In-Progress"` | 2 s × 15 | Continue to 15 with no error |
