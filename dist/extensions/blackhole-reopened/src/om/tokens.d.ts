export declare function estimateStringTokens(text: string): number;
/** Injected message/usage estimators (pi-coding-agent on Node; the worker
 *  passes equivalents). Installed at boot via configureTokenEstimators. */
export type CalculateContextTokens = (usage: unknown) => number;
export type EstimateMessageTokens = (message: unknown) => number;
interface TokenEstimators {
    calculateContextTokens: CalculateContextTokens;
    estimateMessageTokens: EstimateMessageTokens;
}
export declare function configureTokenEstimators(impl: TokenEstimators): void;
export declare function hasUsageData(msg: unknown): boolean;
/**
 * Extract real usage token count from an assistant message. Never throws;
 * returns undefined when usage is missing, zero, not finite, or no estimator
 * is configured.
 */
export declare function getUsageTokens(msg: unknown): number | undefined;
export declare function estimateEntryTokens(entry: {
    type: string;
    message?: unknown;
    content?: unknown;
    summary?: unknown;
}): number;
export {};
