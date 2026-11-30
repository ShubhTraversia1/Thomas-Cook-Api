import { DEFAULTS, getConfig } from "../../configs/config";
import { getAccessToken } from "../../aerticket/auth";
import { postAerTicket } from "../../aerticket/aerticket-http.client";
import { AerTicketReissuePassenger, GetReissuePaxInfoRequest, GetReissuePaxInfoResponse } from "../../aerticket/aerticket-types";
import { ReissuePaxInfoRequest, ReissuePaxInfoResponse, ReissuePassenger } from "../../interfaces/reissue.interface";
import { saveVendorLog } from "../../utils/vendor-log";
import logger from "../../utils/logger";
import { saveLogInFile } from "../../utils/save-log";

function mapReissuePassenger(pax: AerTicketReissuePassenger): ReissuePassenger {
    return {
        type: pax.pax_type,
        title: pax.title,
        firstName: pax.first_name,
        lastName: pax.last_name,
        gender: pax.gender,
        dob: pax.dob,
        passport: pax.passport || "",
        passportExpiry: pax.passport_expiry || "",
        passportIssueDate: pax.passport_issue_date || "",
        passportIssueCountryCode: pax.passport_issue_country_code || "",
        isLeadPax: !!pax.is_lead_pax,
    };
}

class ReissuePaxInfoService {
    static async getReissuePaxInfo(request: ReissuePaxInfoRequest): Promise<ReissuePaxInfoResponse> {
        const config = await getConfig(request.credentialType);
        const credential = request.vendorList[0]?.credential;
        const headers = { traceId: request.traceId || "", uniqueKey: request.uniqueKey };

        let vendorRequest: any = null;
        let vendorResponse: any = null;

        try {
            const accessToken = await getAccessToken(config, credential?.refreshToken || "");

            const reissueRequest: GetReissuePaxInfoRequest = {
                old_booking_id: request.oldBookingId,
                old_itinerary_id: request.oldItineraryId,
                is_reissue: true,
            };
            vendorRequest = reissueRequest;
            saveLogInFile("get-reissue-pax-info-request.json", reissueRequest as any);

            logger.info("Hit AerTicket Get Reissue Pax Info");
            const response = await postAerTicket<GetReissuePaxInfoResponse>(
                config, config.endpoints.getReissuePaxInfo, reissueRequest, accessToken, headers
            );
            vendorResponse = response;
            saveLogInFile("get-reissue-pax-info-response.json", response as any);

            return {
                uniqueKey: request.uniqueKey,
                traceId: request.traceId || "",
                passengers: (response.reissue_info?.pax_info || []).map(mapReissuePassenger),
                contact: response.reissue_info?.contact,
                gstDetails: response.reissue_info?.gst_details || null,
            };
        } catch (error: any) {
            logger.error(`Error in AerTicket Reissue Pax Info Service: ${error.message}`);
            logger.error(error.stack);
            vendorResponse = { vendorResponse, error: { message: error.message, stack: error.stack, reason: error.reason } };
            throw error;
        } finally {
            saveVendorLog({
                uniqueKey: request.uniqueKey,
                traceId: request.traceId,
                serviceName: "reissue_pax_info",
                systemName: config.endpoints.getReissuePaxInfo,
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

export default ReissuePaxInfoService;
