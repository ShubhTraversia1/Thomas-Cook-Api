import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { CancelTicketRequest as VendorCancelTicketRequest, CancelTicketResponse as VendorCancelTicketResponse } from "../../aerticket/aerticket-types";
import { CancelTicketRequest, CancelTicketResponse } from "../../interfaces/cancellation.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";

class CancelTicketService {
    // AerTicket's own docs say to call ticket-status afterward for the authoritative
    // cancellation state — this service just relays the vendor's immediate ack and
    // doesn't throw on non-"success" status strings (only actual HTTP/network errors).
    static async cancelTicket(request: CancelTicketRequest): Promise<CancelTicketResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "");

            const cancelRequest: VendorCancelTicketRequest = {
                booking_id: request.bookingId,
                itinerary_id: request.itineraryId,
                remarks: request.remarks,
                pax_ids: request.paxIds,
            };
            vendorRequest = cancelRequest;
            saveLogInFile("cancel-ticket-request.json", cancelRequest as any);

            logger.info("Hit AerTicket Cancel Ticket");
            const response = await postAerTicket<VendorCancelTicketResponse>(
                config, config.endpoints.cancelTicket, cancelRequest, accessToken, headers
            );
            vendorResponse = response;
            saveLogInFile("cancel-ticket-response.json", response as any);

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                status: response.status,
                info: response.info || "",
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Cancel Ticket Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "cancel_ticket",
                systemName: config.endpoints.cancelTicket,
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

export default CancelTicketService;
