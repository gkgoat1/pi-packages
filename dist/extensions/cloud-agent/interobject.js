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
import { defineExtension, defineTool } from "@earendil-works/pi-durable";
import { Type } from "typebox";
const AGENT_NAME = /^[a-z0-9-]{1,64}$/;
const DEPTH_PREFIX = "interobject-depth:";
/** Validate the interobject config JSON, fail-closed (absent/malformed → no delegation). */
export function parseCloudInterobjectConfig(raw) {
    if (!raw || raw.trim().length === 0)
        return undefined;
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch {
        return undefined;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
        return undefined;
    const record = parsed;
    if (record.enabled !== true)
        return undefined;
    if (typeof record.maxDepth !== "number" || !Number.isSafeInteger(record.maxDepth) || record.maxDepth < 1 || record.maxDepth > 16)
        return undefined;
    return { enabled: true, maxDepth: record.maxDepth };
}
/** Read a conversation's stamped delegation depth (undefined → root, depth 0). */
export async function readInterobjectDepth(storage, conversationId) {
    const value = await storage.get(`${DEPTH_PREFIX}${String(conversationId)}`);
    if (!value || typeof value.depth !== "number" || typeof value.fromAgent !== "string")
        return undefined;
    return value;
}
/** Stamp a conversation's delegation depth (called by the target's submit handler). */
export async function writeInterobjectDepth(storage, conversationId, stamp) {
    await storage.put(`${DEPTH_PREFIX}${String(conversationId)}`, stamp);
}
/**
 * The inter-object extension: the `agent_delegate` tool. Disabled (undefined)
 * when interobject is not configured. The tool is offered to the model and to
 * codemode scripts; the target's submit handler re-checks the depth.
 */
export function createInterobjectExtension(options) {
    if (!options.enabled)
        return undefined;
    const delegate = defineTool({
        name: "agent_delegate",
        description: "Delegate a task to another cloud agent by name and wait for its answer. The call carries this agent's identity and a bounded delegation depth.",
        parameters: Type.Object({
            agent: Type.String({ description: "The target cloud agent's name" }),
            prompt: Type.String({ description: "The task for the target agent" }),
            operationId: Type.Optional(Type.String({ description: "Idempotency key for the delegation; a fresh one is minted when omitted" })),
        }),
        execute: async (args, api, context) => {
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
            let result;
            try {
                result = await target.submitInterobject({
                    fromAgent: options.agentName,
                    depth: childDepth,
                    prompt: args.prompt,
                    operationId,
                });
            }
            catch (error) {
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
