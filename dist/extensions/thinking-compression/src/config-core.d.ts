/**
 * Pure configuration core for thinking compression — no Node or Pi imports,
 * shared by the pi-coding-agent extension (src/config.ts adds file loading)
 * and the pi-durable entrypoint (durable.ts).
 */
export interface ModelRef {
    provider: string;
    model: string;
}
export interface ThinkingCompressionConfig {
    enabled: boolean;
    sources: ModelRef[];
    compressor?: ModelRef & {
        maxOutputTokens: number;
        timeoutMs: number;
    };
    minimumThinkingTokens: number;
    minimumSavingsRatio: number;
}
export declare const DISABLED_CONFIG: ThinkingCompressionConfig;
/** Prompt for the compressor model; used by both entrypoints. Keep the JSON shape in sync with the parsers. */
export declare const COMPRESSOR_INSTRUCTIONS = "Return only JSON: {\"thinking\":\"concise continuation memo\"}. Preserve decisions, constraints, uncertainty, and facts. Do not answer the user, invoke tools, provide chain-of-thought, or include credentials.";
export declare function parseConfig(value: unknown): ThinkingCompressionConfig;
