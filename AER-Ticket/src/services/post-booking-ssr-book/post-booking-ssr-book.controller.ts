import { Request, Response } from "express";

import PostBookingSSRBookService from "./post-booking-ssr-book.service";
import { PostBookingSSRBookRequest } from "../../interfaces/post-booking-ssr.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class PostBookingSSRBookController {
    static async handleBookPostBookingSSR(req: Request, res: Response) {
        try {
            logger.info("Received Post Booking SSR Book Request");
            const result = await PostBookingSSRBookService.bookPostBookingSSR(req.body as PostBookingSSRBookRequest);
            saveLogInFile("post-booking-ssr-book-result.json", { result } as any);
            logger.info("Sent Post Booking SSR Book Response");
            res.status(200).json({ success: true, status: 200, message: "Post-booking ancillary request submitted successfully", data: result });
        } catch (postBookingSSRBookError: any) {
            logger.error(`Error In Post Booking SSR Book : ${postBookingSSRBookError.message}`);
            res.status(postBookingSSRBookError.status || 500).json({ success: false, status: postBookingSSRBookError.status || 500, message: "Something went wrong", stack: postBookingSSRBookError.stack, reason: postBookingSSRBookError.message });
        }
    }
}

export default PostBookingSSRBookController;
