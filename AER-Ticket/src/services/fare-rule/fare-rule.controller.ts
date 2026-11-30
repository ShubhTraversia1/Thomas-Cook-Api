import { Request, Response } from "express";

import FareRuleService from "./fare-rule.service";
import { FareRuleRequest } from "../../interfaces/fare-rule.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class FareRuleController {
    static async handleGetFareRule(req: Request, res: Response) {
        try {
            logger.info("Received Get Fare Rule Request");
            const result = await FareRuleService.getFareRule(req.body as FareRuleRequest);
            saveLogInFile("fare-rule-result.json", { result } as any);
            logger.info("Sent Fare Rule Response");
            res.status(200).json({ success: true, status: 200, message: "Fare rule retrieved successfully", data: result });
        } catch (fareRuleError: any) {
            logger.error(`Error In Get Fare Rule : ${fareRuleError.message}`);
            res.status(fareRuleError.status || 500).json({ success: false, status: fareRuleError.status || 500, message: "Something went wrong", stack: fareRuleError.stack, reason: fareRuleError.message });
        }
    }
}

export default FareRuleController;
