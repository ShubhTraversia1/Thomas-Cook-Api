import { Request, Response } from "express";

import ReissuePaxInfoService from "./reissue-pax-info.service";
import { ReissuePaxInfoRequest } from "../../interfaces/reissue.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class ReissuePaxInfoController {
    static async handleGetReissuePaxInfo(req: Request, res: Response) {
        try {
            logger.info("Received Get Reissue Pax Info Request");
            const result = await ReissuePaxInfoService.getReissuePaxInfo(req.body as ReissuePaxInfoRequest);
            saveLogInFile("reissue-pax-info-result.json", { result } as any);
            logger.info("Sent Reissue Pax Info Response");
            res.status(200).json({ success: true, status: 200, message: "Reissue passenger info retrieved successfully", data: result });
        } catch (reissuePaxInfoError: any) {
            logger.error(`Error In Get Reissue Pax Info : ${reissuePaxInfoError.message}`);
            res.status(reissuePaxInfoError.status || 500).json({ success: false, status: reissuePaxInfoError.status || 500, message: "Something went wrong", stack: reissuePaxInfoError.stack, reason: reissuePaxInfoError.message });
        }
    }
}

export default ReissuePaxInfoController;
