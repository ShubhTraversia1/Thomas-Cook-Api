import VendorApiSearchLog from '../models/vendorApiSearchLog.model';
import VendorFareRuleLog from '../models/vendorFareRuleLog.model';
import VendorFareDetailsLog from '../models/vendorFareDetailsLog.model';
import VendorAirPricingLog from '../models/vendorAirPricingLog.model';
import VendorSsrLog from '../models/vendorSsrLog.model';
import VendorAirBookingLog from '../models/vendorAirBookingLog.model';
import VendorPurchaseLog from '../models/vendorPurchaseLog.model';
import VendorPurchaseStatusLog from '../models/vendorPurchaseStatusLog.model';
import VendorTicketStatusLog from '../models/vendorTicketStatusLog.model';
import VendorCancellationChargesLog from '../models/vendorCancellationChargesLog.model';
import VendorCancelTicketLog from '../models/vendorCancelTicketLog.model';
import VendorReissuePaxInfoLog from '../models/vendorReissuePaxInfoLog.model';
import VendorPostBookingSSRFetchLog from '../models/vendorPostBookingSSRFetchLog.model';
import VendorPostBookingSSRBookLog from '../models/vendorPostBookingSSRBookLog.model';

// TODO: import each new `vendor*Log` model as it's added under src/models/, and add a
// matching `case` below (keyed by `logData.serviceName`, see ServiceName enum in
// src/interfaces/vendorLog.interface.ts). Mirrors the pattern used by sibling services.

export async function saveVendorLog(logData: any): Promise<void> {
    try {
        let serviceName = logData.serviceName;
        switch (serviceName) {
            case "search":
                const searchLog = new VendorApiSearchLog(logData);
                await searchLog.save();
                break;
            case "fare_rule":
                const fareRuleLog = new VendorFareRuleLog(logData);
                await fareRuleLog.save();
                break;
            case "fare_details":
                const fareDetailsLog = new VendorFareDetailsLog(logData);
                await fareDetailsLog.save();
                break;
            case "air_pricing":
                const airPricingLog = new VendorAirPricingLog(logData);
                await airPricingLog.save();
                break;
            case "ssr":
                const ssrLog = new VendorSsrLog(logData);
                await ssrLog.save();
                break;
            case "air_booking":
                const airBookingLog = new VendorAirBookingLog(logData);
                await airBookingLog.save();
                break;
            case "purchase":
                const purchaseLog = new VendorPurchaseLog(logData);
                await purchaseLog.save();
                break;
            case "purchase_status":
                const purchaseStatusLog = new VendorPurchaseStatusLog(logData);
                await purchaseStatusLog.save();
                break;
            case "ticket_status":
                const ticketStatusLog = new VendorTicketStatusLog(logData);
                await ticketStatusLog.save();
                break;
            case "cancellation_charges":
                const cancellationChargesLog = new VendorCancellationChargesLog(logData);
                await cancellationChargesLog.save();
                break;
            case "cancel_ticket":
                const cancelTicketLog = new VendorCancelTicketLog(logData);
                await cancelTicketLog.save();
                break;
            case "reissue_pax_info":
                const reissuePaxInfoLog = new VendorReissuePaxInfoLog(logData);
                await reissuePaxInfoLog.save();
                break;
            case "post_booking_ssr_fetch":
                const postBookingSSRFetchLog = new VendorPostBookingSSRFetchLog(logData);
                await postBookingSSRFetchLog.save();
                break;
            case "post_booking_ssr_book":
                const postBookingSSRBookLog = new VendorPostBookingSSRBookLog(logData);
                await postBookingSSRBookLog.save();
                break;
            default:
                console.error(`Unknown serviceName: ${serviceName}`);
                break;
        }
        console.log("Log saved successfully");
    } catch (error) {
        console.error("Error saving log:", error);
    }
}
