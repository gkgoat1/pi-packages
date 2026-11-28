/**
 * Classifier Hooks — pi-durable entrypoint.
 *
 * Gates every tool call (model-issued and nested) through a decision
 * classifier: before a tool runs, a `ToolTask` hook sends a bounded
 * declaration of the call — the tool name, its description, and its
 * parameters schema — to a decision-classifier model and blocks on anything
 * but a clear allow. Argument values and secrets NEVER leave the harness:
 * the classifier sees only what the tool is and how it is shaped, never what
 * it was called with.
 *
 * Decisions are memoized on the asking task via `api.memo`, so a denial
 * survives eviction and crash-restart: a tool the classifier denied stays
 * denied for that task without re-asking. The classification is keyed by
 * tool name only (the declaration carries no arguments), so the memo is a
 * per-(task, tool) allow/deny.
 *
 * The decider is host-supplied (the worker wires the surplus decisions rail /
 * Jev / System One classifier); this extension is model-agnostic and is
 * tested with scripted classifiers. It is runtime-agnostic (no Node imports),
 * so it also works in Worker-hosted harnesses.
 *
 * Fail-closed by default: a throwing, timed-out, absent, or ambiguous
 * classifier blocks the call with a structured reason. A per-tool
 * `alwaysSafe` allowlist lets a host skip the rail for tools that provably
 * need no classification.
 */
import { type ConversationId, type HookApi } from "@earendil-works/pi-durable";
import type { Context } from "@earendil-works/chord/context";
/** What the classifier is shown. Deliberately never includes argument values. */
export interface ClassifierToolDeclaration {
    /** Tool name as issued. */
    tool: string;
    /** Tool description, when the registry entry has one. */
    description?: string;
    /** The tool's parameters schema, serialized; absent when the tool has none. */
    parameters?: string;
    /** True when another tool made this call through `executeTool()`. */
    nested: boolean;
}
/** A classifier verdict. `deny` blocks; anything not a clear `allow` blocks when fail-closed. */
export type ClassifierVerdict = {
    readonly decision: "allow";
    readonly reason?: string;
} | {
    readonly decision: "deny";
    readonly reason: string;
};
/** Host-supplied decision callable; wires the actual classifier model. */
export type ClassifierDecider = (declaration: ClassifierToolDeclaration, api: HookApi, context: Context) => ClassifierVerdict | Promise<ClassifierVerdict>;
export interface ClassifierDecisionEntry {
    tool: string;
    timestamp: number;
    /** How the call was settled. */
    outcome: "allowed" | "denied" | "blocked" | "skipped";
    /** The memo hit or the fresh verdict's reason. */
    reason?: string;
    nested: boolean;
}
export interface ClassifierHooksOptions {
    /** Master switch; the extension no-ops until true. Default false. */
    enabled?: boolean;
    /**
     * The decision classifier. Called once per (task, tool) the allowlist does
     * not cover; the result is memoized on the task. Without it every
     * non-allowlisted call blocks (fail-closed).
     */
    decide?: ClassifierDecider;
    /**
     * Optional registry-backed lookup that enriches the declaration with the
     * tool's description and serialized parameters schema. The hook cannot
     * reach the registry itself, so the host supplies this when it can; the
     * declaration is always bounded and never includes argument values.
     */
    describeTool?: (tool: string) => {
        description?: string;
        parameters?: string;
    } | undefined;
    /**
     * Tool names that never hit the rail. A trailing `*` matches a prefix
     * (`mcp__github__*`); otherwise exact. Default empty.
     */
    alwaysSafe?: readonly string[];
    /**
     * Fail closed: a throwing, timed-out, or ambiguous classifier blocks the
     * call. Default true. Set false only to fail open deliberately.
     */
    failClosed?: boolean;
    /** View sink; the host persists or renders decisions. Must never throw. */
    onDecision?: (entry: ClassifierDecisionEntry, conversationId: ConversationId, context: Context) => void;
}
export declare function createClassifierHooksExtension(options?: ClassifierHooksOptions): import("@earendil-works/pi-durable").Extension<import("@earendil-works/pi-durable").ToolRegistration>;
export default createClassifierHooksExtension;
