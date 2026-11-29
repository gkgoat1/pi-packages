/**
 * Debug logging — injected sink.
 *
 * Ported from pi-blackhole@0.5.19 (src/om/debug-log.ts), workerd-safe: the
 * upstream writes JSONL to ~/.pi/agent via node:fs + AsyncLocalStorage; the
 * port emits structured events to an injected sink. The durable worker routes
 * them to pi.live/debug; the local Pi extension routes them to a file. With no
 * sink configured, debug events are dropped (debug logging is observational,
 * never load-bearing).
 */
let sink;
export function configureDebugLog(impl) {
    sink = impl;
}
export function debugLog(event, data) {
    try {
        sink?.(event, data);
    }
    catch {
        // A debug sink must never throw into the pipeline.
    }
}
