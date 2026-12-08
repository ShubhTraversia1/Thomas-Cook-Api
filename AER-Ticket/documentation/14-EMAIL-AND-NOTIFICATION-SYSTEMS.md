# 14 — Email & Notification Systems

## Email System

**N/A.** AER-Ticket sends no email. Booking confirmations and other customer communication are handled by the consuming platform. AerTicket's own notifications, if any, are configured on the AerTicket side.

---

## Notification System Architecture

**N/A.** No push, SMS, in-app notification, webhook or callback is implemented. AerTicket's asynchronous outcomes (purchase, cancellation, post-booking SSR) are obtained by **polling** (purchase status) or by re-reading ticket status, not through callbacks.

---

## Email Templates

**N/A.**

---

## Queue/Delivery Mechanism

**N/A.** No message queue. All work happens synchronously inside the HTTP request.

---

## SMTP Configuration

**N/A.** No SMTP keys exist in any env file.

---

## Application Event Logging

These events are logged. No alerts or notifications are triggered.

| Event | Level | Location | Destination |
|-------|-------|----------|-------------|
| Env file loading, root dir, `NODE_ENV`, `PORT` | console | `configs/config.ts`, `main.ts` | stdout |
| MongoDB connected / connection error | console | `configs/connection.ts` | stdout / stderr |
| Server started | console | `main.ts` | stdout |
| Incoming request received / response sent per route | info | controllers | winston (console + daily file) |
| Each AerTicket call: request time, URL, duration | info | `utils/api.ts` interceptors | winston |
| AerTicket call failure with request and response details | error / info | `utils/api.ts` | winston |
| Search not complete, poll attempt n/40 | info | `search.service.ts` | winston |
| airBooking step progress, purchase still In-Progress n/15 | info | `air-booking.service.ts` | winston |
| cancelPNR / post-booking step progress | info | composite services | winston |
| Validation errors | error | `middleware/validateRequest.ts` | winston |
| Service errors | error | each service `catch` | winston |
| Every AerTicket business call (request + response) | — | `utils/vendor-log.ts` | MongoDB `vendor*logs` |
| Search timing (RECEIVED, MARK, DOWNSTREAM_CALL, SUMMARY) | info | `utils/request-timing.ts` | timing log files |
| Per-call JSON dumps | — | `utils/save-log.ts` | `logs/dev-logs` (DEVELOPMENT only) |
| Uncaught exceptions / unhandled rejections | error | `main.ts` | winston |

---

## Audit Logging

### What's Logged

| What | Where | Retention |
|------|-------|-----------|
| AerTicket requests and responses (all business calls) | MongoDB vendor-log collections | Indefinite (no TTL) |
| Application events | Winston daily files | No automatic cleanup configured |
| Search timing | Timing log files | No automatic cleanup configured |
| Development dumps | `logs/dev-logs/` | Manual cleanup |

### What's NOT Logged

| What | Notes |
|------|-------|
| Token refresh calls | Not written to MongoDB (only the app log on error) |
| Caller identity, IP address | Not captured |
| Earlier search polls | Only the final 02 response is stored |

---

## Data Held in Logs

Vendor logs and development dumps contain full AerTicket payloads. Handle them under the platform's data-protection policy (access control, retention, deletion requests).

| Data type | Where found |
|-----------|-------------|
| Passenger names, gender, date of birth | create-booking, ticket-status and reissue logs |
| Passport and nationality details, PAN | create-booking, ticket-status and reissue logs |
| Email and phone (booking contact, GST contact) | create-booking and ticket-status logs |
| GST registration details | pricing, create-booking and ticket-status logs |

The service does not handle payment card data. Payment is either the agency Wallet or an AerTicket-hosted checkout URL.

---

## Recommendations

1. Add a TTL index (for example 90 days, per the platform retention policy) to the vendor-log collections.
2. Configure rotation and cleanup for the winston and timing log folders.
3. Add custom Prometheus metrics (AerTicket latency and failures per endpoint) and alert on 510/504 rates and on purchase-status ending in `Failed`.
