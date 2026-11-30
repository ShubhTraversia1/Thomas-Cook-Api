import { Request, Response } from "express";

import PurchaseStatusService from "./purchase-status.service";
import { PurchaseStatusRequest } from "../../interfaces/booking.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class PurchaseStatusController {
    static async handleGetPurchaseStatus(req: Request, res: Response) {
        try {
            logger.info("Received Get Purchase Status Request");
            const result = await PurchaseStatusService.getPurchaseStatus(req.body as PurchaseStatusRequest);
            saveLogInFile("purchase-status-result.json", { result } as any);
            logger.info("Sent Purchase Status Response");
            res.status(200).json({ success: true, status: 200, message: "Purchase status retrieved successfully", data: result });
        } catch (purchaseStatusError: any) {
            logger.error(`Error In Get Purchase Status : ${purchaseStatusError.message}`);
            res.status(purchaseStatusError.status || 500).json({ success: false, status: purchaseStatusError.status || 500, message: "Something went wrong", stack: purchaseStatusError.stack, reason: purchaseStatusError.message });
        }
    }
}

export default PurchaseStatusController;
