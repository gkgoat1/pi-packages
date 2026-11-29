/**
 * Observer agent — uses agentLoop to distill conversation chunks into observations.
 *
 * Upstream: https://github.com/elpapi42/pi-observational-memory (src/agents/observer/agent.ts)
 * Modified by pi-vcc-om: detects agent_end stopReason="error" in the stream
 * and throws unless the run already closed the chunk with a valid
 * complete=true batch that recorded observations, so the consolidation
 * pipeline can fall back to another model instead of advancing coversUpToId
 * over a half-observed chunk. A run the agent turn cap cuts off mid-chunk
 * after recording observations instead returns them with a partialCoverageId
 * (end of the contiguous cited prefix) so the stage can commit that prefix
 * and resume the remainder — coverage never claims past a citation. When the
 * citations form no head-anchored prefix at all, the run returns the facts
 * as unanchoredObservations instead: kept as coverage-inert output without
 * moving the cursor, never discarded.
 */
import { agentLoop } from "@earendil-works/pi-agent-core";
import type { CacheRetention, Model, ModelThinkingLevel } from "@earendil-works/pi-ai";
import type { Observation } from "../../ledger/index.js";
interface RunObserverArgs {
    model: Model<any>;
    apiKey: string;
    headers?: Record<string, string>;
    env?: Record<string, string>;
    priorReflections: string[];
    priorObservations: string[];
    /** Ids of the observations rendered in `priorObservations`; the only valid `supersedes` targets. */
    priorObservationIds?: string[];
    chunk: string;
    allowedSourceEntryIds: string[];
    /** Entry id -> local display timestamp for the chunk's source entries; used to
     *  timestamp observations programmatically from their cited evidence. */
    sourceEntryTimestamps?: Record<string, string>;
    signal?: AbortSignal;
    agentLoop?: typeof agentLoop;
    /** Optional custom stream function bypassing agentLoop's default streamSimple.
     *  Used by the Symbol.for bridge to access native pi-ai provider registrations
     *  from jiti-loaded consolidation agents. */
    streamFn?: (model: any, context: any, options: any) => any;
    maxTurns?: number;
    /**
     * Generation cap wired by the consolidation stage from the effective window
     * (`workerOutputAllowance`): the dispatched `maxTokens` must equal the output
     * allowance the preflight reserved, or a fitting prompt still overflows at
     * generation time. Absent, the legacy unclamped bound applies.
     */
    maxOutputTokens?: number;
    thinkingLevel?: ModelThinkingLevel;
    providerIdleTimeoutMs?: number;
    /** Model registry for streamSimple resolution (custom providers, OAuth). */
    modelRegistry?: any;
    /**
     * Pi session id, forwarded through standard stream options
     * (`SimpleStreamOptions.sessionId`). agentLoop spreads the full config into
     * stream opts, so the bridge can derive provider-required headers (e.g.
     * OpenCode `x-opencode-session`) without per-provider branching upstream.
     */
    sessionId?: string;
    /**
     * Provider-neutral prompt-cache retention preference
     * (`SimpleStreamOptions.cacheRetention`). Unset defers to pi's effective
     * setting (provider default `short`); adapters ignore values they do not
     * support.
     */
    cacheRetention?: CacheRetention;
}
export { OBSERVATION_TIMESTAMP_PATTERN } from "./tool-schema.js";
export declare function normalizeSourceEntryIds(sourceEntryIds: readonly string[] | undefined, allowedSourceEntryIds: readonly string[]): string[] | undefined;
/** Result returned by runObserver when no observations are recorded. */
export type ObserverEmptyReason = {
    kind: "no_new_content";
} | {
    kind: "tool_not_called";
} | {
    kind: "all_rejected";
    count: number;
} | {
    kind: "all_duplicates";
    count: number;
} | {
    kind: "empty_array";
    count: number;
};
export interface ObserverResult {
    observations: Observation[] | undefined;
    emptyReason?: ObserverEmptyReason;
    /** True only when a valid complete=true tool batch closed an empty run. */
    coverageComplete?: boolean;
    /**
     * Provider error from a turn after a valid complete=true close. The run kept
     * its result (the chunk was declared covered); the caller should log this.
     */
    errorAfterClose?: string;
    /**
     * Set when the run was cut off by the turn cap after recording observations
     * without a complete=true close. The end of the contiguous cited prefix:
     * everything at or before it was actually observed, so the stage may commit
     * that prefix and resume the remainder. Absent on a normal completed or
     * empty run.
     */
    partialCoverageId?: string;
    /**
     * Set when the run was cut off by the turn cap after recording observations
     * whose citations form no head-anchored prefix at all. The observations are
     * kept as coverage-inert facts: the stage stores them without moving the
     * cursor, then retries on a smaller input. Never set alongside
     * partialCoverageId or observations.
     */
    unanchoredObservations?: Observation[];
}
export declare function runObserver(args: RunObserverArgs): Promise<ObserverResult>;
