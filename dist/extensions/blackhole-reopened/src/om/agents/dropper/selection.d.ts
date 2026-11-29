/**
 * Dropper selection math, factored out of agent.ts so the consolidation stage
 * can apply the deterministic ranker + global cap once over merged batch
 * proposals (src/om/consolidation.ts) without importing the agent loop.
 * Single source of truth: the agent imports these back for its own runs.
 */
import type { Observation, Reflection } from "../../ledger/index.js";
export declare const DROP_SKIP_FULLNESS = 0.1;
export declare const DROP_LOW_URGENCY_FULLNESS = 0.3;
export declare const DROP_MEDIUM_URGENCY_FULLNESS = 0.6;
export declare const DROP_MAX_FULLNESS = 1;
export declare const DROP_MIN_RATIO = 0.1;
export declare const DROP_MAX_RATIO = 0.5;
export type DropUrgency = "low" | "medium" | "high";
export declare function observationPoolFullness(observationTokens: number, budgetTokens: number): number;
export declare function dropUrgencyForFullness(fullness: number): DropUrgency;
export declare function maxDropCountForPool(observations: readonly Observation[], observationTokens: number, budgetTokens: number, skipFullness?: number): number;
export declare function selectDropCandidates(ids: readonly string[], observations: readonly Observation[], maxDrops: number, reflections?: readonly Reflection[]): string[];
