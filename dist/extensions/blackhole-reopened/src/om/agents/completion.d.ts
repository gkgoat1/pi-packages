/**
 * The last `stopReason` the host reported on this run, if any. Agents read
 * this alongside `agentCompletionError` to rank overlapping failures: a
 * provider `error` keeps its own classification (deterministic cooldown
 * depends on its message) even when the turn cap had fired earlier — `error`
 * turns never spend budget, so the cap did not cause them.
 */
export declare function agentFailureStopReason(messages: readonly {
    stopReason?: string;
}[]): string | undefined;
export declare function agentCompletionError(messages: readonly {
    stopReason?: string;
    errorMessage?: string;
}[], signal?: AbortSignal, completedByTool?: boolean): string | undefined;
