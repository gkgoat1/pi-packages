/**
 * Memory recall — resolves source evidence for observations and reflections.
 *
 * Upstream: https://github.com/elpapi42/pi-observational-memory (src/session-ledger/recall.ts)
 * Unmodified.
 */
import { type Entry, type Observation, type Reflection } from "./types.js";
export type { Entry, Observation, Reflection };
type ObservationLedgerLocation = {
    entryId: string;
    entryIndex: number;
    recordIndex: number;
};
type ReflectionLedgerLocation = {
    entryId: string;
    entryIndex: number;
    recordIndex: number;
};
export type RecalledObservation = {
    observation: Observation;
    observationEntryId: string;
    observationRecordIndex: number;
    status: "active" | "dropped";
    sourceEntryIds: string[];
    sourceEntries: Entry[];
    missingSourceEntryIds: string[];
    nonSourceEntryIds: string[];
};
export type RecalledReflection = {
    reflection: Reflection;
    reflectionEntryId: string;
    reflectionRecordIndex: number;
};
export type RecallResult = {
    status: "not_found";
    memoryId: string;
    kind: undefined;
    reflections: [];
    observations: [];
    sourceEntries: [];
    missingSourceEntryIds: [];
    nonSourceEntryIds: [];
    missingSupportingObservationIds: [];
    collision: false;
    partial: false;
} | {
    status: "found";
    memoryId: string;
    kind: "observation" | "reflection" | "mixed";
    reflections: RecalledReflection[];
    observations: RecalledObservation[];
    sourceEntries: Entry[];
    missingSourceEntryIds: string[];
    nonSourceEntryIds: string[];
    missingSupportingObservationIds: string[];
    collision: boolean;
    partial: boolean;
};
type IndexedObservation = ObservationLedgerLocation & {
    observation: Observation;
};
type IndexedReflection = ReflectionLedgerLocation & {
    reflection: Reflection;
};
export declare function indexLedger(entries: Entry[]): {
    observations: IndexedObservation[];
    reflections: IndexedReflection[];
    droppedIds: Set<string>;
};
export declare function recallMemorySources(entries: Entry[], memoryId: string): RecallResult;
