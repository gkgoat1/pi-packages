/**
 * Reflector agent — uses agentLoop to synthesize reflections from observations.
 *
 * Upstream: https://github.com/elpapi42/pi-observational-memory (src/agents/reflector/agent.ts)
 * Modified by pi-vcc-om: detects agent_end stopReason="error" in the stream
 * and throws unless the run already closed the review with a valid
 * complete=true batch that recorded reflections, so the stage cannot advance
 * the reflector cursor over observations that were never crystallized. The
 * same guard covers a run the agent turn cap cut off mid-review. A trailing
 * failure after a kept close is returned as `errorAfterClose` (mirroring the
 * observer) so the stage can cool a deterministically broken model instead of
 * only debug-logging it.
 */
import { agentLoop } from "@earendil-works/pi-agent-core";
import type { CacheRetention, Model, ModelThinkingLevel } from "@earendil-works/pi-ai";
import { type Observation, type Reflection } from "../../ledger/index.js";
import type { ReflectionCoverageTier } from "../dropper/coverage.js";
interface RunReflectorArgs {
    supersedesEnabled?: boolean;
    timestampsEnabled?: boolean;
    supersedableReflectionIds?: readonly string[];
    renderReflection?: (r: Reflection) => string;
    model: Model<any>;
    apiKey: string;
    headers?: Record<string, string>;
    env?: Record<string, string>;
    reflections: Reflection[];
    observations: Observation[];
    /** Compact summary of existing reflections for context (not to re-process). */
    existingReflectionsSummary?: string;
    /** Compact summary of existing observations for context (not to re-process). */
    existingObservationsSummary?: string;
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
export declare function normalizeSupportingObservationIds(supportingObservationIds: readonly string[] | undefined, allowedObservationIds: readonly string[]): string[] | undefined;
export interface ReflectorResult {
    reflections: Reflection[] | undefined;
    /**
     * Provider error from a turn after a valid complete=true close. The run kept
     * its result (the review was declared finished); the caller classifies and
     * records it the same way the observer stage handles its own kept close.
     */
    errorAfterClose?: string;
}
export declare function runReflector(args: RunReflectorArgs): Promise<ReflectorResult>;
export declare function observationToReflectorLine(observation: Observation, coverage: ReflectionCoverageTier): string;
export declare function summarizeSupportIdCounts(reflections: readonly Reflection[]): {
    reflectionCount: number;
    totalSupportIds: number;
    minSupportIds: number;
    maxSupportIds: number;
    averageSupportIds: number;
    histogram: Record<string, number>;
};
export {};
