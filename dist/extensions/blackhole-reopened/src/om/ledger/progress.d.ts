import { reflectionToSummaryLine } from "./render-summary.js";
import type { PendingOMState } from "../pending.js";
import { type Entry, type Observation, type Reflection, type V3MemoryCustomType } from "./types.js";
export declare function isSourceEntry(entry: Entry): boolean;
export declare function entryIndexById(entries: Entry[]): Map<string, number>;
export declare function entryIndexForId(entries: Entry[], entryId: string | undefined): number;
export declare function latestCoverageIndex(entries: Entry[], customType: V3MemoryCustomType): number;
export declare function latestCoverageMarkerId(entries: Entry[], customType: V3MemoryCustomType): string | undefined;
export declare function earlierCoverageMarkerId(entries: Entry[], firstId: string | undefined, secondId: string | undefined): string | undefined;
export declare function rawTokensAfterIndex(entries: Entry[], index: number): number;
export declare function rawTokensSinceCoverage(entries: Entry[], customType: V3MemoryCustomType): number;
export declare function rawTokensSinceObservationCoverage(entries: Entry[]): number;
export declare function rawTokensSinceReflectionCoverage(entries: Entry[]): number;
export declare function rawTokensSinceDropCoverage(entries: Entry[]): number;
/**
 * The live observation pool: every recorded observation that still counts
 * against the pool budget.
 *
 * Starts from `foldLedger(entries).activeObservations` (branch records minus
 * drop tombstones) and then folds in `pending.observationBatches`, which is
 * where manual mode keeps records instead of the branch. Two rules keep the
 * merged set honest:
 *
 * - dedup by id, branch first: an observation that exists in both universes
 *   counts once, and pending records the ledger already tombstoned are never
 *   restored;
 * - pending drop results (`pending.droppedBatches`, or `pending.dropped` for
 *   files written before batches existed) tombstone whatever they name,
 *   pending or branch.
 *
 * Pending records missing `id`/`content`/`tokenCount` are skipped rather than
 * coerced, so a hand-edited or half-written pending file cannot corrupt a
 * token sum.
 *
 * Scope is the caller's decision, not this helper's: a pressure-triggered run
 * hands the whole set to the dropper, while a cadence-triggered run narrows to
 * the post-last-drop delta at the call site (see `runDropperStage`).
 */
export declare function livePoolObservations(entries: Entry[], pending?: PendingOMState): Observation[];
/**
 * Canonical observation-pool measurement shared by the dropper trigger — both
 * the `dropperPoolFullnessThreshold` gate and the `dropperPressureThreshold`
 * pressure basis — and the user-facing pool displays (`/blackhole-memory`,
 * the footer P gauge). All of them sum the same `livePoolObservations` set, so
 * no surface can drift onto a different token basis or dedup rule.
 *
 * `pending` is explicit at every call site so a caller cannot obtain the
 * number without stating which universe it means: the trigger and the memory
 * command pass pending in manual mode, while the footer P gauge deliberately
 * measures the branch alone (#120).
 *
 * Sums the stored `tokenCount` (content-only, recorded at write time with the
 * CJK-aware `estimateStringTokens`, #106) so all callers move together if that
 * basis ever changes.
 */
export declare function observationPoolTokens(entries: Entry[], pending?: PendingOMState): {
    tokens: number;
    count: number;
};
export declare function findLastCompactionIndex(entries: Entry[]): number;
/**
 * Index of the last assistant message with valid usage at or before
 * `beforeIndex` (inclusive) within the range starting at `fromIndex`
 * (inclusive), or -1.
 *
 * The compaction entry itself is never a usage source (its summary call
 * carries pre-compaction usage, see realContextTokens).
 */
export declare function lastValidUsageIndex(entries: Entry[], beforeIndex: number, fromIndex?: number): number;
/**
 * Real context tokens for the branch: the last valid assistant usage
 * strictly after the latest compaction entry, plus the chars/4 estimate
 * for source entries after it.
 *
 * Returns undefined when there is no measurable baseline (no compaction
 * and no valid usage anywhere; or a compaction with no valid assistant
 * response after it). Never counts usage from before the latest
 * compaction: after compaction, that usage reflects the pre-compaction
 * context size.
 */
export declare function realContextTokens(entries: Entry[]): number | undefined;
export declare function rawTokensSinceLastCompaction(entries: Entry[]): number;
/**
 * Extract observations created since the given entry index.
 * Walks the branch and collects observations from OM_OBSERVATIONS_RECORDED
 * entries that were appended AFTER the given index. Coverage-inert
 * OM_OBSERVATIONS_UNANCHORED markers are collected too: kept tail facts must
 * reach the reflector/dropper inputs, while every coverage scan keeps
 * ignoring them (they carry no coversUpToId).
 */
export declare function observationsCreatedAfterIndex(entries: Entry[], sinceIndex: number): Observation[];
/**
 * Extract reflections created since the given entry index.
 */
export declare function reflectionsCreatedAfterIndex(entries: Entry[], sinceIndex: number): Reflection[];
/**
 * Build a compact one-line summary of existing observations for context.
 * Capped at maxTokens.
 */
export declare function buildExistingObservationsSummary(observations: Observation[], maxTokens: number): string;
/**
 * Build a compact one-line summary of existing reflections for context.
 * Preserves legacy prefix selection, including its first-record allowance.
 * Charges the supplied rendering, so annotations consume the same budget.
 */
export declare function selectExistingReflections(reflections: Reflection[], maxTokens: number, render?: typeof reflectionToSummaryLine): Reflection[];
export declare function buildExistingReflectionsSummary(reflections: Reflection[], maxTokens: number, render?: typeof reflectionToSummaryLine): string;
