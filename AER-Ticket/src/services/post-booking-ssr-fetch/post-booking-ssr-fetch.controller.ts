import { Request, Response } from "express";

import PostBookingSSRFetchService from "./post-booking-ssr-fetch.service";
import { PostBookingSSRFetchRequest } from "../../interfaces/post-booking-ssr.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class PostBookingSSRFetchController {
    static async handleGetPostBookingSSR(req: Request, res: Response) {
        try {
            logger.info("Received Post Booking SSR Fetch Request");
            const result = await PostBookingSSRFetchService.getPostBookingSSR(req.body as PostBookingSSRFetchRequest);
            saveLogInFile("post-booking-ssr-fetch-result.json", { result } as any);
            logger.info("Sent Post Booking SSR Fetch Response");
            res.status(200).json({ success: true, status: 200, message: "Post-booking ancillaries retrieved successfully", data: result });
        } catch (postBookingSSRFetchError: any) {
            logger.error(`Error In Post Booking SSR Fetch : ${postBookingSSRFetchError.message}`);
            res.status(postBookingSSRFetchError.status || 500).json({ success: false, status: postBookingSSRFetchError.status || 500, message: "Something went wrong", stack: postBookingSSRFetchError.stack, reason: postBookingSSRFetchError.message });
        }
    }
}

export default PostBookingSSRFetchController;
