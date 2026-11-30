#!/usr/bin/env node
/**
 * Joins the per-request timing logs (timing-YYYY-MM-DD.log) written by API-Gateway and every
 * supplier microservice into one timeline per search, keyed by traceId, and prints percentiles
 * per service. Plain Node, no dependencies.
 *
 * Usage:
 *   node timing-report.js <file-or-dir> [<file-or-dir> ...] [--trace <traceId>] [--csv out.csv] [--no-timeline]
 *
 * Examples:
 *   node timing-report.js API-Gateway/logs Navitaire-REST-Service/logs Amadeus-SOAP-Services/logs
 *   node timing-report.js ./all-logs --trace 3f1c...            # one search in full detail
 *   node timing-report.js ./all-logs --csv jmeter-run.csv        # one row per (search, service) for Excel
 *
 * Directories are scanned for timing-*.log. Per-service log folders can be copied side by side from
 * each server; the `service` field inside each line says which service wrote it.
 */
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const inputs = [];
let traceFilter = null;
let csvOut = null;
let showTimeline = true;
for (let i = 0; i < args.length; i++) {
    if (args[i] === '--trace') traceFilter = args[++i];
    else if (args[i] === '--csv') csvOut = args[++i];
    else if (args[i] === '--no-timeline') showTimeline = false;
    else inputs.push(args[i]);
}
if (inputs.length === 0) {
    console.error('Usage: node timing-report.js <file-or-dir> [...] [--trace <traceId>] [--csv out.csv] [--no-timeline]');
    process.exit(1);
}

function collectFiles(p) {
    const stat = fs.statSync(p);
    if (stat.isDirectory()) {
        return fs.readdirSync(p).filter((f) => /^timing-.*\.log$/.test(f)).map((f) => path.join(p, f));
    }
    return [p];
}

const files = inputs.flatMap(collectFiles);
if (files.length === 0) {
    console.error('No timing-*.log files found in: ' + inputs.join(', '));
    process.exit(1);
}

const events = [];
for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    for (const line of text.split(/\r?\n/)) {
        const idx = line.indexOf('[timing] ');
        if (idx === -1) continue;
        try {
            const ev = JSON.parse(line.slice(idx + 9));
            ev.__file = path.basename(file);
            events.push(ev);
        } catch { /* skip partial/garbled line */ }
    }
}

// Group by traceId, then by service + timerId (one timer per request per service).
const byTrace = new Map();
for (const ev of events) {
    if (!ev.traceId) continue;
    if (traceFilter && ev.traceId !== traceFilter) continue;
    if (!byTrace.has(ev.traceId)) byTrace.set(ev.traceId, new Map());
    const timers = byTrace.get(ev.traceId);
    const key = `${ev.service}|${ev.timerId}`;
    if (!timers.has(key)) timers.set(key, { service: ev.service, timerId: ev.timerId, received: null, summary: null, marks: [], calls: [] });
    const t = timers.get(key);
    if (ev.event === 'RECEIVED') t.received = ev;
    else if (ev.event === 'SUMMARY') t.summary = ev;
    else if (ev.event === 'MARK') t.marks.push(ev);
    else if (ev.event === 'DOWNSTREAM_CALL') t.calls.push(ev);
}

const pad = (s, n) => String(s ?? '').padEnd(n);
const rpad = (s, n) => String(s ?? '').padStart(n);
const percentile = (arr, p) => {
    if (!arr.length) return null;
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};

// ---- Timeline per search ------------------------------------------------------------------
const csvRows = [['traceId', 'uniqueKey', 'service', 'vendorCode', 'receivedAt', 'respondedAt', 'httpStatus', 'totalMs', 'downstreamMs', 'processingMs', 'downstreamCalls']];
const traces = [...byTrace.entries()].sort((a, b) => {
    const ra = [...a[1].values()].map((t) => t.received?.receivedAtEpochMs ?? Infinity);
    const rb = [...b[1].values()].map((t) => t.received?.receivedAtEpochMs ?? Infinity);
    return Math.min(...ra) - Math.min(...rb);
});

if (showTimeline) {
    for (const [traceId, timers] of traces) {
        const list = [...timers.values()].sort((a, b) => (a.received?.receivedAtEpochMs ?? 0) - (b.received?.receivedAtEpochMs ?? 0));
        const gw = list.find((t) => t.service === 'API-Gateway');
        const head = gw?.received || list[0]?.received;
        console.log('='.repeat(110));
        console.log(`trace ${traceId}  uniqueKey=${head?.uniqueKey ?? ''}  sectors=${head?.sectors ?? ''}  travelType=${head?.travelType ?? ''}  vendors=${head?.vendorCode ?? ''}`);
        for (const t of list) {
            const s = t.summary;
            const r = t.received;
            console.log(`  [${pad(t.service, 26)}] received ${r?.receivedAt ?? '?'}  responded ${s?.respondedAt ?? '(no SUMMARY yet)'}  http=${s?.httpStatus ?? ''}`);
            if (s) console.log(`  ${' '.repeat(28)}total=${rpad(s.totalMs, 6)}ms  downstream(vendor)=${rpad(s.downstreamMs, 6)}ms  processing=${rpad(s.processingMs, 6)}ms  calls=${s.downstreamCallCount}`);
            for (const c of t.calls) {
                console.log(`  ${' '.repeat(28)}  -> ${pad(c.downstreamApi, 34)} ${c.startedAt} .. ${c.endedAt}  ${rpad(c.downstreamDurationMs, 6)}ms  ${c.status}${c.httpStatus ? ' ' + c.httpStatus : ''}`);
            }
            for (const m of t.marks) {
                const extra = Object.keys(m).filter((k) => !['event', 'service', 'timerId', 'endpoint', 'method', 'traceId', 'uniqueKey', 'vendorCode', 'phase', 'at', 'sinceReceivedMs', 'sincePrevMarkMs', '__file'].includes(k)).map((k) => `${k}=${typeof m[k] === 'object' ? JSON.stringify(m[k]) : m[k]}`).join(' ');
                console.log(`  ${' '.repeat(28)}  # ${pad(m.phase, 34)} ${m.at}  +${rpad(m.sincePrevMarkMs, 6)}ms (t+${m.sinceReceivedMs}ms) ${extra}`);
            }
            csvRows.push([traceId, r?.uniqueKey ?? '', t.service, r?.vendorCode ?? '', r?.receivedAt ?? '', s?.respondedAt ?? '', s?.httpStatus ?? '', s?.totalMs ?? '', s?.downstreamMs ?? '', s?.processingMs ?? '', s?.downstreamCallCount ?? '']);
        }
        // Hop latency: gateway PROVIDER_CALL_START -> microservice RECEIVED (network + queueing in the microservice).
        if (gw) {
            for (const m of gw.marks.filter((x) => x.phase === 'PROVIDER_CALL_START')) {
                const ms = list.find((t) => t.service !== 'API-Gateway' && t.received && (t.received.vendorCode || '').split(',').includes(m.vendor));
                if (ms) {
                    const hop = ms.received.receivedAtEpochMs - Date.parse(m.at.replace(' ', 'T'));
                    console.log(`  hop gateway -> ${pad(ms.service, 26)} for ${pad(m.vendor, 4)} waited ${rpad(hop, 5)}ms before the microservice picked it up`);
                }
            }
        }
    }
}

// ---- Percentiles per service ----------------------------------------------------------------
const perService = new Map();
for (const [, timers] of byTrace) {
    for (const t of timers.values()) {
        if (!t.summary) continue;
        if (!perService.has(t.service)) perService.set(t.service, { total: [], downstream: [], processing: [], errors: 0 });
        const agg = perService.get(t.service);
        agg.total.push(t.summary.totalMs);
        agg.downstream.push(t.summary.downstreamMs);
        agg.processing.push(t.summary.processingMs);
        if (t.summary.httpStatus >= 400) agg.errors++;
    }
}

console.log('='.repeat(110));
console.log(`${files.length} file(s), ${events.length} timing lines, ${byTrace.size} search(es)`);
console.log(pad('service', 28) + rpad('count', 6) + rpad('errors', 7) + ' |' + rpad('total p50', 11) + rpad('p95', 8) + rpad('max', 8) + ' |' + rpad('vendor p50', 12) + rpad('p95', 8) + ' |' + rpad('proc p50', 10) + rpad('p95', 8) + rpad('max', 8));
for (const [service, agg] of [...perService.entries()].sort((a, b) => (a[0] === 'API-Gateway' ? -1 : b[0] === 'API-Gateway' ? 1 : a[0].localeCompare(b[0])))) {
    console.log(pad(service, 28) + rpad(agg.total.length, 6) + rpad(agg.errors, 7) + ' |' + rpad(percentile(agg.total, 50), 11) + rpad(percentile(agg.total, 95), 8) + rpad(Math.max(...agg.total), 8) + ' |' + rpad(percentile(agg.downstream, 50), 12) + rpad(percentile(agg.downstream, 95), 8) + ' |' + rpad(percentile(agg.processing, 50), 10) + rpad(percentile(agg.processing, 95), 8) + rpad(Math.max(...agg.processing), 8));
}
console.log('(all values in ms; "vendor" = wall-clock spent waiting on downstream calls, "proc" = time inside that service)');

if (csvOut) {
    fs.writeFileSync(csvOut, csvRows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'));
    console.log(`CSV written: ${csvOut} (${csvRows.length - 1} rows)`);
}
