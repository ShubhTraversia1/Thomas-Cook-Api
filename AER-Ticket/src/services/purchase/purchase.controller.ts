import { Request, Response } from "express";

import PurchaseService from "./purchase.service";
import { PurchaseTicketRequest } from "../../interfaces/booking.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class PurchaseController {
    static async handlePurchaseTicket(req: Request, res: Response) {
        try {
            logger.info("Received Purchase Ticket Request");
            const result = await PurchaseService.purchaseTicket(req.body as PurchaseTicketRequest);
            saveLogInFile("purchase-ticket-result.json", { result } as any);
            logger.info("Sent Purchase Ticket Response");
            res.status(200).json({ success: true, status: 200, message: "Purchase request submitted successfully", data: result });
        } catch (purchaseError: any) {
            logger.error(`Error In Purchase Ticket : ${purchaseError.message}`);
            res.status(purchaseError.status || 500).json({ success: false, status: purchaseError.status || 500, message: "Something went wrong", stack: purchaseError.stack, reason: purchaseError.message });
        }
    }
}

export default PurchaseController;
