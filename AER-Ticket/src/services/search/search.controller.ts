// External imports
import { Request, Response } from "express";

// Internal imports
import SearchService from "./search.service";
import { SearchRequest } from "../../interfaces/search.interface";
import { saveLogInFile } from "../../utils/save-log";
import logger from "../../utils/logger";
import { addNearbyAirportDistance } from "../../utils/nearby-airport";


class SearchController {
    static async handleSearch(req: Request, res: Response) {
        try {
            logger.info("Received Search Request");
            const result = await SearchService.handleFlightSearch(req.body as SearchRequest);
            await addNearbyAirportDistance(result, req.body?.sectors);
            saveLogInFile("search-result.json", { result } as any);
            logger.info("Sent Search Response");
            res.status(200).json({ success: true, status: 200, message: "Search results retrieved successfully", data: result });
        } catch (searchError: any) {
            logger.error(`Error In Search : ${searchError.message}`);
            res.status(searchError.status || 500).json({ success: false, status: searchError.status || 500, message: "Something went wrong", stack: searchError.stack, reason: searchError.message });
        }
    }
}


export default SearchController;
