import { type Entry, type MemoryDetails, type Observation, type Reflection } from "./types.js";
export type Projection = {
    observations: Observation[];
    reflections: Reflection[];
};
export type ProjectionDiff = {
    observationsOnlyInFull: Observation[];
    reflectionsOnlyInFull: Reflection[];
    droppedOnlyInFull: Observation[];
};
export type CompactionProjectionConfig = {
    reflectionTimestamps?: boolean;
    reflectionSupersedes?: boolean;
    observationsPoolMaxTokens: number;
    reflectionsPoolMaxTokens?: number;
    fullFoldAlways?: boolean;
};
export type CompactionProjection = Projection & {
    fullFold: boolean;
    details: MemoryDetails;
    /** Priority reflections that could not fit the bounded pool (#208). */
    priorityOverflow: Reflection[];
};
export declare function fullProjection(entries: Entry[], upToEntryId?: string, retireSupersededReflections?: boolean): Projection;
export declare function visibleProjection(entries: Entry[], upToEntryId?: string, retireSupersededReflections?: boolean): Projection;
export declare function latestFullFoldBoundaryId(entries: Entry[]): string | undefined;
export declare function buildCompactionProjection(entries: Entry[], firstKeptEntryId: string, config: CompactionProjectionConfig): CompactionProjection;
export declare function diffProjection(visible: Projection, full: Projection): ProjectionDiff;
