import { Request, Response } from "express";

import PricingService from "./pricing.service";
import { PricingRequest } from "../../interfaces/pricing.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class PricingController {
    static async handleGetUpdatedPricing(req: Request, res: Response) {
        try {
            logger.info("Received Get Updated Pricing Request");
            const result = await PricingService.getUpdatedPricing(req.body as PricingRequest);
            saveLogInFile("pricing-result.json", { result } as any);
            logger.info("Sent Updated Pricing Response");
            res.status(200).json({ success: true, status: 200, message: "Updated pricing retrieved successfully", data: result });
        } catch (pricingError: any) {
            logger.error(`Error In Get Updated Pricing : ${pricingError.message}`);
            res.status(pricingError.status || 500).json({ success: false, status: pricingError.status || 500, message: "Something went wrong", stack: pricingError.stack, reason: pricingError.message });
        }
    }
}

export default PricingController;
