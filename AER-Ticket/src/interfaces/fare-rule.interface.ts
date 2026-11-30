import { SystemDetails } from "./common.interface";
import { AerTicketFareRulePolicyItem } from "../aerticket/aerticket-types";

export interface FareRuleRequest extends SystemDetails {
    fareId: string;
    segmentId: string;
    sessionId: string;
}

export interface MiniFareRules {
    reissue: AerTicketFareRulePolicyItem[];
    cancellation: AerTicketFareRulePolicyItem[];
    noShow: AerTicketFareRulePolicyItem[];
    seatChargeable: AerTicketFareRulePolicyItem[];
}

export interface FareRuleResponse {
    uniqueKey: string;
    traceId: string;
    fareRule: string;
    miniFareRules: MiniFareRules;
}
