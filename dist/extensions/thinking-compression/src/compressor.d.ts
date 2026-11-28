import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { ThinkingCompressionConfig } from "./config-core.js";
export declare function visibleText(message: any): string | undefined;
export declare function compress(ctx: Pick<ExtensionContext, "modelRegistry">, config: ThinkingCompressionConfig, message: any, thinking: string, signal?: AbortSignal): Promise<{
    thinking: string;
    model: string;
    durationMs: number;
} | undefined>;
