import { AsyncLocalStorage } from 'async_hooks';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { createLogger, format, transports } from 'winston';
import 'winston-daily-rotate-file';

/**
 * Per-request timing log, used to see where time goes when many searches arrive together
 * (JMeter runs). The same module exists in API-Gateway and every supplier microservice, so
 * the lines from all services can be joined on `traceId` / `uniqueKey`.
 *
 * Two outputs, both under `${APPLICATION_LOG_PATH}` (or `logs/`):
 *
 * 1. ONE READABLE FILE PER SEARCH (the one to open by hand):
 *      timing/<service>/<YYYY-MM-DD>/<HH-mm-ss.SSS>_<traceId>.log
 *    Header, then one line per step in arrival order, then a summary block. Nothing from any
 *    other search is in the file. The file name sorts by arrival time.
 *
 * 2. ONE COMBINED JSON-LINES FILE PER DAY (for scripts / the report tool):
 *      timing-<service>-<YYYY-MM-DD>.log
 *    Events: RECEIVED, MARK, DOWNSTREAM_CALL, SUMMARY. All searches interleaved, each line
 *    tagged with its traceId.
 *
 * Env:
 *   TIMING_LOG_ENABLED=false        turns everything off
 *   TIMING_PER_REQUEST_FILES=false  keeps only the combined file
 *   TIMING_LOG_PATH                 overrides APPLICATION_LOG_PATH for timing output only
 */

export const SERVICE_NAME = process.env.SERVICE_NAME || 'AER-Ticket';

const ENABLED = (process.env.TIMING_LOG_ENABLED ?? 'true').toLowerCase() !== 'false';
const PER_REQUEST_FILES = (process.env.TIMING_PER_REQUEST_FILES ?? 'true').toLowerCase() !== 'false';
const basePath = process.env.TIMING_LOG_PATH || process.env.APPLICATION_LOG_PATH || 'logs';

function pad(n: number, width = 2) {
    return String(n).padStart(width, '0');
}

/** Local time as YYYY-MM-DD HH:mm:ss.SSS (no external dependency). */
export function formatTs(epochMs: number) {
    const d = new Date(epochMs);
    return `${formatDate(epochMs)} ${formatClock(epochMs)}`;
}

function formatDate(epochMs: number) {
    const d = new Date(epochMs);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatClock(epochMs: number) {
    const d = new Date(epochMs);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

const timingLogFormat = format.printf(({ message }) => {
    return `${formatTs(Date.now())} [timing] ${typeof message === 'string' ? message : JSON.stringify(message)}`;
});

export const timingLogger = createLogger({
    level: 'info',
    silent: !ENABLED,
    format: timingLogFormat,
    transports: [
        new transports.Console(),
        new transports.DailyRotateFile({
            filename: `${basePath}/timing-${SERVICE_NAME}-%DATE%.log`,
            datePattern: 'YYYY-MM-DD',
        }),
    ],
});

// ---- per-search readable file -------------------------------------------------------------

const knownDirs = new Set<string>();

function perRequestDir(epochMs: number) {
    const dir = path.join(basePath, 'timing', SERVICE_NAME, formatDate(epochMs));
    if (!knownDirs.has(dir)) {
        try { fs.mkdirSync(dir, { recursive: true }); } catch { /* best effort */ }
        knownDirs.add(dir);
    }
    return dir;
}

function safeName(s: string) {
    return (s || 'no-trace-id').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 80);
}

export interface IDownstreamCall {
    name: string;
    url: string;
    startedAt: number;
    endedAt: number;
    durationMs: number;
    status: 'success' | 'error';
    httpStatus: number | null;
}

interface IMark {
    name: string;
    at: number;
    sinceReceivedMs: number;
    sincePrevMs: number;
}

export interface IRequestTimerInit {
    endpoint: string;
    method?: string;
    traceId?: string;
    uniqueKey?: string;
    vendorCode?: string;
    meta?: Record<string, unknown>;
}

/**
 * Sums possibly-overlapping [start, end] intervals as wall-clock time. Parallel downstream calls
 * (Promise.all / allSettled) overlap, so a plain sum would over-count the time spent waiting.
 */
function mergedWallClockMs(calls: IDownstreamCall[]) {
    if (calls.length === 0) return 0;
    const sorted = [...calls].sort((a, b) => a.startedAt - b.startedAt);
    let total = 0;
    let curStart = sorted[0].startedAt;
    let curEnd = sorted[0].endedAt;
    for (let i = 1; i < sorted.length; i++) {
        const c = sorted[i];
        if (c.startedAt <= curEnd) {
            curEnd = Math.max(curEnd, c.endedAt);
        } else {
            total += curEnd - curStart;
            curStart = c.startedAt;
            curEnd = c.endedAt;
        }
    }
    total += curEnd - curStart;
    return total;
}

function metaToText(meta?: Record<string, unknown>) {
    if (!meta) return '';
    return Object.entries(meta)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`)
        .join('  ');
}

/** "59.697 sec" for >= 1000ms, "725 ms" below that. */
function formatDuration(ms: number) {
    return ms >= 1000 ? `${(ms / 1000).toFixed(3)} sec` : `${Math.round(ms)} ms`;
}

function centered(text: string, width: number) {
    const pad = Math.max(0, width - text.length);
    const left = Math.floor(pad / 2);
    return ' '.repeat(left) + text + ' '.repeat(pad - left);
}

export interface IProviderResult {
    vendor: string;
    supplierName: string;
    startedAt: number;
    endedAt: number;
    durationMs: number;
    success: boolean;
    httpStatus: number | null;
    itineraries: number;
}

export class RequestTimer {
    readonly id = randomUUID();
    readonly receivedAt = Date.now();
    readonly endpoint: string;
    readonly method: string;
    traceId: string;
    uniqueKey: string;
    vendorCode: string;
    private meta: Record<string, unknown>;
    private marks: IMark[] = [];
    private calls: IDownstreamCall[] = [];
    private providerResults: IProviderResult[] = [];
    private lastMarkAt: number;
    private lastLineAt: number;
    private finished = false;
    private file: string | null = null;

    constructor(init: IRequestTimerInit) {
        this.endpoint = init.endpoint;
        this.method = init.method || 'POST';
        this.traceId = init.traceId || '';
        this.uniqueKey = init.uniqueKey || '';
        this.vendorCode = init.vendorCode || '';
        this.meta = init.meta || {};
        this.lastMarkAt = this.receivedAt;
        this.lastLineAt = this.receivedAt;

        if (ENABLED && PER_REQUEST_FILES) {
            const clock = formatClock(this.receivedAt).replace(/:/g, '-');
            this.file = path.join(perRequestDir(this.receivedAt), `${clock}_${safeName(this.traceId)}.log`);
            this.writeRaw([
                '='.repeat(100),
                `service    : ${SERVICE_NAME}`,
                `traceId    : ${this.traceId}`,
                `uniqueKey  : ${this.uniqueKey}`,
                `endpoint   : ${this.method} ${this.endpoint}`,
                `request    : ${metaToText({ vendors: this.vendorCode, ...this.meta })}`,
                `received   : ${formatTs(this.receivedAt)}`,
                '-'.repeat(100),
                `${'time'.padEnd(13)} ${'t+ms'.padStart(7)} ${'step+ms'.padStart(8)}  event`,
            ].join('\n') + '\n');
        }

        timingLogger.info({
            event: 'RECEIVED',
            ...this.identity(),
            receivedAt: formatTs(this.receivedAt),
            receivedAtEpochMs: this.receivedAt,
            ...this.meta,
        });
        this.writeLine(this.receivedAt, 'RECEIVED');
    }

    private identity() {
        return {
            service: SERVICE_NAME,
            timerId: this.id,
            endpoint: this.endpoint,
            method: this.method,
            traceId: this.traceId,
            uniqueKey: this.uniqueKey,
            vendorCode: this.vendorCode,
        };
    }

    private writeChain: Promise<void> = Promise.resolve();

    /** Appends asynchronously but strictly in call order, so rows never land swapped. */
    private writeRaw(text: string) {
        const file = this.file;
        if (!file) return;
        this.writeChain = this.writeChain.then(() => fs.promises.appendFile(file, text)).catch(() => { /* best effort */ });
    }

    /** One timeline row in the per-search file: clock, ms since received, ms since previous row. */
    private writeLine(at: number, text: string) {
        if (!this.file) return;
        const row = `${formatClock(at).padEnd(13)} ${String(at - this.receivedAt).padStart(7)} ${String(at - this.lastLineAt).padStart(8)}  ${text}\n`;
        this.lastLineAt = at;
        this.writeRaw(row);
    }

    /** Records that a named phase of this service's own processing has just completed. */
    mark(name: string, meta?: Record<string, unknown>) {
        const now = Date.now();
        const mark: IMark = {
            name,
            at: now,
            sinceReceivedMs: now - this.receivedAt,
            sincePrevMs: now - this.lastMarkAt,
        };
        this.lastMarkAt = now;
        this.marks.push(mark);

        timingLogger.info({
            event: 'MARK',
            ...this.identity(),
            phase: name,
            at: formatTs(now),
            sinceReceivedMs: mark.sinceReceivedMs,
            sincePrevMarkMs: mark.sincePrevMs,
            ...(meta || {}),
        });
        this.writeLine(now, `${name.padEnd(30)} ${metaToText(meta)}`.trimEnd());
    }

    /** Records one completed outbound HTTP call (vendor API or another microservice). */
    recordDownstreamCall(call: Omit<IDownstreamCall, 'durationMs'>) {
        const full: IDownstreamCall = { ...call, durationMs: call.endedAt - call.startedAt };
        this.calls.push(full);

        timingLogger.info({
            event: 'DOWNSTREAM_CALL',
            ...this.identity(),
            downstreamApi: full.name,
            url: full.url,
            status: full.status,
            httpStatus: full.httpStatus,
            startedAt: formatTs(full.startedAt),
            endedAt: formatTs(full.endedAt),
            downstreamDurationMs: full.durationMs,
            startedSinceReceivedMs: full.startedAt - this.receivedAt,
        });
        this.writeLine(
            full.endedAt,
            `CALL DONE ${full.name.padEnd(20)} ${String(full.durationMs).padStart(7)} ms  ${full.status}${full.httpStatus ? ' ' + full.httpStatus : ''}  (sent ${formatClock(full.startedAt)})  ${full.url}`
        );
    }

    /**
     * Records one vendor's outcome for a multi-vendor fan-out (e.g. API-Gateway calling every
     * supplier microservice for a search). Drives the "VENDOR-WISE RESPONSE TIME" table in the
     * per-search file; only used by orchestrators that call more than one vendor per request.
     */
    recordProviderResult(result: Omit<IProviderResult, 'durationMs'>) {
        this.providerResults.push({ ...result, durationMs: result.endedAt - result.startedAt });
    }

    /** Renders the "SEARCH SUMMARY" / "VENDOR-WISE RESPONSE TIME" boxed report. */
    private renderProviderReport(httpStatus: number | null, respondedAt: number, totalMs: number, downstreamMs: number, processingMs: number) {
        const W = 80;
        const rows = [...this.providerResults].sort((a, b) => b.durationMs - a.durationMs);
        const succeeded = rows.filter((r) => r.success).length;
        const itineraries = rows.reduce((n, r) => n + (r.itineraries || 0), 0);

        const lines: string[] = [];
        lines.push('='.repeat(W));
        lines.push(centered('SEARCH SUMMARY', W));
        lines.push('='.repeat(W));
        lines.push('');
        lines.push(`  ${'Metric'.padEnd(48)}${'Time'.padStart(18)}`);
        lines.push('  ' + '-'.repeat(66));
        lines.push(`  ${'Request received'.padEnd(48)}${formatClock(this.receivedAt).padStart(18)}`);
        lines.push(`  ${'Final response'.padEnd(48)}${formatClock(respondedAt).padStart(18)}`);
        lines.push('  ' + '-'.repeat(66));
        lines.push(`  ${'Total API time'.padEnd(48)}${formatDuration(totalMs).padStart(18)}`);
        lines.push(`  ${'Downstream waiting'.padEnd(48)}${formatDuration(downstreamMs).padStart(18)}`);
        lines.push(`  ${"API's own processing".padEnd(48)}${formatDuration(processingMs).padStart(18)}`);
        lines.push('  ' + '-'.repeat(66));
        lines.push(`  ${'Providers called'.padEnd(48)}${String(rows.length).padStart(18)}`);
        lines.push(`  ${'Providers successful'.padEnd(48)}${String(succeeded).padStart(18)}`);
        lines.push(`  ${'Final itineraries'.padEnd(48)}${String(itineraries).padStart(18)}`);
        lines.push('');
        lines.push('='.repeat(W));
        lines.push(centered('VENDOR-WISE RESPONSE TIME', W));
        lines.push('='.repeat(W));
        lines.push('');
        lines.push(`  ${'Vendor'.padEnd(8)} ${'Supplier'.padEnd(21)} ${'Response Time'.padStart(14)}    ${'Status'.padEnd(9)} ${'Itineraries'.padStart(11)}`);
        lines.push('  ' + '-'.repeat(72));
        for (const r of rows) {
            const status = `${r.success ? 'OK' : 'FAIL'}`.padEnd(4) + ` ${r.httpStatus ?? '-'}`;
            lines.push(`  ${r.vendor.padEnd(8)} ${r.supplierName.padEnd(21)} ${formatDuration(r.durationMs).padStart(14)}    ${status.padEnd(9)} ${String(r.itineraries).padStart(11)}`);
        }
        lines.push('  ' + '-'.repeat(72));
        lines.push('');
        lines.push('='.repeat(W));
        return lines.join('\n') + '\n';
    }

    /**
     * Emits the SUMMARY. Safe to call more than once; only the first call logs.
     * `outcome` is RESPONDED when the response was sent, CLIENT_DISCONNECTED when the caller
     * closed the connection first (e.g. JMeter / nginx timeout) while work was still running.
     */
    finish(httpStatus: number | null, meta?: Record<string, unknown>) {
        if (this.finished) return;
        this.finished = true;

        const respondedAt = Date.now();
        const totalMs = respondedAt - this.receivedAt;
        // Provider results (vendor fan-out) are downstream time too; merge both sets so overlap
        // between them isn't double-counted.
        const allDownstreamIntervals: IDownstreamCall[] = [
            ...this.calls,
            ...this.providerResults.map((r) => ({ name: r.vendor, url: '', startedAt: r.startedAt, endedAt: r.endedAt, durationMs: r.durationMs, status: (r.success ? 'success' : 'error') as 'success' | 'error', httpStatus: r.httpStatus })),
        ];
        const downstreamMs = mergedWallClockMs(allDownstreamIntervals);
        const downstreamSumMs = allDownstreamIntervals.reduce((sum, c) => sum + c.durationMs, 0);
        const processingMs = totalMs - downstreamMs;
        const outcome = (meta?.outcome as string) || 'RESPONDED';

        timingLogger.info({
            event: 'SUMMARY',
            ...this.identity(),
            httpStatus,
            outcome,
            receivedAt: formatTs(this.receivedAt),
            respondedAt: formatTs(respondedAt),
            totalMs,
            downstreamMs,        // wall-clock time spent waiting on downstream calls (parallel calls merged)
            downstreamSumMs,     // plain sum of every downstream call's duration
            processingMs,        // totalMs - downstreamMs = time spent inside this service
            downstreamCallCount: this.calls.length,
            downstreamCalls: this.calls.map((c) => ({
                downstreamApi: c.name,
                url: c.url,
                status: c.status,
                httpStatus: c.httpStatus,
                startedAt: formatTs(c.startedAt),
                endedAt: formatTs(c.endedAt),
                durationMs: c.durationMs,
            })),
            phases: this.marks.map((m) => ({
                phase: m.name,
                at: formatTs(m.at),
                sinceReceivedMs: m.sinceReceivedMs,
                sincePrevMarkMs: m.sincePrevMs,
            })),
            ...(this.providerResults.length
                ? { providers: this.providerResults.map((r) => ({ vendor: r.vendor, supplierName: r.supplierName, durationMs: r.durationMs, success: r.success, httpStatus: r.httpStatus, itineraries: r.itineraries })) }
                : {}),
            ...this.meta,
            ...(meta || {}),
        });

        if (this.file) {
            this.writeLine(respondedAt, outcome === 'RESPONDED' ? `RESPONDED http ${httpStatus ?? '?'}` : `${outcome} (caller closed the connection; work below this line, if any, finished after that)`);

            if (this.providerResults.length > 0) {
                this.writeRaw('\n' + this.renderProviderReport(httpStatus, respondedAt, totalMs, downstreamMs, processingMs));
            } else {
                const slowest = [...this.calls].sort((a, b) => b.durationMs - a.durationMs).slice(0, 5);
                this.writeRaw([
                    '-'.repeat(100),
                    `outcome    : ${outcome}   http ${httpStatus ?? '?'}   responded ${formatTs(respondedAt)}`,
                    `total      : ${totalMs} ms  =  waiting on downstream ${downstreamMs} ms  +  own processing ${processingMs} ms   (${this.calls.length} downstream calls, sum ${downstreamSumMs} ms)`,
                    ...(slowest.length ? ['slowest calls:', ...slowest.map((c) => `   ${String(c.durationMs).padStart(7)} ms  ${c.name.padEnd(20)} ${c.status}${c.httpStatus ? ' ' + c.httpStatus : ''}  ${c.url}`)] : []),
                    '='.repeat(100),
                ].join('\n') + '\n');
            }
        }
    }
}

const timingContext = new AsyncLocalStorage<RequestTimer>();

/** Runs `fn` with `timer` available to everything downstream via `getRequestTimer()`. */
export function runWithRequestTimer<T>(timer: RequestTimer, fn: () => T): T {
    return timingContext.run(timer, fn);
}

/** The timer for the request currently being processed, if any. */
export function getRequestTimer(): RequestTimer | undefined {
    return timingContext.getStore();
}

/** No-op when there is no active timer (code paths not mounted behind the middleware). */
export function markTiming(name: string, meta?: Record<string, unknown>) {
    getRequestTimer()?.mark(name, meta);
}

/** Short label for a downstream call: SOAPAction tail, `?action=` query, or the last two path segments. */
export function downstreamCallName(url: string | undefined, headers?: any) {
    const soapAction: string | undefined = headers?.SOAPAction || headers?.soapaction;
    if (typeof soapAction === 'string' && soapAction) return soapAction.split('/').filter(Boolean).slice(-1)[0];
    try {
        const parsed = new URL(url || '');
        const action = parsed.searchParams.get('action');
        if (action) return action;
        const parts = parsed.pathname.split('/').filter(Boolean);
        return '/' + parts.slice(-2).join('/');
    } catch {
        const parts = (url || '').split('/').filter(Boolean);
        return '/' + parts.slice(-2).join('/');
    }
}

/** Manual variant for code that does not go through the shared axios instance. */
export function recordDownstreamCall(url: string, startedAt: number, status: 'success' | 'error', httpStatus: number | null, headers?: any) {
    getRequestTimer()?.recordDownstreamCall({
        name: downstreamCallName(url, headers),
        url,
        startedAt,
        endedAt: Date.now(),
        status,
        httpStatus,
    });
}

/**
 * Hooks an axios instance so every call made while a RequestTimer is active is recorded as a
 * DOWNSTREAM_CALL. Registered last so the request hook runs first (axios runs request
 * interceptors in reverse order) and captures the original URL before any interceptor rewrites it.
 */
export function attachAxiosTiming(axiosInstance: any) {
    axiosInstance.interceptors.request.use((config: any) => {
        config.__timing = {
            startedAt: Date.now(),
            url: config.url,
            name: downstreamCallName(config.url, config.headers),
            timer: getRequestTimer(),
            recorded: false,
        };
        return config;
    });

    const record = (config: any, status: 'success' | 'error', httpStatus: number | null) => {
        const t = config?.__timing;
        if (!t || t.recorded) return;
        t.recorded = true;
        const timer: RequestTimer | undefined = t.timer || getRequestTimer();
        timer?.recordDownstreamCall({
            name: t.name,
            url: t.url,
            startedAt: t.startedAt,
            endedAt: Date.now(),
            status,
            httpStatus,
        });
    };

    axiosInstance.interceptors.response.use(
        (response: any) => {
            record(response?.config, 'success', response?.status ?? null);
            return response;
        },
        (error: any) => {
            record(error?.config, 'error', error?.response?.status ?? null);
            return Promise.reject(error);
        }
    );
}
