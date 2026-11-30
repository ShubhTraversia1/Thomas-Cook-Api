import { Request, Response } from "express";

import CancelTicketService from "./cancel-ticket.service";
import { CancelTicketRequest } from "../../interfaces/cancellation.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class CancelTicketController {
    static async handleCancelTicket(req: Request, res: Response) {
        try {
            logger.info("Received Cancel Ticket Request");
            const result = await CancelTicketService.cancelTicket(req.body as CancelTicketRequest);
            saveLogInFile("cancel-ticket-result.json", { result } as any);
            logger.info("Sent Cancel Ticket Response");
            res.status(200).json({ success: true, status: 200, message: "Cancellation request submitted successfully", data: result });
        } catch (cancelTicketError: any) {
            logger.error(`Error In Cancel Ticket : ${cancelTicketError.message}`);
            res.status(cancelTicketError.status || 500).json({ success: false, status: cancelTicketError.status || 500, message: "Something went wrong", stack: cancelTicketError.stack, reason: cancelTicketError.message });
        }
    }
}

export default CancelTicketController;
