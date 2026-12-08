# 07 — Environment & Configuration

> This document lists env **key names** only. It does not record values for credentials or connection strings. AER-Ticket's own env files hold no AerTicket credentials: the refresh token arrives with every request.

## Environment Overview

| `NODE_ENV` (in `.env`) | File loaded second | Keys present in that file |
|------------------------|--------------------|---------------------------|
| `DEVELOPMENT` (current value) | `.env.development` | `PORT`, `MONGO_URL`, `APPLICATION_LOG_PATH` (empty), `EXTERNAL_API_TIMEOUT_IN_SECONDS` |
| `SIT` | `.env.sit` | `PORT`, `APPLICATION_LOG_PATH` |
| `STAGING` | `.env.staging` | `PORT`, `APPLICATION_LOG_PATH` |
| `TCDEV` | `.env.tcdev` | `PORT`, `APPLICATION_LOG_PATH` |
| `UAT` | `.env.uat` | `PORT`, `MONGO_URL` |
| `PRODUCTION` | `.env.production` | `PORT`, `MONGO_URL` |

`PORT` is `5008` in every file. Where `MONGO_URL` is absent (SIT, STAGING, TCDEV), the code default `mongodb://127.0.0.1:27017/microservices` applies. Where `MONGO_URL` is set, it points at a local MongoDB instance. Every deployed environment needs it pointed at that environment's database.

**`NODE_ENV` does not choose the AerTicket host.** The request field `credentialType` does.

---

## Prerequisites

- Node.js 18 or later
- MongoDB
- Outbound HTTPS from the host to AerTicket (`dev-booking.aerticket.in` for TEST; the LIVE host is still unknown)
- API-Gateway able to reach `AERHost:AERPort`

---

## Config Files Explained

### `package.json`

| Script | Command |
|--------|---------|
| `dev` | `nodemon`, which uses `nodemon.json`. **nodemon is not a dependency**: install it globally or use `npx ts-node src/main.ts`. |
| `build` | `tsc` → `dist/` |
| `start` | `node dist/main.js` |

### `tsconfig.json`

`target: ES2020`, `module: commonjs`, `rootDir: ./src`, `outDir: ./dist`, `strict: true`, `esModuleInterop`, `skipLibCheck`, `forceConsistentCasingInFileNames`.

### `nodemon.json`

`ext: ts`, `exec: ts-node src/main.ts`, ignores `*.log.*`.

### `.gitignore`

Ignores `node_modules/`, `dist/`, `build/`, `logs/`, `*.log`, IDE folders. **The `.env` and `.env.*` lines are commented out**, so the env files will be committed when the repository is created. They currently hold no credentials. Review them before the first commit (09, AER-01).

### `src/configs/config.ts`

| Export | Purpose |
|--------|---------|
| `configureEnvironment()` | Loads `<root>/.env`, then `<root>/.env.<NODE_ENV lower-cased>` with `override: true` and `debug: true` |
| `MongoUrl()` | `MONGO_URL`, or the local default |
| `getConfig(credentialType)` | `"TEST"` → `testCreds`; `"LIVE"` → `liveCreds`; anything else → `testCreds` (validation only lets `TEST` and `LIVE` through) |
| `DEFAULTS` | Supplier code and poll/timeout constants (below) |

**TEST vs LIVE**

| | TEST | LIVE |
|---|------|------|
| `BASE_URL` | `https://dev-booking.aerticket.in/api` | **`""` (empty, `// TODO: LIVE host not yet confirmed`)** |
| Endpoint paths | same for both | same for both |
| Selected by | `credentialType: "TEST"` in the request body | `credentialType: "LIVE"` in the request body |
| Credential | `vendorList[0].credential.refreshToken` (agency TEST token) | Same field, LIVE token |

With `credentialType: "LIVE"` every call currently goes to a URL with no host and fails. Fill in `liveCreds.BASE_URL` once AerTicket or the business confirms the production host (09, AER-02).

Endpoint paths (relative to `BASE_URL`):

| Key | Path | API # |
|-----|------|-------|
| `refreshToken` | `/auth/token/refresh` | auth |
| `startFlightSearch` | `/flights/flight-search` | 01 |
| `getFlightSearchData` | `/flights/flight-search-data` | 02 |
| `getFareDetails` | `/flights/fare-details` | 03 |
| `getUpdatedPricing` | `/flights/air-pricing` | 05 |
| `getSSRDetails` | `/flights/flight-ssr` | 06 |
| `createBooking` | `/flights/create-booking` | 07 |
| `getPurchaseStatus` | `/flights/purchase-status` | 10 |
| `purchaseTicket` | `/flights/purchase` | 11 |
| `getTicketStatus` | `/flights/ticket-status` | 15 |
| `getCancellationCharges` | `/flights/cancellation-charges` | 16 |
| `cancelTicket` | `/flights/cancel-ticket` | 17 |
| `getFareRule` | `/flights/get-fare-rule` | 18 |
| `getReissuePaxInfo` | `/flights/get-reissue-pax-info/` (trailing slash) | 19 |
| `postBookingSSRFetch` | `/flights/post-booking-ssr/fetch` | 21 |
| `postBookingSSRBook` | `/flights/post-booking-ssr/book` | 22 |

**`DEFAULTS`**

| Key | Value | Used by |
|-----|-------|---------|
| `SUPPLIER_CODE` | `"AER"` (TODO: confirm with business) | `Itinerary.provider`, vendor-log `vendorCode` |
| `SEARCH_POLL_INTERVAL_MS` | 3000 | search, 02 polling |
| `SEARCH_POLL_MAX_ATTEMPTS` | 40 | search, 02 polling |
| `PURCHASE_POLL_INTERVAL_MS` | 2000 | airBooking, 10 polling |
| `PURCHASE_POLL_MAX_ATTEMPTS` | 15 | airBooking, 10 polling |
| `BOOKING_API_TIMEOUT_MS` | 90000 | airBooking: every call, token refresh included |

---

## Environment Variables

| Key | Read in | Required | Default | Notes |
|-----|---------|----------|---------|-------|
| `NODE_ENV` | `config.ts`, `save-log.ts`, `main.ts` | yes | — | Lower-cased to pick the env file. The exact value `DEVELOPMENT` turns on `logs/dev-logs` dumps. |
| `PORT` | `main.ts` | yes | — | Startup throws without it. `5008`. |
| `MONGO_URL` | `config.ts#MongoUrl` | no | local `microservices` DB | Do not embed credentials while the connect log prints the URL. |
| `APPLICATION_LOG_PATH` | `logger.ts`, `request-timing.ts` | no | `logs/` | `/usr/local/applogs` in SIT, STAGING and TCDEV |
| `EXTERNAL_API_TIMEOUT_IN_SECONDS` | `utils/api.ts` | no | **no timeout** | Only `.env.development` sets it (40). Applies to every AerTicket call except those made by airBooking (90 s). |
| `SERVICE_NAME` | `request-timing.ts` | no | `AER-Ticket` | Timing-log file names |
| `TIMING_LOG_ENABLED` | `request-timing.ts` | no | `true` | `false` turns timing logs off |
| `TIMING_PER_REQUEST_FILES` | `request-timing.ts` | no | `true` | `false` keeps only the combined file |
| `TIMING_LOG_PATH` | `request-timing.ts` | no | `APPLICATION_LOG_PATH` or `logs` | |

### Related keys in API-Gateway (not this repo)

| Key | Where | Purpose |
|-----|-------|---------|
| `AERHost` | gateway env | Host for vendor code `AER` (falls back to the gateway's default host) |
| `AERPort` | gateway env | Port for `AER`. **Only the gateway's `.env.development` sets it (5008).** Add it to every gateway environment that should reach AER-Ticket. |
| `SEARCH_API_TIMEOUT_IN_SECONDS` | gateway env | Per-vendor search timeout. 15 in the gateway's SIT, STAGING, TCDEV, UAT and PRODUCTION files, which is shorter than AER-Ticket's polling window (09, AER-14). |

---

## Full Dependency List

### Production Dependencies

| Package | Declared | Installed |
|---------|----------|-----------|
| axios | ^1.7.9 | 1.19.0 |
| compression | ^1.7.5 | 1.8.1 |
| @types/compression | ^1.7.5 | (types; listed under dependencies) |
| dayjs | ^1.11.13 | 1.11.21 |
| dotenv | ^16.4.7 | 16.6.1 |
| express | ^4.21.2 | 4.22.2 |
| express-async-errors | ^3.1.1 | 3.1.1 |
| express-validator | ^7.2.0 | 7.3.2 |
| mongoose | ^8.9.2 | 8.24.2 |
| prom-client | ^15.1.3 | 15.1.3 |
| winston | ^3.17.0 | 3.19.0 |
| winston-daily-rotate-file | ^5.0.0 | 5.0.0 |

### Development Dependencies

| Package | Declared |
|---------|----------|
| @types/express | ^5.0.0 (note: Express 4 is used at runtime) |
| @types/mongoose | ^5.11.97 |
| @types/node | ^22.10.2 |
| ts-node | ^10.9.2 |
| typescript | ^5.7.2 (5.9.3 installed) |

---

## External Service Dependencies

| Service | Needed for | Failure effect |
|---------|-----------|----------------|
| AerTicket API | Every business route | 5xx or 510 from this service |
| MongoDB | Vendor logs; nearby-airport lookups | Service still runs; logs are lost; `nearbyDistanceKm` stays null |
| API-Gateway | The only caller in production | n/a |

---

## IDE Setup Recommendations

### VS Code

- Open the `AER-Ticket` folder on its own, so `tsconfig.json` is picked up.
- No ESLint or Prettier config exists. Keep the existing 4-space style.

### Debugging

`launch.json` example (not in the repo):

```json
{
  "type": "node", "request": "launch", "name": "AER-Ticket",
  "runtimeArgs": ["-r", "ts-node/register"], "args": ["${workspaceFolder}/src/main.ts"],
  "cwd": "${workspaceFolder}", "env": { "NODE_ENV": "DEVELOPMENT" }
}
```

Set `NODE_ENV=DEVELOPMENT` in uppercase and create `logs/dev-logs/` to get per-call JSON dumps.
