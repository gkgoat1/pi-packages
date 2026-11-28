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

import { defineExtension, hook, section, ToolTask, type ConversationId, type HookApi, type JsonObject } from "@earendil-works/pi-durable";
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
export type ClassifierVerdict =
	| { readonly decision: "allow"; readonly reason?: string }
	| { readonly decision: "deny"; readonly reason: string };

/** Host-supplied decision callable; wires the actual classifier model. */
export type ClassifierDecider = (
	declaration: ClassifierToolDeclaration,
	api: HookApi,
	context: Context,
) => ClassifierVerdict | Promise<ClassifierVerdict>;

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
	describeTool?: (tool: string) => { description?: string; parameters?: string } | undefined;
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

const MEMO_PREFIX = "classifier-hooks:";

/** The memoized verdict, stored as a JsonObject so it satisfies the memo API. */
interface MemoizedVerdict {
	allow: boolean;
	reason?: string;
}

function memoizeVerdict(allow: boolean, reason: string | undefined): JsonObject {
	const value: JsonObject = { allow };
	if (reason !== undefined) value.reason = reason;
	return value;
}

function readMemoizedVerdict(value: JsonObject | undefined): MemoizedVerdict | undefined {
	if (!value || typeof value.allow !== "boolean") return undefined;
	return { allow: value.allow, ...(typeof value.reason === "string" ? { reason: value.reason } : {}) };
}

function isAlwaysSafe(tool: string, alwaysSafe: readonly string[]): boolean {
	for (const entry of alwaysSafe) {
		if (entry.endsWith("*")) {
			if (tool.startsWith(entry.slice(0, -1))) return true;
		} else if (tool === entry) {
			return true;
		}
	}
	return false;
}

export function createClassifierHooksExtension(options: ClassifierHooksOptions = {}) {
	const enabled = options.enabled === true;
	const failClosed = options.failClosed !== false;
	const alwaysSafe = options.alwaysSafe ?? [];

	const emit = (entry: ClassifierDecisionEntry, api: HookApi, context: Context): void => {
		try {
			options.onDecision?.(entry, api.conversationId, context);
		} catch {
			// A view sink must never break tool execution.
		}
	};

	const extension = defineExtension({
		name: "classifier-hooks",
		sections: [
			section("classifier-hooks", () => {
				if (!enabled) return undefined;
				const lines = [
					"Tool calls are reviewed by a decision classifier before they run. A call the classifier denies, or cannot clearly allow, is blocked.",
				];
				if (alwaysSafe.length > 0) {
					lines.push(`Tools exempt from review: ${alwaysSafe.join(", ")}.`);
				}
				lines.push("A blocked call stays blocked for this task; do not retry the same tool expecting a different outcome.");
				return lines.join("\n");
			}),
		],
		hooks: [
			hook(ToolTask, {
				beforeTool: async (call, api, context) => {
					if (!enabled) return undefined;
					if (isAlwaysSafe(call.name, alwaysSafe)) {
						emit({ tool: call.name, timestamp: Date.now(), outcome: "skipped", nested: call.parent !== undefined }, api, context);
						return undefined;
					}
					const memoKey = `${MEMO_PREFIX}${call.name}`;
					const memoized = readMemoizedVerdict(await api.memo<JsonObject>(memoKey, context));
					if (memoized) {
						emit(
							{ tool: call.name, timestamp: Date.now(), outcome: memoized.allow ? "allowed" : "denied", reason: memoized.reason, nested: call.parent !== undefined },
							api,
							context,
						);
						if (memoized.allow) return undefined;
						return { block: `Classifier Hooks: ${call.name} was denied for this task: ${memoized.reason ?? "no reason given"}` };
					}
					const decider = options.decide;
					if (!decider) {
						const reason = "no decision classifier configured";
						if (!failClosed) {
							emit({ tool: call.name, timestamp: Date.now(), outcome: "allowed", reason, nested: call.parent !== undefined }, api, context);
							return undefined;
						}
						await api.memo(memoKey, memoizeVerdict(false, reason), context);
						emit({ tool: call.name, timestamp: Date.now(), outcome: "blocked", reason, nested: call.parent !== undefined }, api, context);
						return { block: `Classifier Hooks: ${call.name} blocked — ${reason} (fail-closed).` };
					}
					// The declaration carries the tool's identity and shape only —
					// never the argument values, which may contain secrets.
					const info = options.describeTool?.(call.name);
					const declaration: ClassifierToolDeclaration = {
						tool: call.name,
						description: info?.description,
						parameters: info?.parameters,
						nested: call.parent !== undefined,
					};
					let verdict: ClassifierVerdict;
					try {
						verdict = await decider(declaration, api, context);
					} catch (error) {
						const reason = `classifier failed: ${error instanceof Error ? error.message : String(error)}`;
						if (!failClosed) {
							emit({ tool: call.name, timestamp: Date.now(), outcome: "allowed", reason, nested: call.parent !== undefined }, api, context);
							return undefined;
						}
						await api.memo(memoKey, memoizeVerdict(false, reason), context);
						emit({ tool: call.name, timestamp: Date.now(), outcome: "blocked", reason, nested: call.parent !== undefined }, api, context);
						return { block: `Classifier Hooks: ${call.name} blocked — ${reason} (fail-closed).` };
					}
					if (verdict.decision === "allow") {
						await api.memo(memoKey, memoizeVerdict(true, verdict.reason), context);
						emit({ tool: call.name, timestamp: Date.now(), outcome: "allowed", reason: verdict.reason, nested: call.parent !== undefined }, api, context);
						return undefined;
					}
					if (verdict.decision === "deny") {
						await api.memo(memoKey, memoizeVerdict(false, verdict.reason), context);
						emit({ tool: call.name, timestamp: Date.now(), outcome: "denied", reason: verdict.reason, nested: call.parent !== undefined }, api, context);
						return { block: `Classifier Hooks: ${call.name} denied by the decision classifier: ${verdict.reason}` };
					}
					// Ambiguous verdict shape — fail closed unless told otherwise.
					const reason = "classifier returned an ambiguous verdict";
					if (!failClosed) {
						emit({ tool: call.name, timestamp: Date.now(), outcome: "allowed", reason, nested: call.parent !== undefined }, api, context);
						return undefined;
					}
					await api.memo(memoKey, memoizeVerdict(false, reason), context);
					emit({ tool: call.name, timestamp: Date.now(), outcome: "blocked", reason, nested: call.parent !== undefined }, api, context);
					return { block: `Classifier Hooks: ${call.name} blocked — ${reason} (fail-closed).` };
				},
			}),
		],
	});
	return extension;
}

export default createClassifierHooksExtension;
