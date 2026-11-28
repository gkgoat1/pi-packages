/**
 * File Guard — pi-durable entrypoint.
 *
 * Exposes the guard's core policy (path extraction + allowed-set matching) as
 * a durable extension: a `ToolTask` hook guards every tool call (model-issued
 * and nested), and a prompt section lists the allowed paths. Unlike the
 * pi-coding-agent extension, durable hooks cannot open interactive dialogs,
 * so guard decisions fail closed unless the host supplies an `approve` hook
 * (a UI, a policy service, a message queue). Approvals are remembered per
 * conversation for the process lifetime; a restart re-asks. This module is
 * runtime-agnostic (no Node imports), so it also works in Worker-hosted
 * harnesses.
 */
import { type ConversationId, type HookApi } from "@earendil-works/pi-durable";
import type { Context } from "@earendil-works/chord/context";
/** Result of a host approval: allow once, allow and remember for the conversation ("session"), or deny. */
export type GuardApproval = boolean | "session";
export interface GuardApprovalRequest {
    tool: string;
    /** Why the guard looked at this call (e.g. "bash tool", "read tool"). */
    reason: string;
    /** Paths outside the allowed set, as the tool call named them. */
    paths: string[];
    arguments: Record<string, unknown>;
    /** True when another tool made this call through `executeTool()`. */
    nested: boolean;
}
export type GuardApprover = (request: GuardApprovalRequest, api: HookApi, context: Context) => GuardApproval | Promise<GuardApproval>;
export interface FileGuardViewEntry {
    phase: "decision" | "result";
    tool: string;
    timestamp: number;
    paths: string[];
    /** Decision entries only. */
    decision?: "allowed" | "approved" | "blocked" | "denied";
    /** Result entries only. */
    isError?: boolean;
    nested: boolean;
}
export interface FileGuardDurableOptions {
    /** Master switch; the extension no-ops until true. Default false. */
    enabled?: boolean;
    /** Guard mode: calls touching paths outside the allowed set need approval or block. Default true. */
    guardEnabled?: boolean;
    /** View mode: report guard decisions and tool results to `onView`. Default false. */
    viewMode?: boolean;
    /**
     * Allowed globs and directories, `.piinclude`-style. Relative entries resolve
     * against the conversation's agent `cwd`. `~` is not expanded (a durable host
     * has no meaningful home directory). A pattern without glob magic also covers
     * everything below it as a directory.
     */
    allowedPaths?: readonly string[];
    /**
     * Host approval hook, called once per blocked call. Return `true` to allow
     * this call, `"session"` to allow and remember every listed path for this
     * conversation, `false`/`undefined` to block (remembered as denied for the
     * conversation). Without it the guard fails closed.
     */
    approve?: GuardApprover;
    /** View-mode sink; the host persists or renders entries. */
    onView?: (entry: FileGuardViewEntry, conversationId: ConversationId, context: Context) => void;
}
/** Resolve `input` against `cwd` with POSIX semantics, folding `.`/`..`; no symlink resolution. */
export declare function resolveGuardPath(input: string, cwd: string): string;
export declare function createFileGuardDurableExtension(options?: FileGuardDurableOptions): import("@earendil-works/pi-durable").Extension<import("@earendil-works/pi-durable").ToolRegistration>;
export default createFileGuardDurableExtension;
