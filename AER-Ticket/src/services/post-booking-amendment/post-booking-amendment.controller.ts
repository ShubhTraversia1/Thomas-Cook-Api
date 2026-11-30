import { Request, Response } from "express";

import PostBookingAmendmentService from "./post-booking-amendment.service";
import { GatewayPostBookingRequest } from "../../interfaces/post-booking-amendment.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";

class PostBookingAmendmentController {
    static async handleAirBooking(req: Request, res: Response) {
        try {
            logger.info("Received Gateway Post Booking Amendment Request");
            const result = await PostBookingAmendmentService.handleAirBooking(req.body as GatewayPostBookingRequest);
            saveLogInFile("post-booking-amendment-result.json", { result } as any);
            logger.info("Sent Gateway Post Booking Amendment Response");
            res.status(200).json({ success: true, status: 200, message: "Post booking amendment processed successfully", data: result });
        } catch (error: any) {
            logger.error(`Error In Gateway Post Booking Amendment: ${error.message}`);
            res.status(error.status || 500).json({ success: false, status: error.status || 500, message: "Something went wrong", stack: error.stack, reason: error.reason || error.message });
        }
    }
}

export default PostBookingAmendmentController;
