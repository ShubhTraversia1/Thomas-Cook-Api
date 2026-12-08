# AER-Ticket — AerTicket (SOTO) supplier service

AER-Ticket is the AerTicket supplier microservice of the Crux flight platform. API-Gateway calls it for SOTO flights the same way it calls every other supplier service (Sabre, Amadeus, Navitaire, TBO, and so on). It translates the gateway's common request/response contract into AerTicket's REST/JSON API, which uses numbered endpoints `01`–`22` and a Bearer JWT minted from a refresh token.

| | |
|---|---|
| Runtime | Node.js + TypeScript + Express |
| Port | `5008` |
| Gateway vendor code | `AER` (placeholder, awaiting business confirmation) |
| Supplier API | AerTicket REST/JSON; TEST host is `https://dev-booking.aerticket.in/api`, LIVE host not configured yet |
| Storage | MongoDB, used for vendor request/response logs only |
| Version control | **None yet.** Create a git repository before the 2026-12-31 handover. |

Full documentation: **[documentation/00-INDEX.md](documentation/00-INDEX.md)**

---

## Setup

Prerequisites:

- Node.js 18 or later
- MongoDB reachable from the service (local default `mongodb://127.0.0.1:27017`)
- `nodemon` installed globally, only if you want `npm run dev`. It is not listed in `package.json`.

```bash
npm install
```

## Environment

Env loading happens in two stages (`src/configs/config.ts`):

1. `.env` is loaded first. It sets `NODE_ENV` (for example `DEVELOPMENT`).
2. `.env.<NODE_ENV lower-cased>` is loaded next and overrides it (for example `.env.development`).

| Key | Required | Purpose |
|-----|----------|---------|
| `NODE_ENV` | yes (in `.env`) | Picks the second env file. The exact uppercase value `DEVELOPMENT` also turns on JSON dumps to `logs/dev-logs/`. |
| `PORT` | yes | HTTP port. `5008` in every env file. Startup throws if it is missing. |
| `MONGO_URL` | no | MongoDB connection string. Defaults to a local instance when unset. |
| `APPLICATION_LOG_PATH` | no | Folder for winston daily log files. Defaults to `logs/app.log`. |
| `EXTERNAL_API_TIMEOUT_IN_SECONDS` | no | Default axios timeout for AerTicket calls. Only `.env.development` sets it (40). |
| `TIMING_LOG_ENABLED`, `TIMING_PER_REQUEST_FILES`, `TIMING_LOG_PATH`, `SERVICE_NAME` | no | Search timing logs (`src/utils/request-timing.ts`) |

This service stores **no AerTicket credentials**. The agency refresh token arrives on every request in `vendorList[0].credential.refreshToken`. The request field `credentialType` (`TEST` or `LIVE`) picks the AerTicket host, not `NODE_ENV`. The LIVE base URL is still an empty TODO in `src/configs/config.ts`.

Details: [documentation/07-ENVIRONMENT-CONFIGURATION.md](documentation/07-ENVIRONMENT-CONFIGURATION.md)

## Run

```bash
npm run dev               # nodemon + ts-node on src/main.ts (needs nodemon on PATH)
npx ts-node src/main.ts   # same thing without nodemon

npm run build             # tsc -> dist/
npm start                 # node dist/main.js
```

Check that it is up:

```bash
curl http://localhost:5008/api       # {"message":"AER Tickets API"}
curl http://localhost:5008/metrics   # Prometheus default metrics
```

## Routes at a glance

| Route | AerTicket API |
|-------|---------------|
| `POST /api/flight/search` | 01 + 02 (polling) |
| `POST /api/flight/fare-details` | 03 |
| `POST /api/fare/farerules` | 18 |
| `POST /api/pricing/airPricing` | 05 |
| `POST /api/ssr/getSSR` | 06 |
| `POST /api/booking/create-booking` / `purchase` / `purchase-status` / `ticket-status` | 07 / 11 / 10 / 15 |
| `POST /api/booking/airBooking` (gateway composite) | 07 → 11 → poll 10 → 15 |
| `POST /api/cancel/cancellation-charges` / `cancel-ticket` | 16 / 17 |
| `POST /api/cancel/cancelPNR` (gateway composite) | 15 → 16 → 17 → 15 |
| `POST /api/flight/reissue-pax-info` | 19 |
| `POST /api/postbooking/getSSR` / `post-booking-ssr/book` | 21 / 22 |
| `POST /api/postbooking/airBooking` (gateway composite) | 15 → 22 → 15 |

Full reference: [documentation/05-API-REFERENCE.md](documentation/05-API-REFERENCE.md)

## Tests

The project has no test suite, linter or formatter, like the other Crux microservices. `npx tsc --noEmit` type-checks cleanly (verified 2026-11-30).
