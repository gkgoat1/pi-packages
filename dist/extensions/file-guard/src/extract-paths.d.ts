/**
 * Pure tool-call path extraction for File Guard — no Node or Pi imports, so
 * both the pi-coding-agent extension and the pi-durable entrypoint share it.
 */
export declare function extractToolPaths(toolName: string, params: unknown, cwd: string): {
    paths: string[];
    reason: string;
} | undefined;
