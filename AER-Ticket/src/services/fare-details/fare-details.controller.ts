import { Request, Response } from "express";

import FareDetailsService from "./fare-details.service";
import { FareDetailsRequest } from "../../interfaces/pricing.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class FareDetailsController {
    static async handleGetFareDetails(req: Request, res: Response) {
        try {
            logger.info("Received Get Fare Details Request");
            const result = await FareDetailsService.getFareDetails(req.body as FareDetailsRequest);
            saveLogInFile("fare-details-result.json", { result } as any);
            logger.info("Sent Fare Details Response");
            res.status(200).json({ success: true, status: 200, message: "Fare details retrieved successfully", data: result });
        } catch (fareDetailsError: any) {
            logger.error(`Error In Get Fare Details : ${fareDetailsError.message}`);
            res.status(fareDetailsError.status || 500).json({ success: false, status: fareDetailsError.status || 500, message: "Something went wrong", stack: fareDetailsError.stack, reason: fareDetailsError.message });
        }
    }
}

export default FareDetailsController;
