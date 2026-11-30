import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { RequestTimer, runWithRequestTimer } from '../utils/request-timing';

/**
 * Starts a RequestTimer as soon as the request reaches the route and emits the SUMMARY line
 * when the response is sent (success or error path alike, since it hooks the response 'finish').
 *
 * Ensures traceId exists on the body so the timing lines of every service in the chain, the
 * vendor logs and the API response all carry the same id.
 */
export function requestTimingMiddleware(req: Request, res: Response, next: NextFunction) {
    if (req.body && typeof req.body === 'object') {
        req.body.traceId = req.body.traceId || randomUUID();
    }

    const vendorList = req.body?.vendorList;
    const vendorCode = Array.isArray(vendorList)
        ? vendorList.map((v: any) => v?.vendorCode).filter(Boolean).join(',')
        : '';

    const timer = new RequestTimer({
        endpoint: req.originalUrl,
        method: req.method,
        traceId: req.body?.traceId,
        uniqueKey: req.body?.uniqueKey,
        vendorCode,
        meta: {
            systemName: req.body?.systemName,
            travelType: req.body?.travelType,
            credentialType: req.body?.credentialType,
            sectors: Array.isArray(req.body?.sectors)
                ? req.body.sectors.map((s: any) => `${s?.origin}-${s?.destination}`).join('|')
                : undefined,
        },
    });

    // 'finish' = response fully sent. 'close' without 'finish' = the caller (JMeter, nginx, browser)
    // dropped the connection while we were still working, e.g. a client-side timeout.
    res.once('finish', () => timer.finish(res.statusCode ?? null, { outcome: 'RESPONDED' }));
    res.once('close', () => {
        if (!res.writableFinished) timer.finish(null, { outcome: 'CLIENT_DISCONNECTED' });
    });

    runWithRequestTimer(timer, () => next());
}
