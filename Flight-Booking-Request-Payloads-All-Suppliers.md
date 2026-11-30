# Flight Booking Request Payloads — All Suppliers

Consolidated reference for what each supplier integration actually sends on a **flight booking / PNR-creation** request, with a dedicated focus on **passenger/guest information fields**. Compiled by reading the request-builder code and DTOs in each supplier service (not just API docs), so this reflects what is genuinely wired into the live request path today, including gaps and quirks worth knowing about.

Suppliers covered:
1. [Amadeus SOAP](#1-amadeus-soap)
2. [Amadeus NDC (SOAP-hosted)](#2-amadeus-ndc-soap-hosted)
3. [Navitaire SOAP](#3-navitaire-soap)
4. [Navitaire REST](#4-navitaire-rest)
5. [Sabre SOAP](#5-sabre-soap)
6. [Sabre NDC](#6-sabre-ndc)
7. [TBO (Travel Boutique Online)](#7-tbo-travel-boutique-online)
8. [Alliance Air (Sqiva GDS)](#8-alliance-air-sqiva-gds)
9. [Cross-supplier passenger field comparison matrix](#9-cross-supplier-passenger-field-comparison-matrix)

> Note: `API-Gateway` is the routing layer in front of these services and does not itself build a supplier booking payload, so it isn't covered as a separate supplier below.

---

## 1. Amadeus SOAP

**Repo:** `Amadeus-SOAP-Services` | **Protocol:** Classic Amadeus Web Services SOAP (multi-step, continuous session)

### 1.1 Flow
Booking is **not one call** — it's a chained SOAP session (session state carried via WS-Security `Session` header):

| # | Operation | Version key | Purpose |
|---|---|---|---|
| 1 | `Air_SellFromRecommendation` | `ITAREQ` | Sell/reserve the priced itinerary |
| 2 | `PNR_AddMultiElements` | `PNRADD` | Create PNR: traveller names + itinerary + core data elements |
| 3 | `Fare_PricePNRWithBookingClass` | `TPCBRQ` | Price the PNR |
| 4 | `Ticket_CreateTSTFromPricing` | `TAUTCQ` | Create TST from priced fare |
| 5 | `PNR_AddMultiElements` (End Transaction) | `PNRADD` | Commit/finalize PNR |
| 6 | `Security_SignOut` | `VLSSOQ` | Close session |
| 7 | `PNR_Retrieve` | `PNRRET` | Re-read PNR post-commit |
| 8 | `PNR_AddMultiElements` (SSR enrichment) | `PNRADD` | Add contact/GST/passport/FQTV/meal/seat SSRs |
| 9 | `Service_IntegratedPricing` / `Ticket_CreateTSMFromPricing` / `AMA_ServiceBookPriceServiceRQ` | — | Paid seat/baggage/fast-forward ancillaries → EMD |
| 10 | `DocIssuance_IssueTicket` / `IssueCombined` | `TTKTIQ`/`TCTMIQ` | Ticket/EMD issuance |

Key files: `src\core\airBooking.helpers.ts` (sell), `src\core\commonAirBooking.helpers.ts` (orchestrator, class `CommonResponse`), `src\core\booking\*.ts` (per-operation XML builders), `src\core\booking\commonSSRResponce.ts` (post-booking SSR builder, class `CommonSSRResponse`).

**Caveat:** there is **no dedicated typed Passenger/Traveller DTO** in this repo — traveller shape is inferred from field reads (all typed `any`).

### 1.2 Guest / Passenger fields sent

| Field | Sent as | Notes |
|---|---|---|
| `title` | Appended into `passenger[].firstName` (e.g. `"JOHN MR"`) | No separate title element |
| `firstName`, `middleName` | Concatenated into `passenger[].firstName` | |
| `lastName` | `traveller.surname` | |
| `type` (ADT/CHD/INF, also accepts CNN/ADULT/CH etc.) | `passenger[].type` | Infant linked to adult via `infantIndicator="3"` |
| `dob` | `dateOfBirth.dateAndTimeDetails.date` (DDMMMYY) | Required for CHD/INF |
| `gender` | Embedded only in passport `DOCS` SSR freetext | Not a standalone Amadeus field |
| `contactDetails.email` | `AP` data element (type `P02`) + post-booking `SSR CTCE` | Falls back to lead pax if per-pax missing |
| `contactDetails.mobile`/`phone` | `AP` data element (type `7`) + `SSR CTCM` + `OS` OSI freetext | |
| `contactDetails.address*` | `AMU` data element (type `P08`), `\|\|`-joined | |
| `passportDetails.number/issuingCountry/expiry` | Post-booking `SSR DOCS`: `P/{country}/{number}/{country}/{dobDDMMMYY}/{gender}/{expiryDDMMMYY}/{lastName}/{firstName}{title}` | Only sent if all three present; issuing country reused as nationality |
| `frequentFlyer[0].carrier/ffNumber` | Post-booking `SSR FQTV` + `frequentTravellerData` | Only first entry used |
| `gstDetails.*` (gstNumber, companyName, address, phones, email) | Post-booking `SSR GSTN/GSTA/GSTP/GSTE` + `RF` remark | Only sent if `gstNumber` & `emailAddress` present; itinerary-level, not per-pax |
| `seatPreferences[]` | Generic seat SSR (`STR`), or paid → `Service_IntegratedPricing`→TSM/EMD | Per passenger, per segment |
| `mealPreferences[]` | `SSR` meal code, refs `PT`(pax)+`ST`(segment) | |
| `baggagePreferences[]` | `AMA_ServiceBookPriceServiceRQ` (paid ancillary) | |
| `ffwdPreferences[]` | Same paid-ancillary flow as baggage | |
| `cardInfo` (booking-level FOP) | `FP` data element: card code, masked number, expiry, currency | CVV read but never transmitted |
| `rmFields[]` | `RM` data element, `"{key}-{value}"` | Booking-level remarks |

**Declared but never wired to an Amadeus call:** `bofPreferences`, `priortyCheckinPreference`, `loungePreference` (initialized empty, no SOAP builder exists).

---

## 2. Amadeus NDC (SOAP-hosted)

**Repo:** `Ammadeus-NDC-SOAP-Service` | **Protocol:** `AMA_TravelOrderCreateRQ` (NDC OrderCreate wrapped in a SOAP envelope, `Travel_OrderCreate_1.5`)

### 2.1 Flow
Single OrderCreate call (`airBooking.service.ts` → `src\core\airBooking.helpers.ts`, `generateItinerary()` + `createSoapRequest()`), referencing a previously-shopped/priced **offer** rather than re-sending flight segments:

```
AMA_TravelOrderCreateRQ
 └─ Request
     ├─ CreateOrder.SelectedOffer[]: OfferID, OwnerCode, ShoppingResponseRefID, SelectedOfferItem[]{OfferItemID, PaxRefID}
     └─ DataLists.PaxList.Pax[]   ← passenger detail, see below
```
Seat/meal/baggage ancillaries are **not** part of the initial OrderCreate — they're added afterward via a separate `AMA_TravelOrderChangeRQ` call (`src\core\booking\ancillary.book.helpers.ts`).

### 2.2 Guest / Passenger fields sent (`<Pax>` node)

| Field | Sent as | Notes |
|---|---|---|
| `travellerId` → resolved `PaxID` | `PaxID` | Reassigned from the offer's pax-ref list |
| `type` | `PTC` | ADT/CHD/INF |
| `dob` | `Birthdate` | Omitted entirely if missing |
| `contactDetails.email` | `ContactInfo/EmailAddress/EmailAddressText` (label hardcoded `"OTH"`) | |
| `contactDetails.phone` | `ContactInfo/Phone/PhoneNumber` | `CountryDialingCode` **hardcoded `+91`** regardless of actual country — flagged bug |
| `passportDetails.number` | `IdentityDoc/IdentityDocID` | `IdentityDocTypeCode` hardcoded `"PT"` (passport only) |
| `passportDetails.issuingCountry` | `IssuingCountryCode` **and** `CitizenshipCountryCode` (reused for both) | `traveller.nationality` is **not** used here |
| `passportDetails.expiryDate` | `ExpiryDate` | |
| Passport issue date | `IssueDate` | **Hardcoded literal `"2020-01-01"`** — known defect, not derived from real data |
| `gender` | `Individual/GenderCode` (`M`/`F`, else `"X"`) | |
| `title` | `Individual/TitleName` | |
| `firstName` | `Individual/GivenName` | `middleName` is **not** included despite existing on the DTO |
| `lastName` | `Individual/Surname` | |
| `frequentFlyer[0].ffNumber/carrier` | `LoyaltyProgramAccount/AccountNumber` + `Carrier/AirlineDesigCode` | Only first entry |

**Fields accepted by the internal DTO but never transmitted:** `middleName`, `age`, `nationality` (as distinct from passport country), `department`, `designation`, contact `address1/2/city/state/country/countryCode/postalCode/isdCode`, `contactDetails.mobile` (only `.phone` is used). Agency/GST contact-XML builders exist (`constructAgencyXML`, `constructGSTDetails`) but are **dead code**, not inserted into the envelope.

---

## 3. Navitaire SOAP

**Repo:** `Navitair-Soap-Service` | **Protocol:** Navitaire SkySpeed SOAP, multi-step session

### 3.1 Flow
`AirBookingService.airBooking()` (`src\services\book\airBooking.service.ts`) chains: **Logon → Sell (JourneyBySellKey) → UpdateContacts (GST, optional) → UpdatePassengers → GetBookingFromState → SellServiceBundle (optional) → Sell SSR (meal/baggage/etc.) → AssignSeats (optional) → AddPaymentToBooking → BookingCommit → GetBookingFromRecord (poll) → Logout**.

Key builder: `updatePassengersXML()` (`src\core\airBooking.helpers.ts:792-941`) — the actual passenger→SOAP mapper.

### 3.2 Guest / Passenger fields sent

| Field | Sent as | Notes |
|---|---|---|
| `travellerId` | `a:PassengerNumber` | |
| `type` (ADT/CHD/INF) | `a:PaxType` in `PassengerTypeInfo` | Infants nested under adult's `a:Infant` block, not standalone |
| `title` | `a:Title` | |
| `firstName` (upper-cased) | `a:FirstName` | |
| `middleName` | `a:MiddleName` | |
| `lastName` (upper-cased) | `a:LastName` | |
| `dob` | `a:DOB` (ISO + `T00:00:00`) | For infants: `Infant.DOB` |
| `gender` | `a:PassengerInfo.Gender` (Male/Female/Unmapped) | Also drives `WeightCategory` |
| `passportDetails` | **Not sent** — `PassengerTravelDocuments` sent as `i:nil="true"` | Declared in DTO, never populated |
| `nationality` | Not wired for adults (`i:nil`); infants hardcoded `"IN"` | |
| `contactDetails` (first pax only) | `BookingCommit.BookingContacts`: name, `EmailAddress`, `HomePhone`(phone)/`WorkPhone`(mobile), address, city, postal code, country, state | Only **lead traveller's** contact used |
| `frequentFlyer` | **Not sent** — declared placeholder only | |
| `documents[]` (STUD/SRCT proof, runtime-only field, not in TS interface) | `BookingComment` (type `Manifest`) on `BookingCommit` | Student/senior discount proof |
| `seatPreferences[]` | `AssignSeats`: `SegmentSeatRequest.UnitDesignator` | |
| `mealPreferences[]` / `baggagePreferences[]` / `ffwdPreferences[]` / `bofPreferences[]` / `priortyCheckinPreference[]` / `loungePreference[]` | `PaxSSR.SSRCode` per segment | All routed through the same SSR-sell mechanism |
| `gstDetails` (top-level, not per-pax) | `UpdateContacts`: `BookingContact TypeCode="I"`, `EmailAddress`, `CompanyName`, `PostalCode` (hardcoded `110001` fallback), `CustomerNumber` | |
| Booking-level `cardInfo` | `AddPaymentToBooking`: `AccountNumber`, `Expiration`, `CardHolderName`, `VerificationCode`(CVV), billing address | Runtime fields not declared in TS interface (loose typing) |

**Notable quirk:** `updatePassengersXML` also emits a **static hardcoded** `PassengerAddress` block (`StationCode=IXE`, `AddressLine1/2="na"`) unrelated to real passenger address data.

---

## 4. Navitaire REST

**Repo:** `Navitaire-REST-Service` | **Protocol:** Navitaire nsk/SkySpeed REST (JSON), multi-step

### 4.1 Flow
`AirBookingService.airBooking()` (`src\services\book\airBooking.service.ts`) sequence: **Token → Trip Sell (`POST /v4/trip/sell`) → Add Contact (`POST /v1/booking/contacts`) → Passenger Details (`PUT/POST /v3/booking/passengers/{key}[/infant]`) → Bundle/SSR availability+sell → Seat map + seat sell → Get booking (price check) → Payment (`POST /v4|v2/booking/payments`) → Commit (`POST /v3/booking`) → Get booking (final)**.

### 4.2 Guest / Passenger fields sent

**Passenger Details call** (`generatePaxDetailsRQ`, per traveller):
```json
// Adult / Child
{ "name": {"first","middle","last","title","suffix"},
  "info": {"nationality","residentCountry","gender":"Male|Female","dateOfBirth"},
  "type": "ADT|CHD|STU" }
// Infant (no "middle")
{ "name": {"first","last","title","suffix"}, "dateOfBirth","gender","nationality","residentCountry","type":"INF" }
```

| Field | Notes |
|---|---|
| `title`, `firstName`, `middleName` (adult/child only), `lastName` | Full name block |
| `nationality` | Sent **twice** — as both `nationality` and `residentCountry` (same value reused) |
| `gender` | Mapped `M`/`F` → `"Male"`/`"Female"` (defaults to `"Male"` otherwise) |
| `dob` | `dateOfBirth` |
| `passportDetails` | **Never sent** — typed `null` always; no passport/document builder exists anywhere in this service |
| `frequentFlyer` | **Never sent** — typed `null` placeholder only |
| `contactDetails` (lead pax only) | `POST /v1/booking/contacts`: phone (Home=phone, Other=mobile), email, address, company name |
| `seatPreferences[]` | Seat-map lookup + `POST /v2/booking/passengers/{key}/seats/{unitKey}` |
| `mealPreferences[]` / `baggagePreferences[]` | SSR availability + `POST /v2/booking/ssrs/{code}` (matched via `GetSSRKeyFromAvailableSSR`) |
| `ffwdPreferences[]`, `bofPreferences[]`, `priortyCheckinPreference[]`, `loungePreference[]` | Declared, **not actively wired** into any sell call |

**Never forwarded to Navitaire at all despite existing on the request DTO:** `gstDetails`, `corpCode`, `requestorCode`, `empCode`, `rmFields[]`, `tourCode`, `fareMasking` (the GST-contact builder `generateAddGSTRQ` exists but its call site is commented out).

---

## 5. Sabre SOAP

**Repo:** `Sabre-SOAP-Services` | **Protocol:** Classic Sabre Web Services SOAP, multi-step stateful session

### 5.1 Flow
`AirBookingService.airBooking()`: **SessionCreateRQ → CreatePassengerNameRecordRQ (the core PNR builder) → SabreCommandLLSRQ (IR) → AirTicketRQ (ticket/EMD, skipped if hold) → PassengerDetailsRQ (seats, conditional) → AirTicketRQ (EMD for paid seats) → GetReservationRQ → GetAncillaryOffersRQ + UpdateReservationRQ (SSR ancillaries, conditional) → AirTicketRQ (EMD for other ancillaries) → GetReservationRQ (final) → SessionCloseRQ**.

Core builder: `AirBookingService.CreatePassengerRecordRQ()` (`airBooking.service.ts:746-1014`).

### 5.2 Guest / Passenger fields sent (`CreatePassengerNameRecordRQ`)

| Field | Sent as | Notes |
|---|---|---|
| `type` (ADT/CNN/INF) | `PersonName@PassengerType`, drives `NameReference` | |
| `title` | Appended into `GivenName` (e.g. `"John MR"`) | No separate title element |
| `firstName` | `GivenName` | |
| `middleName` | **Not emitted** despite existing on DTO | |
| `lastName` | `Surname` + `NameAssociationTag/LastName` (ancillary updates) | |
| `dob` | `AdvancePassenger/PersonName@DateOfBirth`; drives `CHLD`/`INFT` SSR text | |
| `gender` | `AdvancePassenger/PersonName@Gender` (`+"I"` suffix for infants) | |
| `passportDetails.number/expiryDate/issuingCountry` | `AdvancePassenger/Document` (`Type="P"`), `IssueCountry` & `NationalityCountry` both = `issuingCountry` | Sent as an APIS special-service block, only if `number` present |
| `contactDetails.mobile` (**lead pax only**) | `ContactNumbers/ContactNumber@Phone` + `SSR CTCM` | |
| `contactDetails.email` (**lead pax only**) | `Email@Address` + `SSR CTCE` (`@`→`//`) | |
| `frequentFlyer[0].ffNumber/carrier` | `CustLoyalty@MembershipID`/`@ProgramID` | |
| `seatPreferences[]` | `PassengerDetailsRQ/AirSeatRQ/Seats/Seat`; paid → `AirEMDRQ` | |
| `mealPreferences[]` (static codes) | Direct `SSR` in `SpecialServiceInfo` | |
| `mealPreferences[]` (dynamic), `baggagePreferences[]`, `ffwdPreferences[]`, `bofPreferences[]`, `priortyCheckinPreference[]`, `loungePreference[]` | `UpdateReservationRQ/AncillaryServicesUpdate` (paid ancillaries) | |
| `rmFields[]` | `AddRemark/RemarkInfo/Remark(Code="H")` | Booking-level |
| `itinerary.promotionalCode` | `AirPrice/PricingQualifiers/Account/Code` | Corporate/negotiated fare mechanism |
| Payment (`Journeys.cardInfo`, untyped) | `AirTicketRQ/FOP_Qualifiers/BasicFOP` (cash) or `CC_Info/PaymentCard` | |

**Never transmitted despite existing on the DTO:** `nationality`, `department`, `age` (explicit — recomputed from `dob` server-side instead), most of `ContactDetails` (address/city/state/country/postal/ISD code), and per-passenger contact (only lead pax's contact is sent). `gstDetails`/`agencyInfo`/`corpCode`/`requestorCode`/`empCode` all exist on the DTO but are **not** emitted into any booking SOAP body.

---

## 6. Sabre NDC

**Repo:** `Sabre-NDC-SOAP-Service` | **Protocol:** REST/JSON `POST /v1/orders/create` (despite the repo's "SOAP" name, this call is JSON, not XML)

### 6.1 Flow
Single request built in `handleBooking()` (`src\core\book\book.helper.ts:67-213`), referencing a previously-priced **offer** (no re-sent flight segments):

```
requestBody
├── transactionOptions (all hardcoded: requestType:"STATELESS", commitTransaction:true, ...)
├── createOrders: [{ offerId, selectedOfferItems:[{id, passengerRefIds[]}] }]
├── passengers: [ ... ]                 ← see below
├── party.sender.travelAgency           (agency/GST contact block)
├── seatAdds: [{ offerItemId, passengerRefs, segmentRefId, row, column }]   (if any seatPreferences)
├── contactInfos: [{ id, emailAddresses[], phones[], postalAddresses[] }]
└── customerNumber: { contactInfoRefId, number }
```
Baggage, standalone seat, frequent-flyer and passport **additions** are separate `POST /v1/orders/change` calls fired right after order creation (used by a post-book "modify" flow) — but note the **initial** create already embeds seat/passport/loyalty/GST/remarks directly (see below); only baggage is deferred to the follow-up call in the live flow.

There is **no TypeScript interface/DTO** for the booking request or traveller object anywhere in this repo — everything is built as inline untyped object literals in `book.helper.ts`.

### 6.2 Guest / Passenger fields sent (`passengers[]`)

| Field | Sent as | Notes |
|---|---|---|
| `travellerId` → resolved | `id` | Pulled from the priced offer's pax-ID list per type |
| `dob` | `birthdate` | |
| `gender` | `genderCode` | |
| `title` | `titleName` | |
| `firstName` | `givenName` | |
| `middleName` | `middleName` | (Sent here, unlike several other suppliers) |
| `lastName` | `surname` | |
| `type` | `typeCode` (ADT/CHD/INF, from offer's PTC mapping) | |
| `passportDetails.number/issuingCountry/expiryDate` | `identityDocuments[]`: `documentNumber`, `documentTypeCode="PT"`, `issuingCountryCode`, `expiryDate`, `genderCode`, `birthdate` | Only if all 3 passport fields present |
| `frequentFlyer[]` | `loyaltyProgramAccounts[]`: `accountNumber`, `carrier.carrierCode` | |
| `contactDetails.email/mobile/countryCode/city/address1/2/postalCode/state/country` | Top-level `contactInfos[]` (`emailAddresses`, `phones`, `postalAddresses`) | |
| `gstDetails.*` (**first passenger only**) | `employer` block: `name`, `taxRegistrationData[]` (countryCode, taxRegistrationId=GST number, email, address, phones) | |
| `rmFields[]` (**first passenger only**) | `remarks[]`: `{key, text:"key-value", type:"NDC_WARNING"}` | |
| Infant → adult link | `passengerReference` set post-hoc to first ADT's id | Only for `typeCode==="INF"` |
| `seatPreferences[]` | Top-level `seatAdds[]` (row/column parsed from seat code) | |

**Not used/sent despite existing on the incoming traveller object:** `nationality` (never read by the builder), `mealPreferences`, `ffwdPreferences`, `bofPreferences`, `priortyCheckinPreference`, `loungePreference` (no logic sends these in OrderCreate). `baggagePreferences[]` is deferred to the follow-up `/v1/orders/change` call.

---

## 7. TBO (Travel Boutique Online)

**Repo:** `Tbo-Services/TBO-Service` | **Protocol:** REST/JSON `POST AirService.svc/rest/Book`

### 7.1 Flow
Single call, built in `airBooking()` (`src\services\booking\booking.service.ts:16-72`):
```json
{
  "EndUserIp": "...",
  "TokenId": "...",          // from prior Authenticate call
  "ResultIndex": "...",      // from earlier Search/FareQuote (itinerary.hostTokens[0].value)
  "TraceId": "...",          // itinerary.key
  "Passengers": [ ... ]
}
```
TBO's model doesn't require re-sending flight segments/fares — `ResultIndex` + `TraceId` reference the cached prior search/price. A companion `Ticket` call (`ticketing.service.ts`) reuses the same `Passengers` builder.

### 7.2 Guest / Passenger fields sent (`Passengers[]`, built in `buildTboPassengersFromJourney`)

| Field | Sent as | Notes |
|---|---|---|
| `title` | `Title` | |
| `firstName` | `FirstName` | |
| `lastName` | `LastName` | |
| `type` | `PaxType` (1=Adult, 2=Child, 3=Infant) | |
| `gender` | `Gender` (1=Male, 2=Female, 3=other) | |
| — | `IsLeadPax` | `true` only for `travellerDetails[0]` |
| `contactDetails.address1/2` | `AddressLine1/2` (defaults to literal `"NA"` if absent) | |
| `contactDetails.city` | `City` | |
| `contactDetails.mobile`/`phone` | `ContactNo` | |
| `contactDetails.countryCode` | `CountryCode` | |
| `contactDetails.country` | `CountryName` | |
| `nationality` | `Nationality` | |
| `contactDetails.email` | `Email` | |
| `PanNumber` (if present) | `PAN` | Indian PAN card |
| `dob` (if present) | `DateOfBirth` | |
| `passportDetails.number/expiryDate/issueDate` (if present) | `PassportNo`, `PassportExpiry`, `PassportIssueDate` | |
| Per-passenger-type `priceBreakup` | `Fare` sub-object: `Currency`, `BaseFare`, `Tax`, `PublishedFare`, `OfferedFare` (rest hardcoded `0`) | |

**Not sent at all (confirmed via repo-wide search — no code paths exist for these):** GST/corporate invoicing fields (`GSTCompanyName`, `GSTNumber`, etc.), frequent flyer (`FFAirlineCode`/`FFNumber`), any SSR/meal/seat/baggage fields on the booking call (a separate SSR endpoint is defined in config but never called from this service).

---

## 8. Alliance Air (Sqiva GDS)

**Repo:** `Alliance-Air-Services` | **Protocol:** Flat query-string **GET** requests (not JSON body) against the Sqiva GDS

### 8.1 Flow
`processBooking()` (`src\services\book\air-book.service.ts:225-341`) issues a `GET` with action `booking_v2` and `URLSearchParams`. Booking-level params: `rqid`, `airline_code="9I"`, `org`, `des`, `dep_flight_no`, `dep_date`, `subclass_dep`, `caller` (lead pax first name), `company_gst_no/company_name/company_location` (from `gstDetails`), `num_pax_adult/child/infant`, `i_parent_{n}` (infant→adult linkage). Follow-on calls: `processBaggage` (`update_prepaid_baggage`), `processMeal` (`add_ancillary_v2`), `processSeat` (`take_seat`), `processPayment` (`payment`) — each keyed by supplier-assigned `pax_id`, resolved by re-importing the PNR and matching `firstName+lastName`.

### 8.2 Guest / Passenger fields sent (per-traveller query params, prefixed `{a|c|i}_..._{n}`)

| Field | Sent as | Notes |
|---|---|---|
| `firstName` (+`middleName`) | `{type}_first_name_{n}` | Middle name merged into first name only |
| `lastName` | `{type}_last_name_{n}` | If present |
| `title` | `{type}_salutation_{n}` and `{type}_title_{n}` | Non-adult salutations remapped (MR→MSTR, MRS/MISS/MS→MISS) |
| `dob` | `{type}_birthdate_{n}` (YYYYMMDD) | If present |
| `contactDetails.phone`/`mobile` | `{type}_mobile_{n}` | |
| `passportDetails.number` | `{type}_passport_{n}` | If passport object present |
| `passportDetails.expiryDate` | `{type}_passport_exp_{n}` (YYYYMMDD) | |
| `nationality` | `{type}_nationality_{n}` (default `"IN"`) | |
| First adult's `firstName` | `contact_{paxIdx}` (booking-level) | |
| First adult's `contactDetails.email` | `email` (booking-level) | |
| `gstDetails.gstNumber/companyName/address*` | `company_gst_no`, `company_name`, `company_location` | Booking-level, not per-pax |

**Collected in the internal model/validation layer but NOT sent to the supplier:** `age`, `gender`, `frequentFlyer[]`, full postal address beyond phone/email, and all placeholder preference fields (`ffwdPreferences`, `bofPreferences`, `priortyCheckinPreference`, `loungePreference`). Seat/meal/baggage are sent via separate post-PNR calls, not inside `booking_v2`.

---

## 9. Cross-supplier passenger field comparison matrix

`✅` = sent to supplier | `⚠️` = sent but with a caveat/bug/partial coverage | `❌` = collected internally but never transmitted

| Field | Amadeus SOAP | Amadeus NDC | Navitaire SOAP | Navitaire REST | Sabre SOAP | Sabre NDC | TBO | Alliance Air |
|---|---|---|---|---|---|---|---|---|
| Title | ✅ (in firstName) | ✅ | ✅ | ✅ | ✅ (in firstName) | ✅ | ✅ | ✅ |
| First / Last name | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Middle name | ✅ | ❌ | ✅ | ✅ | ❌ | ✅ | ❌ | ⚠️ merged into first |
| Passenger type (ADT/CHD/INF) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Date of birth | ✅ (CHD/INF required) | ✅ | ✅ | ✅ | ✅ | ✅ | ⚠️ if present | ✅ |
| Gender | ⚠️ passport SSR only | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Nationality | ⚠️ via passport country | ⚠️ via passport country | ⚠️ hardcoded INF only | ✅ (dup. as residentCountry) | ❌ | ❌ | ✅ | ✅ |
| Passport number/expiry/country | ✅ post-booking SSR | ⚠️ issue date hardcoded bug | ❌ never sent | ❌ never sent | ✅ APIS block | ✅ | ⚠️ if present | ✅ |
| Contact email (per pax) | ⚠️ falls back to lead | ✅ | ⚠️ lead pax only | ⚠️ lead pax only | ⚠️ lead pax only | ✅ | ✅ | ⚠️ lead adult only |
| Contact phone/mobile | ⚠️ falls back to lead | ⚠️ hardcoded +91 code | ⚠️ lead pax only | ⚠️ lead pax only | ⚠️ lead pax only | ✅ | ✅ | ✅ |
| Postal address | ✅ | ❌ | ⚠️ lead pax only | ⚠️ lead pax only | ❌ | ✅ | ✅ | ❌ |
| Frequent flyer | ✅ (1st entry) | ✅ (1st entry) | ❌ | ❌ | ✅ (1st entry) | ✅ (all entries) | ❌ | ❌ |
| GST / corporate billing | ✅ SSR-based, booking-level | ❌ dead code | ✅ booking-level | ❌ dead code | ❌ | ✅ lead pax `employer` | ❌ | ✅ booking-level |
| Seat preference | ✅ | ⚠️ post-book only | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ post-PNR |
| Meal preference | ✅ | ⚠️ post-book only | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ post-PNR |
| Baggage preference | ✅ paid ancillary | ⚠️ post-book only | ✅ | ✅ | ✅ | ⚠️ post-book only | ❌ | ✅ post-PNR |
| Fast-forward / priority / lounge | ✅ paid ancillary | ❌ | ⚠️ declared, not wired | ⚠️ declared, not wired | ✅ paid ancillary | ❌ | ❌ | ❌ |
| Payment / FOP | ✅ booking-level card | n/a (not modeled) | ✅ booking-level card | ✅ agency account only | ✅ card or cash | n/a (separate flow) | n/a (external) | n/a (external) |
| Remarks (free text) | ✅ | ❌ | ❌ | ❌ | ✅ | ✅ (lead pax only) | ❌ | ❌ |

**Reading this matrix:** every supplier integration in this codebase collects a broadly similar internal passenger model (title, name, DOB, gender, nationality, passport, contact, frequent flyer, GST, seat/meal/baggage/ancillary preferences), but the amount of that model actually **transmitted** to each GDS/supplier varies significantly — several integrations only forward the lead passenger's contact details, several never send frequent-flyer or GST data, and a few known defects exist (Amadeus NDC's hardcoded passport issue date and `+91` phone code; TBO and Alliance Air never send frequent flyer at all; Navitaire never sends passport data at all). Treat this table as the current *implementation* state, not the underlying suppliers' full API capability.
