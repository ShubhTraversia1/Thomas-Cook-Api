import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import {
    AerTicketItineraryBookingStatus,
    GetPurchaseStatusRequest as VendorGetPurchaseStatusRequest,
    GetPurchaseStatusResponse as VendorGetPurchaseStatusResponse,
} from "../../aerticket/aerticket-types";
import { ItineraryBookingStatus, PurchaseStatusRequest, PurchaseStatusResponse } from "../../interfaces/booking.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";

class PurchaseStatusService {
    // Unlike other operations, a "failure" or "In-Progress" `status` here is real
    // booking-state data the caller must inspect (per the vendor docs — check
    // is_soft_fail / book_break under each itinerary), not an API-call failure. This
    // endpoint's success response also has no response_meta_data/session_break field —
    // only network/HTTP errors (via axios) propagate as exceptions from this service.
    static async getPurchaseStatus(request: PurchaseStatusRequest, timeoutMs?: number): Promise<PurchaseStatusResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "", timeoutMs);

            const statusRequest: VendorGetPurchaseStatusRequest = {
                session_id: request.sessionId,
                booking_id: request.bookingId,
            };
            vendorRequest = statusRequest;
            saveLogInFile("get-purchase-status-request.json", statusRequest as any);

            logger.info("Hit AerTicket Get Purchase Status");
            const response = await postAerTicket<VendorGetPurchaseStatusResponse>(
                config, config.endpoints.getPurchaseStatus, statusRequest, accessToken, headers, timeoutMs
            );
            vendorResponse = response;
            saveLogInFile("get-purchase-status-response.json", response as any);

            const itineraries: ItineraryBookingStatus[] = (response.itineraries || []).map((itineraryKey) => {
                const itineraryStatus = (response as any)[itineraryKey] as AerTicketItineraryBookingStatus | undefined;
                return {
                    itineraryKey,
                    status: itineraryStatus?.status || "",
                    isSoftFail: !!itineraryStatus?.is_soft_fail,
                };
            });

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                status: response.status,
                info: response.info || "",
                displayId: response.display_id || "",
                isSoftFail: !!response.is_soft_fail,
                bookBreak: !!response.book_break,
                bookBreakDetails: response.book_break_details || {},
                itineraries,
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Purchase Status Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "purchase_status",
                systemName: config.endpoints.getPurchaseStatus,
                systemEntity: request?.systemEntity || "",
                vendorCode: DEFAULTS.SUPPLIER_CODE,
                vendorRequest,
                requestDateTimeStamp: new Date(),
                vendorResponse,
                responseDateTimeStamp: new Date(),
                status: vendorResponse?.error ? "failure" : "success",
            });
        }
    }
}

export default PurchaseStatusService;
