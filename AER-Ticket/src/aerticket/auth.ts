import api from "../utils/api";
import { Config } from "../configs/config";
import { TokenResponse } from "./aerticket-types";
import CustomError from "../utils/CustomError";

// AerTicket issues a long-lived refresh token per agency (delivered out-of-band,
// forwarded to this service via vendorList[0].credential.refreshToken). Every
// vendor call needs a short-lived Bearer access token minted from it via
// POST /auth/token/refresh. There's no server-side session/token cache here —
// each incoming request to this service mints its own access token, mirroring
// the stateless per-call pattern used by Tbo-Services' session-manager.ts.
export async function getAccessToken(config: Config, refreshToken: string, timeoutMs?: number): Promise<string> {
    if (!refreshToken) throw new CustomError("AerTicket refreshToken missing from vendorList credential", 401);

    const url = `${config.BASE_URL}${config.endpoints.refreshToken}`;
    // Only set when a caller explicitly opts in (e.g. the booking flow) — leaving
    // it undefined preserves the shared api.ts default for every other caller.
    const response = await api.post<TokenResponse>(url, { refresh: refreshToken }, { timeout: timeoutMs });
    if (!response.data?.access) throw new CustomError("AerTicket token refresh returned no access token", 502, response.data);
    return response.data.access;
}
