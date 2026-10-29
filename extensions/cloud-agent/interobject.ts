/**
 * Inter-object communication (cloud-agent R-16): cloud agents address each
 * other by name. The `agent_delegate` tool (callable by the model and by
 * codemode scripts) submits a prompt to a sibling agent and awaits its answer;
 * each cross-object call carries the caller's agent name (for audit) and a
 * depth the target increments, so delegation chains are bounded (cycles cannot
 * run away). The depth a conversation delegates at is stamped into storage
 * keyed by conversation id, so a restarted or evicted conversation keeps its
 * delegation budget.
 *
 * The namespace and storage are typed structurally, so the module is
 * runtime-agnostic — a DurableObjectNamespace / DurableObjectStorage satisfy
 * them, as do test doubles.
 */

import { defineExtension, defineTool, type ConversationId, type Extension, type ToolExecutionApi } from "@earendil-works/pi-durable";
import { Type } from "@earendil-works/pi-ai";
import type { Context } from "@earendil-works/chord";

const AGENT_NAME = /^[a-z0-9-]{1,64}$/;
const DEPTH_PREFIX = "interobject-depth:";

export interface InterobjectConfig {
	enabled: true;
	/** Maximum delegation depth: a root (operator) conversation is depth 0 and
	 *  may delegate to depth 1, and so on; a request that would exceed this is
	 *  refused. */
	maxDepth: number;
}

/** Validate the interobject config JSON, fail-closed (absent/malformed → no delegation). */
export function parseCloudInterobjectConfig(raw: string | undefined): InterobjectConfig | undefined {
	if (!raw || raw.trim().length === 0) return undefined;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return undefined;
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
	const record = parsed as Record<string, unknown>;
	if (record.enabled !== true) return undefined;
	if (typeof record.maxDepth !== "number" || !Number.isSafeInteger(record.maxDepth) || record.maxDepth < 1 || record.maxDepth > 16)
		return undefined;
	return { enabled: true, maxDepth: record.maxDepth };
}

/** One cross-object submission; the caller identity is always carried. */
export interface InterobjectSubmitRequest {
	/** The delegating agent's name (audit). */
	fromAgent: string;
	/** The depth the target runs at (caller depth + 1). */
	depth: number;
	/** The delegated prompt. */
	prompt: string;
	/** Idempotency key; resubmitting returns the same session/answer. */
	operationId: string;
}

export interface InterobjectSubmitResult {
	session: string;
	status: string;
	answer?: string;
}

export interface DepthStamp {
	depth: number;
	fromAgent: string;
}

/** The minimal KV surface for the depth store. */
export interface DepthStorage {
	get<T>(key: string): Promise<T | undefined>;
	put(key: string, value: unknown): Promise<void>;
}

/** A handle on a sibling agent that accepts delegated submissions. */
export interface InterobjectTarget {
	submitInterobject(request: InterobjectSubmitRequest): Promise<InterobjectSubmitResult>;
}

/** A namespace of sibling agents addressable by name. */
export interface InterobjectNamespace {
	idFromName(name: string): unknown;
	get(id: unknown): InterobjectTarget;
}

/** Read a conversation's stamped delegation depth (undefined → root, depth 0). */
export async function readInterobjectDepth(storage: DepthStorage, conversationId: ConversationId): Promise<DepthStamp | undefined> {
	const value = await storage.get<DepthStamp>(`${DEPTH_PREFIX}${String(conversationId)}`);
	if (!value || typeof value.depth !== "number" || typeof value.fromAgent !== "string") return undefined;
	return value;
}

/** Stamp a conversation's delegation depth (called by the target's submit handler). */
export async function writeInterobjectDepth(storage: DepthStorage, conversationId: ConversationId, stamp: DepthStamp): Promise<void> {
	await storage.put(`${DEPTH_PREFIX}${String(conversationId)}`, stamp);
}

export interface InterobjectExtensionOptions {
	enabled: boolean;
	maxDepth: number;
	/** This agent's name — the caller identity carried to delegated calls. */
	agentName: string;
	/** Reach the sibling agents by name. */
	namespace: InterobjectNamespace;
	/** Resolve a conversation id to its stamped depth (storage-backed). */
	readDepth: (conversationId: ConversationId, context: Context) => Promise<DepthStamp | undefined>;
}

/**
 * The inter-object extension: the `agent_delegate` tool. Disabled (undefined)
 * when interobject is not configured. The tool is offered to the model and to
 * codemode scripts; the target's submit handler re-checks the depth.
 */
export function createInterobjectExtension(options: InterobjectExtensionOptions): Extension | undefined {
	if (!options.enabled) return undefined;
	const delegate = defineTool({
		name: "agent_delegate",
		description:
			"Delegate a task to another cloud agent by name and wait for its answer. The call carries this agent's identity and a bounded delegation depth.",
		parameters: Type.Object({
			agent: Type.String({ description: "The target cloud agent's name" }),
			prompt: Type.String({ description: "The task for the target agent" }),
			operationId: Type.Optional(Type.String({ description: "Idempotency key for the delegation; a fresh one is minted when omitted" })),
		}),
		execute: async (args, api: ToolExecutionApi, context: Context) => {
			if (!AGENT_NAME.test(args.agent)) {
				return { isError: true, output: [{ type: "text", text: `invalid agent name: ${args.agent}` }] };
			}
			const stamp = await options.readDepth(api.conversationId, context);
			const depth = stamp?.depth ?? 0;
			const childDepth = depth + 1;
			if (childDepth > options.maxDepth) {
				return {
					isError: true,
					output: [
						{
							type: "text",
							text: `agent_delegate refused: delegation depth ${childDepth} would exceed the bound ${options.maxDepth} (this conversation is at depth ${depth}).`,
						},
					],
				};
			}
			const operationId = args.operationId ?? crypto.randomUUID();
			const target = options.namespace.get(options.namespace.idFromName(args.agent));
			let result: InterobjectSubmitResult;
			try {
				result = await target.submitInterobject({
					fromAgent: options.agentName,
					depth: childDepth,
					prompt: args.prompt,
					operationId,
				});
			} catch (error) {
				return {
					isError: true,
					output: [{ type: "text", text: `agent_delegate to ${args.agent} failed: ${error instanceof Error ? error.message : String(error)}` }],
				};
			}
			return {
				output: [
					{
						type: "text",
						text: `agent ${args.agent} (session ${result.session}) answered with status ${result.status}:\n${result.answer ?? "(no answer)"}`,
					},
				],
			};
		},
	});
	return defineExtension({
		name: "interobject",
		tools: [delegate],
	});
}

export default createInterobjectExtension;
