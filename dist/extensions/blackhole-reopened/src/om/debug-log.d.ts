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
export type DebugSink = (event: string, data?: Record<string, unknown>) => void;
export declare function configureDebugLog(impl: DebugSink | undefined): void;
export declare function debugLog(event: string, data?: Record<string, unknown>): void;
