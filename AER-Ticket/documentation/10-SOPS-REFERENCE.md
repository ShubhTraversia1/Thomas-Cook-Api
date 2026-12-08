# 10 — SOPs & Reference

## Developer Onboarding Checklist

### Day 1 — Setup & Orientation

- [ ] Read [00-INDEX](00-INDEX.md), [01-PROJECT-OVERVIEW](01-PROJECT-OVERVIEW.md) and `CLAUDE.md`.
- [ ] Install Node.js and MongoDB; `npm install`; start with `npx ts-node src/main.ts`.
- [ ] `curl localhost:5008/api` and `/metrics`.
- [ ] Get access to an AerTicket TEST refresh token (from the platform team; never commit it).
- [ ] Run a BLR→MAA search directly against AER-Ticket ([11](11-SEED-DATA-AND-DEMO-ACCOUNTS.md)).

### Day 2 — Architecture Deep Dive

- [ ] Walk the AerTicket numbering 01–22 in [02-FUNCTIONAL-FLOW](02-FUNCTIONAL-FLOW.md).
- [ ] Trace search → fare-details → fare-rule with real IDs; note the `fareId` / `segmentId` pairing rule.
- [ ] Read the three composite services: `air-booking`, `air-cancel`, `post-booking-amendment`.
- [ ] In API-Gateway, read `getBaseUrl` (`config/config.ts`), `requestBody()` and `getVendorList()` (`core/vendor.helpers.ts`).

### Day 3 — Deep Code Understanding

- [ ] `src/aerticket/aerticket-types.ts`: the dynamic `itinerary_key` response shapes.
- [ ] `src/aerticket/aerticket-mappers.ts` and [13-BUSINESS-RULES-ENGINE](13-BUSINESS-RULES-ENGINE.md).
- [ ] Vendor logs in MongoDB for your test calls ([06](06-DATABASE-SCHEMA.md)).
- [ ] Go through the open items in [09](09-KNOWN-ISSUES-PENDING.md).

---

## SOP: How to Add a New AerTicket Endpoint

Example: 09 Hold Booking.

### Step 1: Confirm the contract
Fetch the current OpenAPI spec (SOP below). Copy the request and response shapes, including the dynamic keys.

### Step 2: Add the endpoint path
In `src/configs/config.ts`, add a key to the `Config.endpoints` interface **and** to both `testCreds` and `liveCreds`.

### Step 3: Add raw types
In `src/aerticket/aerticket-types.ts`, add `XxxRequest` / `XxxResponse` with the vendor's exact field names.

### Step 4: Add the normalized interface
Add `src/interfaces/<feature>.interface.ts` extending `SystemDetails` (plus `ReissueFields` if the vendor accepts reissue flags). Reuse `Journey`, `Itinerary` and `AirSegment` for flight data.

### Step 5: Add the service
`src/services/<feature>/<feature>.service.ts`, following the existing pattern:

```ts
const config = await getConfig(request.credentialType);
const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };
let vendorRequest: any = null, vendorResponse: any = null;
try {
    const accessToken = await getAccessToken(config, request.vendorList[0]?.credential?.refreshToken || "");
    vendorRequest = { /* snake_case body */ };
    const response = await postAerTicket<XxxResponse>(config, config.endpoints.xxx, vendorRequest, accessToken, headers);
    vendorResponse = response;
    if (response.response_meta_data?.session_break) throw new CustomError(response.response_meta_data.info || "...", 510, response);
    return { /* normalized */ };
} catch (error: any) {
    vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
    throw error;
} finally {
    saveVendorLog({ uniqueKey: request.uniqueKey, traceId: request.traceId, serviceName: "xxx",
        systemName: config.endpoints.xxx, systemEntity: request?.systemEntity || "", vendorCode: DEFAULTS.SUPPLIER_CODE,
        vendorRequest, requestDateTimeStamp: new Date(), vendorResponse, responseDateTimeStamp: new Date(),
        status: vendorResponse?.error ? "failure" : "success" });
}
```

Do not throw on vendor *state* strings (`failure`, `In-Progress`, `Pending`) when they are booking data; return them.

### Step 6: Add vendor logging
1. Add a member to the `ServiceName` enum in `src/interfaces/vendorLog.interface.ts`.
2. Copy any `src/models/vendor*Log.model.ts`, renaming the model and setting the default `serviceName`.
3. Add a `case` to `saveVendorLog` in `src/utils/vendor-log.ts`.

### Step 7: Add validation
Add `src/utils/validations/<feature>.validations.ts` with `credentialType`, `uniqueKey`, your fields, `...vendorListValidations` (and `...reissueFieldsValidations` if needed).

### Step 8: Add the controller and routes
Copy an existing controller and routes file. If the gateway will call it, use **the gateway's fixed URL for that domain** (check `getBaseUrl(vendor.vendorCode)` call sites in `API-Gateway/src/services`) and accept the gateway's body shape.

### Step 9: Mount in `main.ts`
Add `app.use("/api/<domain>", router)` **before** the `/api` catch-all.

### Step 10: Verify
Run `npx tsc --noEmit`, then make a TEST call (BLR→MAA chain) and check the vendor log.

---

## SOP: How to Add a Gateway-Shaped Composite Route

Use this when the gateway calls one URL but AerTicket needs several calls (the design decision: solve vendor gaps here, not in the gateway).

1. Find the gateway service and URL. Read what body it sends (`requestBody()` clones the client request and replaces `vendorList`) and what it reads back from `response.data`. Also read any post-processing it applies to every vendor's response, for example `mapTravellerDetails`.
2. Create `src/interfaces/<x>.interface.ts` describing the **gateway** shape (loosely typed).
3. Create `src/services/<x>/<x>.service.ts` that calls the existing granular services in sequence. Map IDs as the existing composites do: `recordLocator` = `bookingId`; `travellerId` = AerTicket pax id; itinerary resolved through ticket-status by origin/destination.
4. Report vendor state in the response (HTTP 200). Throw only for missing input or transport/auth errors.
5. Keep validation loose, and fail fast in the service with a `CustomError(…, 400)`.
6. Avoid field names the gateway rewrites (`seatPreferences`, `mealPreferences`, `baggagePreferences`, `ffwdPreferences`).
7. Do not change API-Gateway request or response handling without explicit approval. Logging-only gateway edits are acceptable.

---

## SOP: How to Fetch the AerTicket API Spec

The authoritative docs are a login-protected ReDoc page on the AerTicket TEST portal (`https://dev-booking.aerticket.in/documentation/redoc/`, a Django session login, not an API token).

1. Ask the platform team for the documentation portal login. Do not store it in the repo or in docs.
2. Log in through a browser, or script it: GET the page, read the CSRF cookie and the form token, then POST the login form with a `Referer` header.
3. With the authenticated session, download `…/documentation/redoc/?format=openapi`. This is a Swagger 2.0 JSON of about 1 MB; the Flights tag holds 01–22 and the workflow diagrams.
4. Extract only the operations you need. The file is large and full of `$ref`s.
5. Check the "What's New" changelog in the Flights tag description for breaking changes.

---

## SOP: How to Rotate or Change the AerTicket Refresh Token

AER-Ticket stores no credential. The token lives wherever API-Gateway gets its vendor list:

- **Deployed environments:** the vendor-list API (Astra / TravelOne vendor configuration) returns the AER credential. Update it there.
- **Local development:** the DEVELOPMENT-only fallback entry in `API-Gateway/src/core/vendor.helpers.ts` (region `AerTicket / SOTO (AER)`).

After rotating, run one search and check that `POST /auth/token/refresh` succeeds (a 401 or 502 from AER-Ticket means the token is wrong or expired).

---

## Demo/Test Credentials Reference

| Item | Where |
|------|-------|
| AerTicket TEST refresh token | Gateway vendor list (see the rotation SOP above); ask the platform team |
| AerTicket docs portal login | Ask the platform team |
| LIVE refresh token / host | Not yet issued or confirmed (AER-02) |

No credential values are recorded in this documentation.

---

## Troubleshooting Guide

| Symptom | Likely cause | What to check |
|---------|-------------|---------------|
| AER results missing from gateway search | Missing `fareType` (400), cabin not Economy (gateway filter), gateway 15 s timeout, no TEST inventory on the route | AER app log and `vendorapisearchlogs` for the `uniqueKey` + `traceId`; gateway search logs |
| 504 on search | Poll window (40 × 3 s) exhausted | Route inventory (use BLR→MAA on TEST) |
| 510 "session expired" | `session_break`: the session is older than 15 min, or a wrong `fareId` / `segmentId` pair | Use the pairs from fare-details; restart from search |
| 401 "refreshToken missing" | `vendorList[0].credential.refreshToken` empty | Gateway vendor list |
| 502 "token refresh returned no access token" | Token invalid or expired, or AerTicket auth failing | Rotate the token |
| 400 "Request failed with status code 400" from 07 | AerTicket rejected passenger data (mandatory fields per `airValidations`) | `vendorairbookinglogs` → `vendorResponse` holds the vendor errors |
| airBooking returns `pnrStatus: "Pending"` | Online payment (`paymentGatewayUrl` set) or purchase still in progress after 15 polls | `vendorpurchasestatuslogs`; call `/api/booking/ticket-status` later |
| airBooking returns `Failed` | Ticketing failed at AerTicket | `errorInfo[]`, ticket-status `bookingDetails[].error` |
| Gateway pricing / SSR / fare rule fails with a validation message | AER-12 body mismatch | Request body seen in the AER app log |
| Gateway shows "Something went wrong" | AER-10 envelope | `reason` in the AER response, and the app log |
| Nothing in `logs/dev-logs` | `NODE_ENV` not `DEVELOPMENT`, or the folder is missing | See [08](08-DEPLOYMENT-GUIDE.md) |

---

## Key File Quick-Reference Table

| Task | File |
|------|------|
| Change AerTicket host or paths | `src/configs/config.ts` |
| Change poll counts and timeouts | `src/configs/config.ts` (`DEFAULTS`) |
| Change search request building | `src/services/search/search.service.ts` |
| Change segment, cabin or SSR mapping | `src/aerticket/aerticket-mappers.ts` |
| Change booking response or status mapping | `src/services/air-booking/air-booking.service.ts` |
| Change cancellation orchestration | `src/services/air-cancel/air-cancel.service.ts` |
| Change post-booking orchestration | `src/services/post-booking-amendment/post-booking-amendment.service.ts` |
| Change validation | `src/utils/validations/*.validations.ts` |
| Change error envelope | `src/services/*/*.controller.ts`, `src/middleware/errorHandler.ts` |
| Add a vendor-log collection | `src/models/`, `src/interfaces/vendorLog.interface.ts`, `src/utils/vendor-log.ts` |

---

## Glossary of Project-Specific Terms

| Term | Meaning |
|------|---------|
| AerTicket | Supplier whose REST API this service wraps |
| SOTO | The flight category AerTicket is integrated for (per the SRS "AerTicket vendor integration traversia 1.0"); gated by a SOTO flag in the gateway (not yet implemented) |
| Crux | The flight platform: API-Gateway plus supplier microservices |
| `AER` | Placeholder gateway vendor code for this service |
| Refresh token / access token | Long-lived agency JWT / short-lived Bearer JWT minted from it per request |
| `session_id` | Search session (15 min), replayed on pre-booking calls |
| `session_break` | Vendor flag meaning the session is unusable; restart from 01. Also seen for mismatched fare/segment pairs. |
| `itinerary_key` | Bookable itinerary key, for example `BLR_MAA_1812`; `Journey.journeyKey` |
| `trip_key` | One leg inside a combinational itinerary; `AirSegment.group` |
| Combinational | Round Trip / Multi City returned as one itinerary with several trips |
| `segment_id` / `fare_id` | Vendor IDs selecting a flight option and fare; must be paired as fare details returns them |
| `booking_id` | AerTicket booking; used as the gateway `recordLocator` |
| `display_id` | Human-readable booking reference (FLT-XXXX-XXXX) |
| `itinerary_id` | UUID of a booked itinerary (from ticket status), needed for cancel, post-booking SSR and reissue |
| `journey_segment` | Key for a flight segment within an itinerary, used to key SSR selections |
| `air_validations` / `itinerary_validations` | Vendor flags saying which passenger fields are mandatory |
| `book_break` | Purchase paused by a fare or schedule change; resume with `bookBreak` / `bookProceed` |
| `is_soft_fail` | Vendor flag on a soft booking failure |
| Composite route | AER route that runs several AerTicket calls to answer one gateway call |
| Pass-through field | AerTicket-only field a client adds to a gateway request (`fareType`, `selectedSSR`, `aerSelectedSSR`) that reaches AER through the gateway's clone |
