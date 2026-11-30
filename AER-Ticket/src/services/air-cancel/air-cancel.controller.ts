import { Request, Response } from "express";

import AirCancelService from "./air-cancel.service";
import { AirCancelRequest } from "../../interfaces/air-cancel.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";

class AirCancelController {
    static async handleCancelPNR(req: Request, res: Response) {
        try {
            logger.info("Received Gateway Cancel PNR Request");
            const result = await AirCancelService.cancelPNR(req.body as AirCancelRequest);
            saveLogInFile("air-cancel-result.json", { result } as any);
            logger.info("Sent Gateway Cancel PNR Response");
            res.status(200).json({ success: true, status: 200, message: "Cancellation processed successfully", data: result });
        } catch (error: any) {
            logger.error(`Error In Gateway Cancel PNR: ${error.message}`);
            res.status(error.status || 500).json({ success: false, status: error.status || 500, message: "Something went wrong", stack: error.stack, reason: error.reason || error.message });
        }
    }
}

export default AirCancelController;
