/**
 * Token estimation for serialized entries.
 *
 * Ported from pi-blackhole@0.5.19 (src/om/tokens.ts) — workerd-safe.
 * `estimateStringTokens` is CJK-script aware (#106). The message/usage-level
 * estimators come from pi-coding-agent upstream; the port injects them so the
 * workerd build does not import `@earendil-works/pi-coding-agent` from the
 * shared core.
 */
import { cjkScriptStats } from "../core/segment.js";
export function estimateStringTokens(text) {
    const { count, units } = cjkScriptStats(text);
    return Math.ceil(count + (text.length - units) / 4);
}
let estimators;
export function configureTokenEstimators(impl) {
    estimators = impl;
}
export function hasUsageData(msg) {
    return getUsageTokens(msg) !== undefined;
}
/**
 * Extract real usage token count from an assistant message. Never throws;
 * returns undefined when usage is missing, zero, not finite, or no estimator
 * is configured.
 */
export function getUsageTokens(msg) {
    if (typeof msg !== "object" || msg === null)
        return undefined;
    const record = msg;
    if (record.role !== "assistant")
        return undefined;
    if (record.stopReason === "error" || record.stopReason === "aborted")
        return undefined;
    if (record.usage === undefined)
        return undefined;
    if (!estimators)
        return undefined;
    try {
        const tokens = estimators.calculateContextTokens(record.usage);
        if (typeof tokens !== "number" || !Number.isFinite(tokens) || tokens <= 0)
            return undefined;
        return tokens;
    }
    catch {
        return undefined;
    }
}
export function estimateEntryTokens(entry) {
    if (entry.type === "message" && entry.message) {
        if (!estimators)
            return 0;
        return estimators.estimateMessageTokens(entry.message);
    }
    if (entry.type === "custom_message" && entry.content) {
        const content = entry.content;
        if (typeof content === "string")
            return estimateStringTokens(content);
        if (Array.isArray(content)) {
            let total = 0;
            for (const block of content) {
                if (block.type === "text" && block.text)
                    total += estimateStringTokens(block.text);
            }
            return total;
        }
    }
    if (entry.type === "branch_summary" && typeof entry.summary === "string") {
        return estimateStringTokens(entry.summary);
    }
    return 0;
}
