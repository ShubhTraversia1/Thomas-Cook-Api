import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { GetFareDetailsRequest, GetFareDetailsResponse } from "../../aerticket/aerticket-types";
import { FareDetailsRequest, FareDetailsResponse, FareOption } from "../../interfaces/pricing.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";
import CustomError from "../../utils/CustomError";

class FareDetailsService {
    static async getFareDetails(request: FareDetailsRequest): Promise<FareDetailsResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "");

            const fareDetailsRequest: GetFareDetailsRequest = {
                segment_id: request.segmentId,
                session_id: request.sessionId,
            };
            vendorRequest = fareDetailsRequest;
            saveLogInFile("get-fare-details-request.json", fareDetailsRequest as any);

            logger.info("Hit AerTicket Get Fare Details");
            const response = await postAerTicket<GetFareDetailsResponse>(
                config, config.endpoints.getFareDetails, fareDetailsRequest, accessToken, headers
            );
            vendorResponse = response;
            saveLogInFile("get-fare-details-response.json", response as any);

            if (response.response_meta_data?.session_break) {
                throw new CustomError(response.response_meta_data.info || "AerTicket session expired fetching fare details", 510, response);
            }

            const fares: FareOption[] = (response.fareDetails || []).map((fare) => ({
                fareId: fare.fare_id,
                segmentId: fare.segment_id,
                fareType: fare.fareType,
                supplierFareType: fare.supplier_fareType || "",
                publishedFare: fare.publishedFare,
                offeredFare: fare.offeredFare,
                discount: fare.Discount,
                currency: fare.currency,
                isRefundable: fare.isRefundable,
                isFreeMealAvailable: !!fare.IsFreeMealAvailable,
                isUpsellAllowed: !!fare.is_upsell_allowed,
                fareBreakdown: (fare.fareBreakdown || []).map((breakdown) => ({
                    passengerType: breakdown.passengerType,
                    baseFare: breakdown.baseFare,
                    tax: breakdown.tax,
                })),
            }));

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                sessionId: response.session_id,
                fares,
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Fare Details Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "fare_details",
                systemName: config.endpoints.getFareDetails,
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

export default FareDetailsService;
