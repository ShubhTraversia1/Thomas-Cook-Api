import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { buildReissueFields } from "../../aerticket/aerticket-mappers";
import { PurchaseTicketRequest as VendorPurchaseTicketRequest, PurchaseTicketResponse as VendorPurchaseTicketResponse } from "../../aerticket/aerticket-types";
import { PurchaseTicketRequest, PurchaseTicketResponse } from "../../interfaces/booking.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";
import CustomError from "../../utils/CustomError";

class PurchaseService {
    static async purchaseTicket(request: PurchaseTicketRequest, timeoutMs?: number): Promise<PurchaseTicketResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "", timeoutMs);

            const purchaseRequest: VendorPurchaseTicketRequest = {
                session_id: request.sessionId,
                amount: request.amount,
                booking_id: request.bookingId,
                payment_mode: request.paymentMode,
                book_break: request.bookBreak,
                book_proceed: request.bookProceed,
                ...buildReissueFields(request),
            };
            vendorRequest = purchaseRequest;
            saveLogInFile("purchase-ticket-request.json", purchaseRequest as any);

            logger.info("Hit AerTicket Purchase Ticket");
            const response = await postAerTicket<VendorPurchaseTicketResponse>(
                config, config.endpoints.purchaseTicket, purchaseRequest, accessToken, headers, timeoutMs
            );
            vendorResponse = response;
            saveLogInFile("purchase-ticket-response.json", response as any);

            if (response.response_meta_data?.session_break || !response.status) {
                throw new CustomError(response.response_meta_data?.info || "AerTicket purchase request failed", 510, response);
            }

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                status: response.status,
                gatewayUrl: response.gateway_url || response.razorpay_url || "",
                paymentId: response.payment_id || "",
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Purchase Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "purchase",
                systemName: config.endpoints.purchaseTicket,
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

export default PurchaseService;
