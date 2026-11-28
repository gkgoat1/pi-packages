/**
 * Workers — pi-durable entrypoint.
 *
 * Persistent nested subagents with strict caller-model routing, implemented
 * natively on durable primitives (the pi-coding-agent extension achieves the
 * same by spawning `pi` child processes):
 *
 * - A worker is a durable conversation owned by a background anchor task of
 *   the spawning conversation, so the parent's abort and idle waits never
 *   reach it (pattern after upstream test/examples/22-subagent-background.ts).
 * - Messages are delivered by background reporter tasks; request IDs make
 *   spawn/message/report idempotent across restarts, and reporters resume
 *   from their checkpoints after a crash.
 * - Routing is policy, never model input: `models[callerModel].workers[tag]`
 *   selects the child model; `maxDepth`, `maxWorkers`, and `maxPerLineage`
 *   bound recursion.
 *
 * The TUI dashboard and RPC bridging stay host-side (index.ts); durable state
 * is watchable, so a host UI can render the same tree from the workers doc
 * and the task graph.
 */
import { type ConversationId, type EntryId, type TaskId } from "@earendil-works/pi-durable";
import { Type } from "typebox";
export interface WorkerRoute {
    /** Child model as `provider/modelId`. */
    model: string;
    /** Maximum uses of this caller-model/tag route in one root → worker path. Default 1. */
    maxPerLineage?: number;
}
export interface WorkersDurablePolicy {
    maxDepth: number;
    maxWorkers: number;
    /** Every key is an exact caller `provider/modelId` and owns its own tag namespace. */
    models: Record<string, {
        workers: Record<string, WorkerRoute>;
    }>;
}
export interface WorkersDurableOptions {
    /** Master switch; the extension's tools error until a policy enables it. Default disabled. */
    enabled?: boolean;
    policy?: WorkersDurablePolicy;
}
export type WorkerRecord = {
    conversationId: ConversationId;
    tag: string;
    model: string;
    callerModel: string;
    /** Task that created the worker; a replayed spawn reuses it. */
    createdBy: TaskId;
    /** Answers already reported to the parent. */
    reported: EntryId[];
    /** Preview of the worker's latest answer, written by the reporter. */
    lastAnswer?: string;
};
export type WorkersDocState = {
    /** This conversation's own place in the tree; written at spawn time. Absent at the root. */
    self?: {
        depth: number;
        lineageRoutes: string[];
    };
    /** Workers this conversation spawned, keyed by worker id (the child conversation id). */
    workers: Record<string, WorkerRecord>;
    reporters: Record<string, TaskId>;
};
export declare function createWorkersDurableExtension(options?: WorkersDurableOptions): import("@earendil-works/pi-durable").Extension<import("@earendil-works/pi-durable").ToolRegistration<Type.TObject<{
    tag: Type.TString;
    task: Type.TString;
}>, import("@earendil-works/chord/json").JsonValue, import("@earendil-works/chord/json").JsonValue> | import("@earendil-works/pi-durable").ToolRegistration<Type.TObject<{
    worker: Type.TOptional<Type.TString>;
}>, import("@earendil-works/chord/json").JsonValue, import("@earendil-works/chord/json").JsonValue> | import("@earendil-works/pi-durable").ToolRegistration<Type.TObject<{
    worker: Type.TString;
}>, import("@earendil-works/chord/json").JsonValue, import("@earendil-works/chord/json").JsonValue>>;
export default createWorkersDurableExtension;
