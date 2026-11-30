import { Request, Response } from "express";

import SSRService from "./ssr.service";
import { SSRRequest } from "../../interfaces/ssr.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class SSRController {
    static async handleGetSSRDetails(req: Request, res: Response) {
        try {
            logger.info("Received Get SSR Details Request");
            const result = await SSRService.getSSRDetails(req.body as SSRRequest);
            saveLogInFile("ssr-result.json", { result } as any);
            logger.info("Sent SSR Details Response");
            res.status(200).json({ success: true, status: 200, message: "SSR details retrieved successfully", data: result });
        } catch (ssrError: any) {
            logger.error(`Error In Get SSR Details : ${ssrError.message}`);
            res.status(ssrError.status || 500).json({ success: false, status: ssrError.status || 500, message: "Something went wrong", stack: ssrError.stack, reason: ssrError.message });
        }
    }
}

export default SSRController;
