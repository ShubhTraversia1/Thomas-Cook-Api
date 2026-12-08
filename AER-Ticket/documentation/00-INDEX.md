# AER-Ticket (AerTicket / SOTO supplier) — Knowledge Transfer Documentation

**Project:** AER-Ticket (`aer-ticket-service`)
**Platform:** Crux flight platform (API-Gateway + per-supplier microservices)
**Date:** 2026-11-30
**Version:** 1.0.0 (from `package.json`)
**Technology:** Node.js / TypeScript / Express / MongoDB
**Supplier:** AerTicket REST/JSON API (Bearer JWT minted from a refresh token)
**Port:** 5008
**Gateway vendor code:** `AER` (placeholder, awaiting business confirmation)
**Handover deadline:** 2026-12-31

> **Not under version control.** As of 2026-11-30 `AER-Ticket/` has no git repository. Create one and push it before handover (see [09-KNOWN-ISSUES-PENDING.md](09-KNOWN-ISSUES-PENDING.md), AER-01).

---

## Document Inventory

| # | Document | Description |
|---|----------|-------------|
| 00 | [00-INDEX.md](00-INDEX.md) | Master index, quick-start guide |
| 01 | [01-PROJECT-OVERVIEW.md](01-PROJECT-OVERVIEW.md) | What the service does, architecture, tech stack, directory tree, design principles |
| 02 | [02-FUNCTIONAL-FLOW.md](02-FUNCTIONAL-FLOW.md) | End-to-end flows mapped to AerTicket API numbers 01–22, including the three gateway-shaped composite routes |
| 03 | [03-FRONTEND-TECHNICAL-GUIDE.md](03-FRONTEND-TECHNICAL-GUIDE.md) | **N/A** — backend-only service; how API-Gateway consumes it |
| 04 | [04-BACKEND-TECHNICAL-GUIDE.md](04-BACKEND-TECHNICAL-GUIDE.md) | Source walkthrough: startup, middleware, routes, services, vendor layer, errors, logging |
| 05 | [05-API-REFERENCE.md](05-API-REFERENCE.md) | Every REST route with request/response fields and examples |
| 06 | [06-DATABASE-SCHEMA.md](06-DATABASE-SCHEMA.md) | MongoDB vendor-log models, collections, query patterns, gotchas |
| 07 | [07-ENVIRONMENT-CONFIGURATION.md](07-ENVIRONMENT-CONFIGURATION.md) | Env key names, TEST vs LIVE selection (`credentialType`), config files, dependencies |
| 08 | [08-DEPLOYMENT-GUIDE.md](08-DEPLOYMENT-GUIDE.md) | Local setup, build, run, gateway wiring, troubleshooting |
| 09 | [09-KNOWN-ISSUES-PENDING.md](09-KNOWN-ISSUES-PENDING.md) | Known issues and pending work (ID / Issue / Status / Next step) |
| 10 | [10-SOPS-REFERENCE.md](10-SOPS-REFERENCE.md) | Onboarding, how to add an AerTicket endpoint, troubleshooting, glossary |
| 11 | [11-SEED-DATA-AND-DEMO-ACCOUNTS.md](11-SEED-DATA-AND-DEMO-ACCOUNTS.md) | Partly applies: no users or seeds; test credentials, test inventory routes, sample calls |
| 12 | [12-THIRD-PARTY-INTEGRATIONS.md](12-THIRD-PARTY-INTEGRATIONS.md) | AerTicket API, MongoDB, Prometheus, API-Gateway |
| 13 | [13-BUSINESS-RULES-ENGINE.md](13-BUSINESS-RULES-ENGINE.md) | Mapping rules, status rules, fare calculations, date formats |
| 14 | [14-EMAIL-AND-NOTIFICATION-SYSTEMS.md](14-EMAIL-AND-NOTIFICATION-SYSTEMS.md) | **N/A** for email/notifications; what is logged and where |

### Files that do not apply

The same 00–14 structure as `Sabre-SOAP-Services/documentation` is kept so the sets line up. These files exist but are mostly N/A:

| File | Why |
|------|-----|
| 03 Frontend | The service has no UI. The file only describes how API-Gateway calls it. |
| 11 Seed data & demo accounts | No user accounts, no seed scripts, no master data owned by this service. The file covers test credentials and test inventory instead. |
| 14 Email & notifications | No email, SMS, push or queue. The file only lists what is logged. |

Sabre's `API-SPECIFICATION.md`, `openapi.yaml` and `api-docs.html` have no AER-Ticket equivalent yet. [05-API-REFERENCE.md](05-API-REFERENCE.md) is the route reference.

---

## Quick-Start Guide for New Developers

### Prerequisites

- Node.js 18 or later (type-checks cleanly with the installed TypeScript 5.9)
- A reachable MongoDB instance (used only for vendor logs and the read-only airport lookups)
- An AerTicket TEST refresh token. It is supplied per request inside `vendorList[0].credential.refreshToken`, never stored in this service.
- `nodemon` installed globally if you want `npm run dev` (it is not in `package.json`, see AER-15)

### Steps

1. **Get the code.** There is no remote yet. Copy the `AER-Ticket/` folder, or clone once AER-01 is done.
2. **Install dependencies**
   ```bash
   npm install
   ```
3. **Configure environment.** `.env` sets `NODE_ENV`; `.env.<nodeEnv>` sets `PORT`, `MONGO_URL`, etc. Key names are in [07-ENVIRONMENT-CONFIGURATION.md](07-ENVIRONMENT-CONFIGURATION.md).
4. **Start MongoDB** (local default `mongodb://127.0.0.1:27017`).
5. **Start the service**
   ```bash
   npm run dev            # needs nodemon on PATH
   # or, without nodemon:
   npx ts-node src/main.ts
   ```
   The console prints `AER TICKETS SERVICE RUNNING ON PORT 5008`.
6. **Verify**
   ```bash
   curl http://localhost:5008/api        # {"message":"AER Tickets API"}
   curl http://localhost:5008/metrics    # Prometheus metrics
   ```
7. **Run a test search** against a route with TEST inventory (BLR→MAA, not DEL→BOM). See [11-SEED-DATA-AND-DEMO-ACCOUNTS.md](11-SEED-DATA-AND-DEMO-ACCOUNTS.md).

---

## Key Entry Points

| What | Where |
|------|-------|
| Application entry | `src/main.ts` |
| Env loading, AerTicket URLs, `DEFAULTS` (supplier code, poll and timeout values) | `src/configs/config.ts` |
| MongoDB connection | `src/configs/connection.ts` |
| Token refresh (refresh token → access token) | `src/aerticket/auth.ts` |
| Vendor HTTP wrapper (Bearer header) | `src/aerticket/aerticket-http.client.ts` |
| Raw AerTicket request/response types | `src/aerticket/aerticket-types.ts` |
| Shared vendor → common-contract mappers | `src/aerticket/aerticket-mappers.ts` |
| Search (01 + 02 polling) | `src/services/search/search.service.ts` |
| Gateway booking composite (07 → 11 → poll 10 → 15) | `src/services/air-booking/air-booking.service.ts` |
| Gateway cancel composite (15 → 16 → 17 → 15) | `src/services/air-cancel/air-cancel.service.ts` |
| Gateway post-booking composite (15 → 22 → 15) | `src/services/post-booking-amendment/post-booking-amendment.service.ts` |
| Vendor log routing | `src/utils/vendor-log.ts` |
| Developer guide for Claude Code | `CLAUDE.md` |

---

## Status Snapshot (as of 2026-11-30)

There is no commit history. The dates below are source-file modification dates. Where the change itself is not evident from the code, the table says so.

| Date (file mtime) | Area | What the code shows |
|-------------------|------|---------------------|
| 2026-08-12 | All features | Search, fare details, fare rule, pricing, SSR, booking chain, ticket status, cancellation, reissue pax info, post-booking SSR, and the three gateway composite routes |
| 2026-09-08 | Booking chain | `DEFAULTS.BOOKING_API_TIMEOUT_MS = 90000`, passed to every call made by `/api/booking/airBooking` |
| 2026-09-23 | Search | Per-request timing logs (`requestTimingMiddleware` on the search route, `attachAxiosTiming` in `utils/api.ts`) |
| 2026-10-19 | Validation | `validateRequest` puts the validation reasons in `message`, because API-Gateway only passes the vendor `message` on to the caller |
| 2026-10-28 | Search, pricing, ticket status services | Modified; the change is not recorded (no version control) |
| 2026-11-02 | Search | `nearbyDistanceKm` / `searchedAirport` added to search segments (`utils/nearby-airport.ts`) |

Not implemented: Hold-then-Confirm (09/13/14), reprice (12), fare upsell (04), offline cancellation (20). See [09-KNOWN-ISSUES-PENDING.md](09-KNOWN-ISSUES-PENDING.md).
