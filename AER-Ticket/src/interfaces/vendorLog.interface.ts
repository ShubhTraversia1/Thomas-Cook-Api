import { Document } from "mongoose";

// TODO: add one member per feature service as it's implemented.
// Each member must have a matching `case` in `saveVendorLog` (src/utils/vendor-log.ts)
// and a matching `vendor*Log` model in src/models/.
export enum ServiceName {
    SEARCH = "search",
    FARE_RULE = "fare_rule",
    FARE_DETAILS = "fare_details",
    AIR_PRICING = "air_pricing",
    SSR = "ssr",
    AIR_BOOKING = "air_booking",
    PURCHASE = "purchase",
    PURCHASE_STATUS = "purchase_status",
    TICKET_STATUS = "ticket_status",
    CANCELLATION_CHARGES = "cancellation_charges",
    CANCEL_TICKET = "cancel_ticket",
    REISSUE_PAX_INFO = "reissue_pax_info",
    POST_BOOKING_SSR_FETCH = "post_booking_ssr_fetch",
    POST_BOOKING_SSR_BOOK = "post_booking_ssr_book",
}

export enum Status {
    SUCCESS = "success",
    FAILURE = "failure",
    TIMEOUT = "timeout"
}

// Define an interface for the schema
export interface IVendorLog extends Document {
    uniqueKey?: string;
    traceId?: string;
    serviceName?: ServiceName;
    systemName?: string;
    systemEntity?: string;
    vendorCode?: string;
    vendorRequest?: any;
    requestDateTimeStamp?: Date;
    vendorResponse?: any;
    responseDateTimeStamp?: Date;
    status?: Status;
}
