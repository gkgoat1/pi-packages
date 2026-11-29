/**
 * Observational memory ledger types — validated Entry, Observation, Reflection.
 *
 * Upstream: https://github.com/elpapi42/pi-observational-memory (src/session-ledger/types.ts)
 * Modified: optional evidence timestamps and supersede annotations.
 */
export const OM_OBSERVATIONS_RECORDED = "om.observations.recorded";
export const OM_OBSERVATIONS_COVERAGE = "om.observations.coverage";
export const OM_OBSERVATIONS_UNANCHORED = "om.observations.unanchored";
export const OM_REFLECTIONS_RECORDED = "om.reflections.recorded";
export const OM_OBSERVATIONS_DROPPED = "om.observations.dropped";
export const OM_FOLDED = "om.folded";
export const RELEVANCE_VALUES = ["low", "medium", "high", "critical"];
export const MEMORY_ID_PATTERN = /^[a-f0-9]{12}$/i;
// Deliberately excludes OM_OBSERVATIONS_UNANCHORED: coverage scans
// (latestCoverageIndex, rawTokensSinceCoverage) are parameterized by this
// type, and unanchored facts must never be a coverage basis.
export function isRelevance(value) {
    return typeof value === "string" && RELEVANCE_VALUES.includes(value);
}
export function isNonEmptyString(value) {
    return typeof value === "string" && value.length > 0;
}
export function isNonEmptyStringArray(value) {
    return Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString);
}
export function isMemoryId(value) {
    return typeof value === "string" && MEMORY_ID_PATTERN.test(value);
}
function isTokenCount(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
function isPlainRecord(value) {
    return !!value && typeof value === "object";
}
/**
 * Valid supersede targets of a record: well-formed ids other than its own.
 * Persisted annotations are optional, so a malformed value reads as "none"
 * and never invalidates the record.
 */
export function supersededIds(record) {
    if (!Array.isArray(record.supersedes))
        return [];
    return record.supersedes.filter((id) => isMemoryId(id) && id !== record.id);
}
export function isObservation(value) {
    if (!isPlainRecord(value))
        return false;
    return (isMemoryId(value.id) &&
        isNonEmptyString(value.content) &&
        isNonEmptyString(value.timestamp) &&
        isRelevance(value.relevance) &&
        isNonEmptyStringArray(value.sourceEntryIds) &&
        isTokenCount(value.tokenCount));
}
export function isReflection(value) {
    if (!isPlainRecord(value))
        return false;
    return (isMemoryId(value.id) &&
        isNonEmptyString(value.content) &&
        !/\r|\n/.test(value.content) &&
        isNonEmptyStringArray(value.supportingObservationIds) &&
        isTokenCount(value.tokenCount) &&
        // Optional marker: absent on legacy records; a present value must be a
        // valid relevance, so a bogus string cannot masquerade as a priority
        // signal — the agent drops the invalid marker, validation drops the record.
        (value.relevance === undefined || isRelevance(value.relevance)));
}
export function isObservationsRecordedData(value) {
    if (!isPlainRecord(value))
        return false;
    return (Array.isArray(value.observations) &&
        value.observations.length > 0 &&
        value.observations.every(isObservation) &&
        isNonEmptyString(value.coversUpToId) &&
        (value.coversFromId === undefined || isNonEmptyString(value.coversFromId)));
}
export function isObservationsCoverageData(value) {
    return (isPlainRecord(value) &&
        isNonEmptyString(value.coversFromId) &&
        isNonEmptyString(value.coversUpToId));
}
export function isObservationsUnanchoredData(value) {
    if (!isPlainRecord(value))
        return false;
    return (Array.isArray(value.observations) &&
        value.observations.length > 0 &&
        value.observations.every(isObservation));
}
export function isReflectionsRecordedData(value) {
    if (!isPlainRecord(value))
        return false;
    return (Array.isArray(value.reflections) &&
        value.reflections.length > 0 &&
        value.reflections.every(isReflection) &&
        isNonEmptyString(value.coversUpToId));
}
export function isObservationsDroppedData(value) {
    if (!isPlainRecord(value))
        return false;
    return isNonEmptyStringArray(value.observationIds) && isNonEmptyString(value.coversUpToId);
}
export function isMemoryDetails(value) {
    if (!isPlainRecord(value))
        return false;
    return (value.type === OM_FOLDED &&
        value.version === 1 &&
        typeof value.fullFold === "boolean" &&
        Array.isArray(value.observations) &&
        value.observations.every(isObservation) &&
        Array.isArray(value.reflections) &&
        value.reflections.every(isReflection));
}
export function isObservationsRecordedEntry(entry) {
    return (entry.type === "custom" &&
        entry.customType === OM_OBSERVATIONS_RECORDED &&
        isObservationsRecordedData(entry.data));
}
export function isObservationsCoverageEntry(entry) {
    return (entry.type === "custom" &&
        entry.customType === OM_OBSERVATIONS_COVERAGE &&
        isObservationsCoverageData(entry.data));
}
export function isObservationsUnanchoredEntry(entry) {
    return (entry.type === "custom" &&
        entry.customType === OM_OBSERVATIONS_UNANCHORED &&
        isObservationsUnanchoredData(entry.data));
}
export function isReflectionsRecordedEntry(entry) {
    return (entry.type === "custom" &&
        entry.customType === OM_REFLECTIONS_RECORDED &&
        isReflectionsRecordedData(entry.data));
}
export function isObservationsDroppedEntry(entry) {
    return (entry.type === "custom" &&
        entry.customType === OM_OBSERVATIONS_DROPPED &&
        isObservationsDroppedData(entry.data));
}
export function buildObservationsRecordedData(observations, coversUpToId, coversFromId) {
    if (observations.length === 0 || !isNonEmptyString(coversUpToId))
        return undefined;
    return {
        observations,
        coversUpToId,
        ...(isNonEmptyString(coversFromId) ? { coversFromId } : {}),
    };
}
export function buildObservationsCoverageData(coversFromId, coversUpToId) {
    if (!isNonEmptyString(coversFromId) || !isNonEmptyString(coversUpToId))
        return undefined;
    return { coversFromId, coversUpToId };
}
export function buildObservationsUnanchoredData(observations) {
    if (observations.length === 0)
        return undefined;
    return { observations };
}
export function buildReflectionsRecordedData(reflections, coversUpToId) {
    if (reflections.length === 0 || !isNonEmptyString(coversUpToId))
        return undefined;
    return { reflections, coversUpToId };
}
export function buildObservationsDroppedData(observationIds, coversUpToId) {
    if (observationIds.length === 0 || !isNonEmptyString(coversUpToId))
        return undefined;
    return { observationIds, coversUpToId };
}
