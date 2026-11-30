import { Request, Response } from "express";

import AirBookingService from "./air-booking.service";
import { AirBookingRequest } from "../../interfaces/air-booking.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";

class AirBookingController {
    static async handleAirBooking(req: Request, res: Response) {
        try {
            logger.info("Received Gateway Air Booking Request");
            const result = await AirBookingService.airBooking(req.body as AirBookingRequest);
            saveLogInFile("air-booking-result.json", { result } as any);
            logger.info("Sent Gateway Air Booking Response");
            res.status(200).json({ success: true, status: 200, message: "Booking processed successfully", data: result });
        } catch (error: any) {
            logger.error(`Error In Gateway Air Booking: ${error.message}`);
            res.status(error.status || 500).json({ success: false, status: error.status || 500, message: "Something went wrong", stack: error.stack, reason: error.reason || error.message });
        }
    }
}

export default AirBookingController;
