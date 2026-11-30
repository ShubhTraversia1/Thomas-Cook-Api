import { configureEnvironment, MongoUrl } from './configs/config';
configureEnvironment();

// External imports
import express, { Request, Response } from 'express';
import "express-async-errors";
import { collectDefaultMetrics, register } from "prom-client";

// Internal imports
import errorHandler from './middleware/errorHandler';
import { connectionMongoDb } from './configs/connection';
import { enableGZipCompression } from './utils/compression';
import logger from './utils/logger';

import searchRoutes from "./services/search/search.routes";
import fareRuleRoutes from "./services/fare-rule/fare-rule.routes";
import fareDetailsRoutes from "./services/fare-details/fare-details.routes";
import pricingRoutes from "./services/pricing/pricing.routes";
import ssrRoutes from "./services/ssr/ssr.routes";
import createBookingRoutes from "./services/create-booking/create-booking.routes";
import purchaseRoutes from "./services/purchase/purchase.routes";
import purchaseStatusRoutes from "./services/purchase-status/purchase-status.routes";
import ticketStatusRoutes from "./services/ticket-status/ticket-status.routes";
import cancellationChargesRoutes from "./services/cancellation-charges/cancellation-charges.routes";
import cancelTicketRoutes from "./services/cancel-ticket/cancel-ticket.routes";
import reissuePaxInfoRoutes from "./services/reissue-pax-info/reissue-pax-info.routes";
import postBookingSSRFetchRoutes from "./services/post-booking-ssr-fetch/post-booking-ssr-fetch.routes";
import postBookingSSRBookRoutes from "./services/post-booking-ssr-book/post-booking-ssr-book.routes";
import airBookingRoutes from "./services/air-booking/air-booking.routes";
import airCancelRoutes from "./services/air-cancel/air-cancel.routes";
import postBookingAmendmentRoutes from "./services/post-booking-amendment/post-booking-amendment.routes";
// TODO: import each remaining feature's router as it's implemented.

process.on("uncaughtException", (err) => {
    logger.error(`UncaughtException Detected: ${err.message}`);
    logger.error(err.stack);
});

process.on("unhandledRejection", (reason, promise) => {
    logger.error(`unhandledRejection Detected: ${JSON.stringify(reason)}`);
});

const { PORT, NODE_ENV } = process.env;
console.table({ PORT, NODE_ENV });

const app = express();
collectDefaultMetrics();
app.use(express.json());
enableGZipCompression(app);

if (!PORT) throw new Error("PORT is not defined in .env file");

app.get('/metrics', async (req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
});

app.use("/api/flight", searchRoutes);
// fareRuleRoutes/ssrRoutes are mounted at their own domain prefix (not
// /api/flight) to match API-Gateway's fixed per-domain URL convention — see
// the route-path comments in fare-rule.routes.ts/ssr.routes.ts.
app.use("/api/fare", fareRuleRoutes);
app.use("/api/flight", fareDetailsRoutes);
app.use("/api/pricing", pricingRoutes);
app.use("/api/ssr", ssrRoutes);
app.use("/api/booking", createBookingRoutes);
app.use("/api/booking", purchaseRoutes);
app.use("/api/booking", purchaseStatusRoutes);
app.use("/api/booking", ticketStatusRoutes);
app.use("/api/cancel", cancellationChargesRoutes);
app.use("/api/cancel", cancelTicketRoutes);
app.use("/api/flight", reissuePaxInfoRoutes);
app.use("/api/postbooking", postBookingSSRFetchRoutes);
app.use("/api/postbooking", postBookingSSRBookRoutes);
// Gateway-facing orchestrating endpoints — see CLAUDE.md "Gateway-facing
// orchestration". Distinct from the granular routes above.
app.use("/api/booking", airBookingRoutes);
app.use("/api/cancel", airCancelRoutes);
app.use("/api/postbooking", postBookingAmendmentRoutes);
// TODO: mount each remaining feature's router here.

app.use("/api", (_req: Request, res: Response) => {
    res.json({ message: "AER Tickets API" });
})

connectionMongoDb(MongoUrl());

app.listen(PORT, () => {
    console.log(`AER TICKETS SERVICE RUNNING ON PORT ${PORT}`);
    console.log(`ACCESS LINK : http://localhost:${PORT}/api`);
})

app.use(errorHandler);
