export type Limit = number | null;
export type ToolName = "bash" | "read" | "grep" | "find" | "ls";
export interface ToolLimits {
    maxBytes: Limit;
    maxLines: Limit;
}
export interface ToolOutputLimitConfig extends ToolLimits {
    enabled: boolean;
    hardMaxBytes: Limit;
    tools: Partial<Record<ToolName, Partial<ToolLimits>>>;
    tempOutput: {
        retain: boolean;
        directory: string | null;
    };
}
export declare const TOOL_NAMES: ToolName[];
export declare const DEFAULT_CONFIG: ToolOutputLimitConfig;
export declare class ConfigError extends Error {
}
export declare function loadConfig(options: {
    cwd: string;
    trusted: boolean;
    env?: NodeJS.ProcessEnv;
    home?: string;
}): ToolOutputLimitConfig;
export declare function limitsFor(config: ToolOutputLimitConfig, tool: ToolName): ToolLimits & {
    hardMaxBytes: Limit;
};
