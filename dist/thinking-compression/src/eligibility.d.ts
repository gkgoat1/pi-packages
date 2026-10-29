import type { ModelRef, ThinkingCompressionConfig } from "./config-core.ts";
export type Candidate = {
    index: number;
    thinking: string;
    signed?: boolean;
    encrypted?: boolean;
    replayRequired?: boolean;
};
export declare function isConfiguredSource(config: ThinkingCompressionConfig, model: {
    provider: string;
    id: string;
} | undefined): boolean;
/** Pi thinking blocks are mutable only if all protected provenance markers are absent. */
export declare function candidateFromMessage(message: any, sourceAllowed: boolean, minimumTokens: number): Candidate | undefined;
export declare function routeKey(route: ModelRef): string;
