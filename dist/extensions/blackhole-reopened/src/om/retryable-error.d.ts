/**
 * Shared retryable-error regex and detection function.
 *
 * Extracted from compaction-trigger.ts and cooldown.ts which had diverging
 * copies of the same logic. This is the single source of truth.
 *
 * Now also re-exports Pi's context-overflow detection from @earendil-works/pi-ai,
 * avoiding the need to duplicate 20+ provider-specific overflow patterns.
 */
export declare const AUTO_RETRY_ERROR_RE: RegExp;
/** Broad retryable classification used by the cooldown/debug paths. */
export declare const RETRYABLE_ERROR_RE: RegExp;
/** Check whether an error is an account-wide restriction. */
export declare function isAccountRestrictionError(error: unknown): boolean;
/** Check whether an error is a rate-limit/quota/billing failure. */
export declare function isRateLimitError(error: unknown): boolean;
/** Check whether an error is a network/overload/5xx failure. */
export declare function isTransientProviderError(error: unknown): boolean;
/** Check whether provider text is a request-content policy refusal. */
export declare function isContentRefusalError(error: unknown): boolean;
/** Check whether an error string or Error indicates a retryable error. */
export declare function isRetryableError(error: unknown): boolean;
/**
 * The policy-relevant cause of a worker/model failure. The consolidation stage
 * uses this instead of inferring the cooldown from the error text at each call
 * site; local, request-local and content-refusal failures never persist.
 */
export type CooldownCause = "local_execution" | "content_refusal" | "request_local" | "provider_rate_limit" | "provider_configuration" | "provider_transient" | "unknown";
/** Classify an error for cooldown policy. Order matters: see the predicates above. */
export declare function classifyCooldownCause(error: unknown): CooldownCause;
/**
 * Deterministic client errors: retrying the same model cannot succeed without
 * a config/header fix (missing provider-required headers, bad credentials,
 * unknown model, rejected payload). Unlike transient `isRetryableError`
 * failures (same model, later), these must engage the fallback chain and
 * cool the broken model down instead of burning every consolidation cycle.
 *
 * Anchored on explicit signals to avoid false positives from token counts
 * (e.g. "~401-token chunk") — framed codes match with an error framing
 * (`HTTP 400`, `status: 404`, `error: 422`), while bare codes (`403
 * RegionError`, `400 Bad Request`) only match alongside an error signal word
 * somewhere in the message. The preceding-character guard keeps `~401-token`
 * style counts out even when an error word is nearby.
 */
export declare const DETERMINISTIC_ERROR_RE: RegExp;
/** Workers whose own framing is prepended to provider error text. */
declare const WORKER_NAMES: readonly ["Observer", "Reflector", "Dropper"];
/** One of the consolidation workers whose messages reach the classifier. */
export type ConsolidationWorker = (typeof WORKER_NAMES)[number];
/**
 * Build `<worker> API error: <provider text>`. The framing is stripped again
 * in `isDeterministicError`, so building and stripping both read
 * `WORKER_NAMES` and cannot drift apart the way two literals would.
 */
export declare function workerStreamErrorMessage(worker: ConsolidationWorker, providerText: string): string;
/**
 * A consolidation worker (observer, reflector, dropper) run that ended before
 * it settled its work, discarding whatever it had already recorded. The message
 * stays that worker's own `… API error: …` text (or names the turn cap) so the
 * regex classification below is unchanged; the count of records written before
 * the failure travels out of band, where no classifier can misread it as a
 * status code. It lives here rather than in the agent modules so consolidation
 * can read it without a static import of the lazily loaded workers.
 */
export declare class WorkerStreamError extends Error {
    readonly discardedCount: number;
    /** True when the agent turn cap cut the run off instead of a stream failure. */
    readonly turnCapExhausted: boolean;
    /**
     * True when the run ended on an output-length cut (`length`) rather than a
     * provider failure. Like the turn cap this is input-size-dependent, not a
     * broken model: retrying the identical input burns every attempt, so the
     * stage's session-model break-glass treats it the same way. Set by the
     * agents from the terminal stopReason; never inferred from message text.
     */
    readonly lengthCut: boolean;
    constructor(message: string, discardedCount: number, 
    /** True when the agent turn cap cut the run off instead of a stream failure. */
    turnCapExhausted?: boolean, 
    /**
     * True when the run ended on an output-length cut (`length`) rather than a
     * provider failure. Like the turn cap this is input-size-dependent, not a
     * broken model: retrying the identical input burns every attempt, so the
     * stage's session-model break-glass treats it the same way. Set by the
     * agents from the terminal stopReason; never inferred from message text.
     */
    lengthCut?: boolean);
}
/**
 * Attach the count of records a run is discarding to the value it is
 * rethrowing, then return that value unchanged. Deliberately not wrapped in
 * `WorkerStreamError`: the consolidation stage's catch switches on the identity
 * of stale-context and timeout errors, and replacing one with a stream error
 * would send it down the cooldown path instead of aborting or breaking.
 */
export declare function withDiscardedCount<T>(thrown: T, count: number): T;
/** Records a worker stream error discarded, or undefined for any other error. */
export declare function getDiscardedCount(error: unknown): number | undefined;
/** Check whether an error is a deterministic client error (see above). */
export declare function isDeterministicError(error: unknown): boolean;
/**
 * Cooldown-worthy errors: transient (retry the same model later) or
 * deterministic (try a fallback now, cool the broken model). The consolidation
 * pipeline observes both axes (`cooldownWorthy` in stage error debug logs);
 * candidate cooldowns are recorded regardless, while deterministic failures
 * additionally cool the resolved session model via `recordDeterministicError`.
 */
export declare function isCooldownWorthyError(error: unknown): boolean;
/** Detect Pi's "extension ctx is stale" error from session replacement/reload.
 *  These are not model errors and must not be recorded as cooldowns. */
export declare function isStaleExtensionContextError(error: unknown): boolean;
/** Local execution failures do not establish provider/model unavailability. */
export declare function isLocalExecutionError(error: unknown): boolean;
/**
 * Request-size/options rejection does not establish model-wide unavailability.
 * SDKs expose status + code/param, while workers can flatten provider failures
 * to text. Text fallbacks require a status framing and a specific rejection,
 * never merely the word "context" or a blanket exclusion of every 400.
 */
export declare function isRequestLocalError(error: unknown): boolean;
export {};
