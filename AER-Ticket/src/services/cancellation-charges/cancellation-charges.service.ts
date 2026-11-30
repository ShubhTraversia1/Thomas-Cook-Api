import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { GetCancellationChargesRequest, GetCancellationChargesResponse } from "../../aerticket/aerticket-types";
import { CancellationChargesRequest, CancellationChargesResponse } from "../../interfaces/cancellation.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";

class CancellationChargesService {
    static async getCancellationCharges(request: CancellationChargesRequest): Promise<CancellationChargesResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "");

            const chargesRequest: GetCancellationChargesRequest = {
                booking_id: request.bookingId,
                itinerary_id: request.itineraryId,
                pax_ids: request.paxIds,
            };
            vendorRequest = chargesRequest;
            saveLogInFile("get-cancellation-charges-request.json", chargesRequest as any);

            logger.info("Hit AerTicket Get Cancellation Charges");
            const response = await postAerTicket<GetCancellationChargesResponse>(
                config, config.endpoints.getCancellationCharges, chargesRequest, accessToken, headers
            );
            vendorResponse = response;
            saveLogInFile("get-cancellation-charges-response.json", response as any);

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                status: response.status,
                cancellationCharge: response.cancellation_charge,
                currency: response.currency,
                refundAmount: response.refund_amount,
                info: response.info || "",
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Cancellation Charges Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "cancellation_charges",
                systemName: config.endpoints.getCancellationCharges,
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

export default CancellationChargesService;
