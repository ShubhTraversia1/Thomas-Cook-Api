import { getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { GetFareRuleRequest, GetFareRuleResponse } from "../../aerticket/aerticket-types";
import { FareRuleRequest, FareRuleResponse } from "../../interfaces/fare-rule.interface";
import { DEFAULTS } from "../../configs/config";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";
import CustomError from "../../utils/CustomError";

class FareRuleService {
    static async getFareRule(request: FareRuleRequest): Promise<FareRuleResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "");

            const fareRuleRequest: GetFareRuleRequest = {
                fare_id: request.fareId,
                segment_id: request.segmentId,
                session_id: request.sessionId,
            };
            vendorRequest = fareRuleRequest;
            saveLogInFile("get-fare-rule-request.json", fareRuleRequest as any);

            logger.info("Hit AerTicket Get Fare Rule");
            const response = await postAerTicket<GetFareRuleResponse>(
                config, config.endpoints.getFareRule, fareRuleRequest, accessToken, headers
            );
            vendorResponse = response;
            saveLogInFile("get-fare-rule-response.json", response as any);

            if (response.response_meta_data?.session_break) {
                throw new CustomError(response.response_meta_data.info || "AerTicket session expired fetching fare rule", 510, response);
            }

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                fareRule: response.fare_rule,
                miniFareRules: {
                    reissue: response.mini_fare_rules?.REISSUE || [],
                    cancellation: response.mini_fare_rules?.CANCELLATION || [],
                    noShow: response.mini_fare_rules?.NO_SHOW || [],
                    seatChargeable: response.mini_fare_rules?.SEAT_CHARGEABLE || [],
                },
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Fare Rule Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "fare_rule",
                systemName: config.endpoints.getFareRule,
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

export default FareRuleService;
