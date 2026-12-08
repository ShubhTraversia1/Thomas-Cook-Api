# 08 — Deployment Guide

## Step-by-Step Local Development Setup (First Time)

### 1. Prerequisites

- Node.js 18 or later and npm
- MongoDB (local or reachable)
- Optional: `npm i -g nodemon` for `npm run dev`

### 2. Get the Code

The service is **not in git yet**. Until AER-01 is done, copy the `AER-Ticket/` folder. After that:

```bash
git clone <repository-url>
cd AER-Ticket
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment

- `.env` must contain `NODE_ENV` (for example `DEVELOPMENT`).
- `.env.development` must contain `PORT` (5008). `MONGO_URL`, `APPLICATION_LOG_PATH` and `EXTERNAL_API_TIMEOUT_IN_SECONDS` are optional.
- For dev JSON dumps: keep `NODE_ENV=DEVELOPMENT` (uppercase) and create the folder:
  ```bash
  mkdir -p logs/dev-logs
  ```

### 5. Start MongoDB

```bash
mongod                                      # local install
# or
docker run -d -p 27017:27017 --name mongo mongo:7
```

### 6. Seed Data

Nothing is required. Optionally, the `airports` / `airportdetaillatlongs` collections (shared Crux master data) enable `nearbyDistanceKm` on search results.

### 7. Start the Development Server

```bash
npm run dev               # nodemon → ts-node src/main.ts
npx ts-node src/main.ts   # without nodemon
```

### 8. Verify the Server

```bash
curl http://localhost:5008/api        # {"message":"AER Tickets API"}
curl http://localhost:5008/metrics
```

Then run a TEST search for BLR→MAA ([11-SEED-DATA-AND-DEMO-ACCOUNTS.md](11-SEED-DATA-AND-DEMO-ACCOUNTS.md)).

---

## How to Start Dev Servers Together with API-Gateway

1. Start AER-Ticket on 5008.
2. In API-Gateway, `getBaseUrl('AER')` resolves to `AERHost` (default host) and `AERPort`. The gateway's `.env.development` already has `AERPort=5008`.
3. In development, the gateway's vendor list falls back to a hard-coded dev list (`API-Gateway/src/core/vendor.helpers.ts`, region `AerTicket / SOTO (AER)`) when no vendor-list API token is available. That entry is how AER gets into `vendorList` locally.
4. The gateway forwards `credential.refreshToken` to vendors (`requestBody()` in `vendor.helpers.ts`).
5. Search goes through the gateway only when the client request also carries `fareType` (AER-05), and only for Economy sectors (the gateway's `SUPPORTED_CABIN_CLASSES.AER = ["ECONOMY"]`).

---

## Production Build

### 1. Compile TypeScript

```bash
npm run build        # tsc → dist/
npx tsc --noEmit     # type-check only (clean on 2026-11-30)
```

### 2. Start Production Server

```bash
NODE_ENV=PRODUCTION node dist/main.js     # or: npm start (NODE_ENV taken from .env)
```

`ROOT_DIR` resolves two levels up from the compiled file, so `dist/` must sit next to the `.env*` files.

---

## Production Deployment Checklist

The repository has no Dockerfile, PM2 file or CI pipeline, which matches the other Crux services. Deployment is manual or handled by the platform team's own tooling.

### Before go-live

| Item | Status |
|------|--------|
| Git repository created and pushed (AER-01) | NOT DONE |
| `liveCreds.BASE_URL` filled in (AER-02) | NOT DONE (host unknown) |
| Real vendor code confirmed, replacing `AER` in the gateway and in `DEFAULTS.SUPPLIER_CODE` (AER-03) | NOT DONE |
| SOTO gating of the AER vendor in the gateway vendor list (AER-04) | NOT DONE |
| `fareType` source decided (AER-05) | NOT DONE |
| Error responses no longer include internal details (AER-09) | NOT DONE |
| `AERHost` / `AERPort` set in each gateway environment | Only gateway development |
| Gateway search timeout compatible with AerTicket polling (AER-14) | NOT DONE |
| `MONGO_URL` points at the environment's database | Check per environment |
| `APPLICATION_LOG_PATH` set and writable | SIT, STAGING, TCDEV only |
| `EXTERNAL_API_TIMEOUT_IN_SECONDS` set (otherwise non-booking calls have no timeout) | Development only |

### Infrastructure

- Port 5008 should be reachable only from API-Gateway.
- Outbound HTTPS to AerTicket.
- Prometheus can scrape `/metrics`.

---

## Recommended Production Architecture

```
  API-Gateway ──(internal network)──▶ AER-Ticket :5008 (1..n instances, stateless)
                                         │            │
                                         │            └──▶ MongoDB (vendor logs)
                                         └──▶ AerTicket HTTPS API
```

The service is stateless (no token cache, no session storage), so instances can be scaled horizontally behind a load balancer.

## PM2 Configuration (example, not in the repo)

```bash
npm run build
pm2 start dist/main.js --name aer-ticket
pm2 logs aer-ticket
pm2 restart aer-ticket
```

---

## Database Backup and Recovery

The vendor-log collections are the only data. Back them up with the platform's normal MongoDB tooling, for example:

```bash
mongodump --uri "$MONGO_URL" --collection vendorairbookinglogs --out ./backup
mongorestore --uri "$MONGO_URL" ./backup
```

---

## Troubleshooting Common Startup Issues

| Symptom | Cause | Fix |
|---------|-------|-----|
| `nodemon: command not found` | nodemon is not in `package.json` | `npm i -g nodemon`, or `npx ts-node src/main.ts` |
| `Error: PORT is not defined in .env file` | `.env.<env>` missing or `NODE_ENV` wrong | Check `.env` → `NODE_ENV`, and that `.env.<lower-case>` exists |
| `Error connecting to MongoDB` but the server runs | Mongo unreachable; the connect promise is not awaited | Fix `MONGO_URL`. Vendor logs are lost meanwhile. |
| No files in `logs/dev-logs` | `NODE_ENV` not exactly `DEVELOPMENT`, or the folder is missing | Set the uppercase value; `mkdir -p logs/dev-logs` |
| Every call fails with `credentialType: "LIVE"` | LIVE `BASE_URL` is empty | Use TEST until AER-02 is done |
| 400 `refreshToken is required for each credential` | Gateway vendor entry has no `refreshToken` | Configure the AER credential in the gateway vendor list |
| 400 `fareType is required` on gateway search | The client did not send `fareType` | Known gap AER-05 |
| 504 `did not complete within the polling window` | Route has no TEST inventory, or AerTicket is slow | Use BLR→MAA for TEST |
| 510 with a session expired message | `session_break`; also caused by a mismatched `fareId` / `segmentId` pair | Restart from search; use the pairs exactly as fare-details returned them |
| A wrong path returns `{"message":"AER Tickets API"}` | `/api` catch-all | Check the route against [05](05-API-REFERENCE.md) |
