/**
 * Ledger folding — deduplicates observations/reflections and applies tombstones.
 *
 * Upstream: https://github.com/elpapi42/pi-observational-memory (src/session-ledger/fold.ts)
 * Modified: observation supersedes act as tombstones.
 */
import { type Entry, type Observation, type Reflection } from "./types.js";
export type FoldLedgerOptions = {
    /** Fold entries from branch root through this entry id, inclusive. Omit to fold through branch tip. */
    upToEntryId?: string;
};
export type FoldedLedger = {
    /** All first-valid observation records encountered through the fold boundary, including dropped observations. */
    observations: Observation[];
    /** Observation records not tombstoned by a folded drop entry. */
    activeObservations: Observation[];
    /** Tombstoned observation ids, including ids that may not have a corresponding folded observation. */
    droppedObservationIds: Set<string>;
    /** All first-valid reflection records encountered through the fold boundary. */
    reflections: Reflection[];
    /** All first-valid observation records by id, including dropped observations. */
    observationsById: Map<string, Observation>;
    /** All first-valid reflection records by id. */
    reflectionsById: Map<string, Reflection>;
};
/**
 * Fold valid V3 memory ledger entries from the branch root through the target entry.
 *
 * Unknown custom entries, old V2 entries, invalid V3-shaped data, and compaction details are ignored.
 * Observations and reflections use first-valid-record-wins semantics. Drops are tombstones and are
 * retained even when the dropped id is unknown at the time of folding.
 */
export declare function foldLedger(entries: Entry[], options?: FoldLedgerOptions): FoldedLedger;
