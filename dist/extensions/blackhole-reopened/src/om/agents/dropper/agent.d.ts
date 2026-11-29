/**
 * Dropper agent — uses agentLoop to propose prunable observations.
 *
 * Upstream: https://github.com/elpapi42/pi-observational-memory (src/agents/dropper/agent.ts)
 * Modified by pi-vcc-om: an agent_end whose run did not complete — stopReason
 * `error`/`aborted`/`length`, a terminal `toolUse` without the turn cap, or an
 * aborted attempt signal — always throws, since the tool has no complete flag
 * to prove the evaluation finished: a prefix of the proposed candidates
 * reported as success would be written under an OM_OBSERVATIONS_DROPPED marker
 * that a cadence run never re-evaluates. The same guard covers a run the agent
 * turn cap cut off.
 */
import { agentLoop } from "@earendil-works/pi-agent-core";
import type { CacheRetention, Model, ModelThinkingLevel } from "@earendil-works/pi-ai";
import { type Observation, type Reflection } from "../../ledger/index.js";
interface RunDropperArgs {
    renderReflection?: (r: Reflection) => string;
    model: Model<any>;
    apiKey: string;
    headers?: Record<string, string>;
    env?: Record<string, string>;
    reflections: Reflection[];
    observations: Observation[];
    /** Compact summary of existing active observations for context. */
    existingObservationsSummary?: string;
    budgetTokens: number;
    /** Minimum pool fullness (fraction of budget) before dropping is allowed.
     *  Defaults to DROP_SKIP_FULLNESS (0.1) when unset. */
    skipFullness?: number;
    /**
     * Batch-mode pressure override for shrink-to-fit runs: the caller evaluates
     * a subset of the candidate pool per batch but the prompt must still quote
     * the pool-wide pressure numbers (same fullness/urgency/maximum the
     * whole-pool run would show). Unset for normal single runs.
     */
    pressure?: {
        tokens: number;
        maxDrops: number;
    };
    /**
     * Batch mode: return the raw proposed ids without applying the
     * deterministic ranker + cap. The caller merges proposals across batches
     * and selects once globally. Unset for normal single runs.
     */
    rawProposals?: boolean;
    /**
     * Generation cap wired by the consolidation stage from the effective window
     * (`workerOutputAllowance`): the dispatched `maxTokens` must equal the output
     * allowance the preflight reserved, or a fitting prompt still overflows at
     * generation time. Absent, the legacy unclamped bound applies.
     */
    maxOutputTokens?: number;
    signal?: AbortSignal;
    agentLoop?: typeof agentLoop;
    /** Optional custom stream function bypassing agentLoop's default streamSimple.
     *  Used by the Symbol.for bridge to access native pi-ai provider registrations
     *  from jiti-loaded consolidation agents. */
    streamFn?: (model: any, context: any, options: any) => any;
    maxTurns?: number;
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
export { DROP_LOW_URGENCY_FULLNESS, DROP_MAX_FULLNESS, DROP_MAX_RATIO, DROP_MEDIUM_URGENCY_FULLNESS, DROP_MIN_RATIO, DROP_SKIP_FULLNESS, type DropUrgency, dropUrgencyForFullness, maxDropCountForPool, observationPoolFullness, selectDropCandidates, } from "./selection.js";
export declare function normalizeDropObservationIds(ids: readonly string[] | undefined, observations: readonly Observation[]): string[] | undefined;
export declare function runDropper(args: RunDropperArgs): Promise<string[] | undefined>;
