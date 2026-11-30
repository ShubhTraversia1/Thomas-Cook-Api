import api from "../utils/api";
import { Config } from "../configs/config";

// Thin POST wrapper for AerTicket's Flights endpoints — attaches the Bearer access
// token and builds the full URL from `Config`. Every Flights endpoint in the
// vendor's API is a POST with the access token in the Authorization header.
export async function postAerTicket<TResponse = unknown>(
    config: Config,
    endpoint: string,
    body: unknown,
    accessToken: string,
    headers?: Record<string, string>,
    timeoutMs?: number
): Promise<TResponse> {
    const url = `${config.BASE_URL}${endpoint}`;
    const response = await api.post<TResponse>(url, body, {
        headers: {
            Authorization: `Bearer ${accessToken}`,
            ...headers,
        },
        // Only set when a caller explicitly opts in (e.g. the booking flow) —
        // leaving it undefined preserves the shared api.ts default for every
        // other caller (search, etc.).
        timeout: timeoutMs,
    });
    return response.data;
}
