/**
 * Normalized conversation block — the shared shape the extract/serialize
 * layers produce and consume.
 *
 * Ported from pi-blackhole@0.5.19 (src/types.ts) — workerd-safe (pure types).
 */
export interface FileOps {
    readFiles?: string[];
    modifiedFiles?: string[];
    createdFiles?: string[];
}
export type NormalizedBlock = {
    kind: "user";
    text: string;
    sourceIndex?: number;
} | {
    kind: "assistant";
    text: string;
    sourceIndex?: number;
} | {
    kind: "tool_call";
    name: string;
    args: Record<string, unknown>;
    sourceIndex?: number;
} | {
    kind: "tool_result";
    name: string;
    text: string;
    isError: boolean;
    /** Structured details for explicitly recognized user-question tool names. */
    details?: unknown;
    sourceIndex?: number;
} | {
    kind: "bash";
    command: string;
    output: string;
    exitCode: number | undefined;
    sourceIndex?: number;
} | {
    kind: "thinking";
    text: string;
    redacted: boolean;
    sourceIndex?: number;
};
