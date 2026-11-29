/** Canonical list of path-like argument keys across all Pi tools. */
export declare const PATH_KEYS: readonly ["path", "file_path", "filePath", "file"];
export declare const extractPath: (args: Record<string, unknown>) => string | null;
export declare const summarizeToolArgs: (args: Record<string, unknown>) => string;
