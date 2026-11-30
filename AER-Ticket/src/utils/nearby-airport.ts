import mongoose from "mongoose";
import logger from "./logger";

interface ICoordinates {
    latitude: number;
    longitude: number;
}

// Found coordinates are cached for the life of the process. Misses are not cached, so an
// airport added to the master later (e.g. NMI) is picked up without a restart.
const coordinatesCache = new Map<string, ICoordinates>();

/**
 * Sets `nearbyDistanceKm` and `searchedAirport` on every segment's departure and arrival.
 * Only the first departure and the last arrival of each leg are compared with the searched
 * sector; when they differ (e.g. searched BOM, flight lands at NMI) the straight-line distance
 * from the searched airport is returned. Connection airports and airports without coordinates stay null.
 */
export async function addNearbyAirportDistance(response: any, sectors: any[]): Promise<void> {
    try {
        const nearbyList: { airport: any, searchedCode: string }[] = [];

        (response?.journey || []).forEach((journey: any, journeyIdx: number) => {
            // Single-leg itineraries belong to the journey's sector. Most vendors keep the searched
            // origin/destination on the journey; otherwise fall back to the journey position.
            const journeySector = sectors?.find?.((sector: any) => sector?.origin === journey?.origin && sector?.destination === journey?.destination) ?? sectors?.[journeyIdx] ?? sectors?.[0];

            for (const itinerary of journey?.itinerary || []) {
                const legList: any[][] = [];
                const legIndexByGroup = new Map<string, number>();

                for (const segment of itinerary?.airSegments || []) {
                    for (const airport of [segment?.departure, segment?.arrival]) {
                        if (airport) {
                            airport.nearbyDistanceKm = null;
                            airport.searchedAirport = null;
                        }
                    }

                    const group = `${segment?.group ?? "0"}`;
                    if (!legIndexByGroup.has(group)) {
                        legIndexByGroup.set(group, legList.length);
                        legList.push([]);
                    }
                    legList[legIndexByGroup.get(group) as number].push(segment);
                }

                legList.forEach((segmentList: any[], legIdx: number) => {
                    // Combined itineraries (INT return / multi city) carry one group per searched sector
                    const sector = legList.length > 1 ? sectors?.[legIdx] : journeySector;
                    const departure = segmentList[0]?.departure;
                    const arrival = segmentList[segmentList.length - 1]?.arrival;

                    if (departure?.code && sector?.origin && departure.code !== sector.origin)
                        nearbyList.push({ airport: departure, searchedCode: sector.origin });
                    if (arrival?.code && sector?.destination && arrival.code !== sector.destination)
                        nearbyList.push({ airport: arrival, searchedCode: sector.destination });
                });
            }
        });

        if (!nearbyList.length) return;

        const coordinatesMap = await getCoordinates(nearbyList.flatMap(({ airport, searchedCode }) => [airport.code, searchedCode]));
        for (const { airport, searchedCode } of nearbyList) {
            const searchedCoordinates = coordinatesMap.get(searchedCode);
            const airportCoordinates = coordinatesMap.get(airport.code);
            if (!searchedCoordinates || !airportCoordinates) continue;

            // 0 km between two different airports means copied coordinates (e.g. NMI saved with BOM's), not a real distance
            const distanceKm = Math.round(getDistanceKm(searchedCoordinates, airportCoordinates));
            if (!distanceKm) continue;

            airport.nearbyDistanceKm = distanceKm;
            airport.searchedAirport = searchedCode;
        }
    } catch (error: any) {
        logger.error(`Error in addNearbyAirportDistance: ${error.message}`);
    }
}

async function getCoordinates(codeList: string[]): Promise<Map<string, ICoordinates>> {
    const coordinatesMap = new Map<string, ICoordinates>();
    const missingCodeList: string[] = [];
    for (const code of new Set(codeList)) {
        const cached = coordinatesCache.get(code);
        if (cached) coordinatesMap.set(code, cached);
        else missingCodeList.push(code);
    }

    const db = mongoose.connection.db;
    if (!missingCodeList.length || !db || mongoose.connection.readyState !== 1) return coordinatesMap;

    // Airport master first, then the lat/long master. Metropolitan-area rows (NYC, PAR, ...) are
    // skipped in both so a city code search does not show a distance against its own airports.
    const [airportList, latLongList] = await Promise.all([
        db.collection("airports").find({ airportCode: { $in: missingCodeList }, airportName: { $not: /metropolitan area/i } }, { projection: { airportCode: 1, latitude: 1, longitude: 1 } }).toArray(),
        db.collection("airportdetaillatlongs").find({ iatacode: { $in: missingCodeList }, airport: { $not: /metropolitan area/i } }, { projection: { iatacode: 1, latitude: 1, longitude: 1 } }).toArray()
    ]);

    const rowList = [
        ...airportList.map((row: any) => ({ code: row.airportCode, latitude: row.latitude, longitude: row.longitude })),
        ...latLongList.map((row: any) => ({ code: row.iatacode, latitude: row.latitude, longitude: row.longitude }))
    ];
    for (const row of rowList) {
        const coordinates = { latitude: parseFloat(row.latitude), longitude: parseFloat(row.longitude) };
        // Airport master defaults missing coordinates to "0"
        if (coordinatesMap.has(row.code) || isNaN(coordinates.latitude) || isNaN(coordinates.longitude) || (!coordinates.latitude && !coordinates.longitude)) continue;

        coordinatesMap.set(row.code, coordinates);
        coordinatesCache.set(row.code, coordinates);
    }
    return coordinatesMap;
}

function getDistanceKm(from: ICoordinates, to: ICoordinates): number {
    const toRadians = (degree: number) => degree * (Math.PI / 180);
    const a = Math.pow(Math.sin(toRadians(to.latitude - from.latitude) / 2), 2) +
        Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude)) * Math.pow(Math.sin(toRadians(to.longitude - from.longitude) / 2), 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
