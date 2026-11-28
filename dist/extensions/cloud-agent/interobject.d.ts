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
import { type ConversationId, type Extension } from "@earendil-works/pi-durable";
import type { Context } from "@earendil-works/chord/context";
export interface InterobjectConfig {
    enabled: true;
    /** Maximum delegation depth: a root (operator) conversation is depth 0 and
     *  may delegate to depth 1, and so on; a request that would exceed this is
     *  refused. */
    maxDepth: number;
}
/** Validate the interobject config JSON, fail-closed (absent/malformed → no delegation). */
export declare function parseCloudInterobjectConfig(raw: string | undefined): InterobjectConfig | undefined;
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
export declare function readInterobjectDepth(storage: DepthStorage, conversationId: ConversationId): Promise<DepthStamp | undefined>;
/** Stamp a conversation's delegation depth (called by the target's submit handler). */
export declare function writeInterobjectDepth(storage: DepthStorage, conversationId: ConversationId, stamp: DepthStamp): Promise<void>;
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
export declare function createInterobjectExtension(options: InterobjectExtensionOptions): Extension | undefined;
export default createInterobjectExtension;
