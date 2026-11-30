import { Request, Response } from "express";

import CancellationChargesService from "./cancellation-charges.service";
import { CancellationChargesRequest } from "../../interfaces/cancellation.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class CancellationChargesController {
    static async handleGetCancellationCharges(req: Request, res: Response) {
        try {
            logger.info("Received Get Cancellation Charges Request");
            const result = await CancellationChargesService.getCancellationCharges(req.body as CancellationChargesRequest);
            saveLogInFile("cancellation-charges-result.json", { result } as any);
            logger.info("Sent Cancellation Charges Response");
            res.status(200).json({ success: true, status: 200, message: "Cancellation charges retrieved successfully", data: result });
        } catch (cancellationChargesError: any) {
            logger.error(`Error In Get Cancellation Charges : ${cancellationChargesError.message}`);
            res.status(cancellationChargesError.status || 500).json({ success: false, status: cancellationChargesError.status || 500, message: "Something went wrong", stack: cancellationChargesError.stack, reason: cancellationChargesError.message });
        }
    }
}

export default CancellationChargesController;
