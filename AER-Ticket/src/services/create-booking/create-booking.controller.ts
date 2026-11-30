import { Request, Response } from "express";

import CreateBookingService from "./create-booking.service";
import { CreateBookingRequest } from "../../interfaces/booking.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";


class CreateBookingController {
    static async handleCreateBooking(req: Request, res: Response) {
        try {
            logger.info("Received Create Booking Request");
            const result = await CreateBookingService.createBooking(req.body as CreateBookingRequest);
            saveLogInFile("create-booking-result.json", { result } as any);
            logger.info("Sent Create Booking Response");
            res.status(200).json({ success: true, status: 200, message: "Booking created successfully", data: result });
        } catch (createBookingError: any) {
            logger.error(`Error In Create Booking : ${createBookingError.message}`);
            res.status(createBookingError.status || 500).json({ success: false, status: createBookingError.status || 500, message: "Something went wrong", stack: createBookingError.stack, reason: createBookingError.message });
        }
    }
}

export default CreateBookingController;
