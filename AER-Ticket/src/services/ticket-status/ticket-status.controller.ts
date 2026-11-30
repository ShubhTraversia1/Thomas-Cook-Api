import { Request, Response } from "express";

import TicketStatusService from "./ticket-status.service";
import { TicketStatusRequest } from "../../interfaces/ticket-status.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class TicketStatusController {
    static async handleGetTicketStatus(req: Request, res: Response) {
        try {
            logger.info("Received Get Ticket Status Request");
            const result = await TicketStatusService.getTicketStatus(req.body as TicketStatusRequest);
            saveLogInFile("ticket-status-result.json", { result } as any);
            logger.info("Sent Ticket Status Response");
            res.status(200).json({ success: true, status: 200, message: "Ticket status retrieved successfully", data: result });
        } catch (ticketStatusError: any) {
            logger.error(`Error In Get Ticket Status : ${ticketStatusError.message}`);
            res.status(ticketStatusError.status || 500).json({ success: false, status: ticketStatusError.status || 500, message: "Something went wrong", stack: ticketStatusError.stack, reason: ticketStatusError.message });
        }
    }
}

export default TicketStatusController;
