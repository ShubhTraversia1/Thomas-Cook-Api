import axios from 'axios';
import http from 'http';
import https from 'https';
import logger from './logger';
import { attachAxiosTiming } from './request-timing';

export const api = axios.create({
    httpAgent: new http.Agent({ keepAlive: true }),
    httpsAgent: new https.Agent({ keepAlive: true }),
    timeout: process.env.EXTERNAL_API_TIMEOUT_IN_SECONDS ? Number(process.env.EXTERNAL_API_TIMEOUT_IN_SECONDS) * 1000 : undefined,
});


// Request interceptor: store start time
api.interceptors.request.use((config) => {
    const now = new Date();
    const istTime = now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    config.headers.startTime = now.valueOf();
    const logKey = extractAction(config);
    logger.info(`Request Time(${logKey}) = ${istTime}`);
    logger.info(config.url);
    return config;
}, (error) => {
    return Promise.reject(error);
});

// Response interceptor: calculate duration
api.interceptors.response.use((response) => {
    const endTime = new Date();

    const logKey = extractAction(response.config);

    const ISTEndTime = endTime.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    logger.info(`Response Time(${logKey}) = ${ISTEndTime}`);

    const duration = (endTime.valueOf() - Number(response.config.headers.startTime)) / 1000;

    logger.info(`${duration}s - ${logKey}`);
    return response;
}, (error) => {
    const endTime = new Date();
    logger.error(`ERROR CALLING EXTERNAL API : ${error.message}`);
    logger.info(error.stack);

    if (error?.response?.config && error?.response?.config?.headers?.startTime) {
        logger.info("RQ");
        logger.info(error?.response?.config?.url);
        logger.info(error?.response?.config?.headers);
        logger.info(error?.response?.config?.data);

        logger.info("RS");
        logger.info(error?.response?.data || "NO RESPONSE");
        logger.info(error?.response?.headers || "NO RESPONSE HEADER");

        const duration = (endTime.valueOf() - Number(error?.response?.config?.headers?.startTime || "0")) / 1000;
        const logKey = extractAction(error?.response?.config);
        logger.info(`${duration}s - ${logKey}`);
    }

    return Promise.reject(error);
});

function extractAction(config: any) {
    const query = config?.url && parseURL(config?.url);
    return `${query?.action || "NO_ACTION"}-${config?.headers?.traceId || "UNKNOWN_TRACE_ID"}`;
}

function parseURL(urlStr: string) {
    const url = new URL(urlStr);
    const query: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
        query[key] = value.toUpperCase();
    });

    return query;
}

// Records every call made while a RequestTimer is active (see utils/request-timing.ts).
attachAxiosTiming(api);

export default api;
