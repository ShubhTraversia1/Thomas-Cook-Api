# 03 — Frontend Technical Guide

## N/A — Backend-Only Project

AER-Ticket is a **backend-only REST microservice**. It has no HTML, CSS or browser framework code. It sits between API-Gateway and the AerTicket supplier API.

---

## How Consumers Interact

| Aspect | Detail |
|--------|--------|
| Intended caller | API-Gateway only (`getBaseUrl('AER')` → `AERHost:AERPort`) |
| Protocol | HTTP; keep the service on the internal network |
| Format | JSON request and response bodies; gzip when the caller sends `Accept-Encoding: gzip` |
| Base URL | `http://<host>:5008/api/` |
| Credentials | Per request: `vendorList[0].credential.refreshToken` (the AerTicket agency token) |
| Environment selector | Request field `credentialType`: `TEST` or `LIVE` |
| Metrics | `GET /metrics` (Prometheus) |

---

## Consumer Integration Guide

1. Send the gateway's common request with a `vendorList` entry for vendor code `AER` that carries `credential.refreshToken`.
2. Follow the gateway flow: search → pricing → (SSR) → airBooking → post-booking (cancelPNR, postbooking airBooking).
3. AerTicket-only inputs that the gateway does not model are added by the **client** to the original request. They survive the gateway's clone:
   - `fareType` on search (required by AER-Ticket);
   - `journey[].travellerDetails[].selectedSSR` on booking;
   - `journey[].travellerDetails[].aerSelectedSSR` on the post-booking composite.
4. Success envelope (every route):
   ```json
   { "success": true, "status": 200, "message": "<route-specific text>", "data": { } }
   ```
5. Error envelopes. There are three; see [04-BACKEND-TECHNICAL-GUIDE.md](04-BACKEND-TECHNICAL-GUIDE.md#error-response-formats).
   - Validation failure (400): `{ success:false, status:400, message:"Validation error: <reasons>", errorInfo:[...] }`
   - Service failure: `{ success:false, status, message:"Something went wrong", reason, ... }`. The real cause is in `reason`, not `message`.
   - Fallback handler: `{ success:false, status, message, reason }`
6. Booking and cancellation outcomes arrive in an **HTTP 200**. Read `journey[].status.pnrStatus` (`Confirm`, `Hold`, `Pending`, `Failed`) and the cancellation `status`. Do not rely on the HTTP code alone.

For the full catalog see [05-API-REFERENCE.md](05-API-REFERENCE.md).
