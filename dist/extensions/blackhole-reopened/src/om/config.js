/**
 * OM worker configuration — workerd-safe subset of pi-blackhole's
 * unified-config. The durable worker has no config FILE; config is declarative
 * (extension options / env JSON), validated fail-closed.
 *
 * Model refs are provider/id pairs resolved through the harness's Models
 * registry — the port deliberately has NO custom-provider registry (per the
 * approved plan: models come from api.models only).
 */
export const OM_DEFAULTS = {
    observeAfterTokens: 15_000,
    reflectAfterTokens: 25_000,
    observationsPoolMaxTokens: 20_000,
    reflectionsPoolMaxTokens: 8_000,
    observationsPoolTargetTokens: 10_000,
    reflectorInputMaxTokens: 80_000,
    dropperInputMaxTokens: 80_000,
    observerChunkMaxTokens: 40_000,
    ledgerMaxBytes: 1_500_000,
    cooldownMs: 60 * 60 * 1000,
    cooldownTransientMs: 5 * 60 * 1000,
    thinkingLevel: "low",
};
const PROVIDER_ID = /^[a-z0-9-]{1,64}$/i;
function isRecord(v) {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}
/** Validate a model ref; undefined when malformed (fail-closed). */
export function parseOmModelRef(value) {
    if (!isRecord(value))
        return undefined;
    if (typeof value.provider !== "string" || !PROVIDER_ID.test(value.provider))
        return undefined;
    if (typeof value.id !== "string" || value.id.length === 0)
        return undefined;
    return { provider: value.provider, id: value.id };
}
/** Validate a fallback chain (primary first); empty array when absent. */
export function parseOmModelChain(value) {
    if (!Array.isArray(value))
        return [];
    const out = [];
    for (const item of value) {
        const ref = parseOmModelRef(item);
        if (ref)
            out.push(ref);
    }
    return out;
}
