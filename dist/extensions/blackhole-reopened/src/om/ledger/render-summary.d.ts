/**
 * Summary rendering — formats observations/reflections for compaction output.
 *
 * Upstream: https://github.com/elpapi42/pi-observational-memory (src/session-ledger/render-summary.ts)
 * Modified: separator-aware whole-record caps and configurable reflection annotations.
 */
import type { Observation, Reflection, Relevance } from "./types.js";
export declare const OM_FOOTER_FULL = "----\nBracketed ids in reflections and observations connect to their source session entries. These are condensed memories from earlier in this session.\nWhen entries conflict, the most recent observation reflects the latest known state.\nUse `recall` with an id to retrieve original context, or `#N:path` drill-down to explore file content from referenced entries.\nWhen exact source context is needed for precision or traceability, use the `recall` tool with the relevant observation or reflection id. This is especially useful when a reflection materially affects a decision or is too compressed to continue confidently.\n----";
export declare const OM_FOOTER_BASIC = "----\nUse `recall` with an id to retrieve original context, or `#N:path` drill-down to explore file content from referenced entries.\nWhen entries conflict, the most recent entry reflects the latest known state.\n----";
export declare function observationToSummaryLine(observation: Observation): string;
/** Score an observation for cap/trim selection.
 *  Relevance tier dominates: medium (5+) always outranks low (max 2).
 *  Recency is based on position in the flat-mapped array (0 = oldest, N-1 = newest),
 *  avoiding wall-clock dependency that punishes sessions spanning days or weeks. */
export declare function scoreObservation(obs: Observation, index: number, total: number): number;
/** Select observations up to a token budget, keeping high-relevance items
 *  first and filling the remaining budget with the best-scoring medium and
 *  low observations (relevance-tiered + recency).
 *
 *  The budget is a hard cap: when high/critical items alone exceed it, the
 *  newest are kept and the oldest are sacrificed (sessions can accumulate
 *  hundreds of high-relevance observations, which previously pushed the
 *  rendered pool far past the budget).
 *
 *  Observations stay in the branch either way; this only caps what is rendered
 *  in the compaction summary output. */
export declare function selectPriorObservations(observations: Observation[], maxTokens: number): Observation[];
export interface ReflectionRenderOptions {
    timestamps: boolean;
    supersedes: boolean;
}
export declare function renderOptionsFromConfig(config: {
    reflectionTimestamps?: boolean;
    reflectionSupersedes?: boolean;
}): ReflectionRenderOptions;
/** Persisted annotations are optional and must never invalidate a legacy record. */
export declare function isReflectionTimestamp(value: unknown): value is string;
export declare function makeReflectionRenderer(opts: ReflectionRenderOptions): (r: Reflection) => string;
export declare function reflectionToSummaryLine(reflection: Reflection): string;
/** Bound compaction output only; worker reflection prompts stay unchanged. */
export declare function selectPriorReflections(reflections: Reflection[], maxTokens: number, render?: typeof reflectionToSummaryLine): Reflection[];
export type ReflectionPoolSelection = {
    selected: Reflection[];
    /** Priority reflections that never fit the whole pool, records whole. */
    overflow: Reflection[];
};
/**
 * Bounded reflection pool selection (#208).
 *
 * Priority reflections (critical/high marker, else live critical/high
 * support) claim at most half the pool first — the bounded allocation that
 * leaves room for ordinary memory — then ordinary reflections fill
 * newest-first, and any leftover budget spills back to remaining priority
 * reflections so the pool is never wasted. Whole records only; output is
 * restored to source order; priority reflections that still cannot fit are
 * reported as overflow instead of silently evicted by newer noise.
 *
 * An empty support lookup with marker-less records degrades to the legacy
 * newest-first fill; marker-bearing records still tier (selectPriorReflections
 * is the un-tiered worker-prompt path).
 */
export declare function selectReflectionPool(reflections: Reflection[], maxTokens: number, supportRelevance: ReadonlyMap<string, Relevance>, render?: typeof reflectionToSummaryLine): ReflectionPoolSelection;
/**
 * One-line compaction-output notice when priority reflections could not fit
 * the pool (#208 reporting). Footer-style: not counted against pool budgets.
 */
export declare function priorityOverflowNote(overflow: Reflection[]): string | undefined;
export declare function renderSummary(reflections: Reflection[], observations: Observation[], opts?: ReflectionRenderOptions): string;
