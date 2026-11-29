import type { NormalizedBlock } from "../types.js";
interface CommitInfo {
    hash?: string;
    message: string;
    /** Global (#N) recall index of the invoking command — renders as the ref. */
    sourceIndex?: number;
}
/**
 * Extract git commits from bash tool calls, bash execution messages,
 * and user messages that wrap bash execution output (post-convertToLlm).
 *
 * Handles three block kinds:
 * - tool_call (name: "bash") — agent tool call to the bash tool
 * - bash — pi's internal bashExecution message
 * - user — convertToLlm wraps bashExecution as "Ran `cmd`\n```\noutput\n```"
 */
export declare const extractCommits: (blocks: NormalizedBlock[]) => CommitInfo[];
export declare const formatCommits: (commits: CommitInfo[], limit?: number) => string[];
export {};
