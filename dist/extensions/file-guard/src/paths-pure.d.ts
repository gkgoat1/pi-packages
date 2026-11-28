/**
 * Pure glob matching for File Guard — no Node imports, safe to bundle for
 * any runtime (durable harnesses, workers, browsers).
 */
export declare function globMatch(pattern: string, target: string): boolean;
