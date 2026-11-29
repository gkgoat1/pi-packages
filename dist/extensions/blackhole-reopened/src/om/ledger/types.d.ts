/**
 * Observational memory ledger types — validated Entry, Observation, Reflection.
 *
 * Upstream: https://github.com/elpapi42/pi-observational-memory (src/session-ledger/types.ts)
 * Modified: optional evidence timestamps and supersede annotations.
 */
export declare const OM_OBSERVATIONS_RECORDED = "om.observations.recorded";
export declare const OM_OBSERVATIONS_COVERAGE = "om.observations.coverage";
export declare const OM_OBSERVATIONS_UNANCHORED = "om.observations.unanchored";
export declare const OM_REFLECTIONS_RECORDED = "om.reflections.recorded";
export declare const OM_OBSERVATIONS_DROPPED = "om.observations.dropped";
export declare const OM_FOLDED = "om.folded";
export declare const RELEVANCE_VALUES: readonly ["low", "medium", "high", "critical"];
export type Relevance = (typeof RELEVANCE_VALUES)[number];
export declare const MEMORY_ID_PATTERN: RegExp;
export type Entry = {
    type: string;
    id: string;
    timestamp?: string;
    message?: unknown;
    content?: unknown;
    customType?: string;
    summary?: unknown;
    fromId?: string;
    data?: unknown;
    details?: unknown;
    firstKeptEntryId?: string;
};
export type Observation = {
    id: string;
    content: string;
    timestamp: string;
    relevance: Relevance;
    sourceEntryIds: string[];
    tokenCount: number;
    /** Prior observation ids this one replaces. Optional: legacy records omit it. */
    supersedes?: string[];
};
export type Reflection = {
    timestamp?: string;
    supersedes?: string[];
    /** Optional durable-importance marker (#208): preserved in a full bounded
     *  pool ahead of ordinary reflections. Authoritative over support-derived
     *  tiering when present; never rendered in output text. */
    relevance?: Relevance;
    id: string;
    content: string;
    supportingObservationIds: string[];
    tokenCount: number;
};
export type ObservationsRecordedEntryData = {
    observations: Observation[];
    coversUpToId: string;
    /** Delivered start of this batch. Legacy records omit it and use citation checks. */
    coversFromId?: string;
};
/** A fully delivered observer chunk that produced no observations. */
export type ObservationsCoverageEntryData = {
    coversFromId: string;
    coversUpToId: string;
};
/**
 * Coverage-inert observations: facts a turn-cap cut recorded without any
 * head-anchored prefix, kept so the work is not lost. Carries no coverage
 * claim, so no cursor or marker scan may advance on it — it only feeds the
 * observation pool (fold, preamble, reflector, dropper).
 */
export type ObservationsUnanchoredEntryData = {
    observations: Observation[];
};
export type ReflectionsRecordedEntryData = {
    reflections: Reflection[];
    coversUpToId: string;
};
export type ObservationsDroppedEntryData = {
    observationIds: string[];
    coversUpToId: string;
};
export type MemoryDetails = {
    type: typeof OM_FOLDED;
    version: 1;
    fullFold: boolean;
    observations: Observation[];
    reflections: Reflection[];
};
export type V3MemoryCustomType = typeof OM_OBSERVATIONS_RECORDED | typeof OM_REFLECTIONS_RECORDED | typeof OM_OBSERVATIONS_DROPPED;
export declare function isRelevance(value: unknown): value is Relevance;
export declare function isNonEmptyString(value: unknown): value is string;
export declare function isNonEmptyStringArray(value: unknown): value is string[];
export declare function isMemoryId(value: unknown): value is string;
/**
 * Valid supersede targets of a record: well-formed ids other than its own.
 * Persisted annotations are optional, so a malformed value reads as "none"
 * and never invalidates the record.
 */
export declare function supersededIds(record: {
    id: string;
    supersedes?: unknown;
}): string[];
export declare function isObservation(value: unknown): value is Observation;
export declare function isReflection(value: unknown): value is Reflection;
export declare function isObservationsRecordedData(value: unknown): value is ObservationsRecordedEntryData;
export declare function isObservationsCoverageData(value: unknown): value is ObservationsCoverageEntryData;
export declare function isObservationsUnanchoredData(value: unknown): value is ObservationsUnanchoredEntryData;
export declare function isReflectionsRecordedData(value: unknown): value is ReflectionsRecordedEntryData;
export declare function isObservationsDroppedData(value: unknown): value is ObservationsDroppedEntryData;
export declare function isMemoryDetails(value: unknown): value is MemoryDetails;
export declare function isObservationsRecordedEntry(entry: Entry): entry is Entry & {
    type: "custom";
    customType: typeof OM_OBSERVATIONS_RECORDED;
    data: ObservationsRecordedEntryData;
};
export declare function isObservationsCoverageEntry(entry: Entry): entry is Entry & {
    type: "custom";
    customType: typeof OM_OBSERVATIONS_COVERAGE;
    data: ObservationsCoverageEntryData;
};
export declare function isObservationsUnanchoredEntry(entry: Entry): entry is Entry & {
    type: "custom";
    customType: typeof OM_OBSERVATIONS_UNANCHORED;
    data: ObservationsUnanchoredEntryData;
};
export declare function isReflectionsRecordedEntry(entry: Entry): entry is Entry & {
    type: "custom";
    customType: typeof OM_REFLECTIONS_RECORDED;
    data: ReflectionsRecordedEntryData;
};
export declare function isObservationsDroppedEntry(entry: Entry): entry is Entry & {
    type: "custom";
    customType: typeof OM_OBSERVATIONS_DROPPED;
    data: ObservationsDroppedEntryData;
};
export declare function buildObservationsRecordedData(observations: Observation[], coversUpToId: string, coversFromId?: string): ObservationsRecordedEntryData | undefined;
export declare function buildObservationsCoverageData(coversFromId: string, coversUpToId: string): ObservationsCoverageEntryData | undefined;
export declare function buildObservationsUnanchoredData(observations: Observation[]): ObservationsUnanchoredEntryData | undefined;
export declare function buildReflectionsRecordedData(reflections: Reflection[], coversUpToId: string): ReflectionsRecordedEntryData | undefined;
export declare function buildObservationsDroppedData(observationIds: string[], coversUpToId: string): ObservationsDroppedEntryData | undefined;
