/**
 * question-tool — pi-durable entrypoint.
 *
 * `ask_human` as a native tool for cloud agents (the durable worker). Asking a
 * question PARKS the tool call via `ToolPark` (`{ kind: "sleep", signals }`) so
 * an evicted Durable Object doesn't lose the ask — the answer's signal wakes
 * the parked call, which re-runs `execute()` with the checkpoint and returns
 * the answer. An unanswered-forever ask has a bounded deadline (checkpoint
 * carries the expiry) that degrades to a tool error, not an orphaned park.
 *
 * Grant-merged: the tool authenticates as the agent's own session/grant
 * (agent:cloud), NOT a separate agent:questions token — the worker's question
 * route accepts the agent's grant. The transport is injected (the host calls
 * the question DO or the HTTPS route).
 *
 * Runtime-agnostic (no node: imports); storage/transport/clock injected.
 */
import { type Extension, type ToolRegistration } from "@earendil-works/pi-durable";
import { type QuestionTransport } from "./src/core.js";
export type { QuestionTransport, Answer, Question } from "./src/core.js";
export type { BatchCreateRequest, BatchCreateResponse } from "./src/core.js";
export interface QuestionToolOptions {
    /** Fail-closed: the extension is inert unless enabled === true. */
    enabled?: boolean;
    /** The transport to the worker question system (DO call or HTTPS). */
    transport: QuestionTransport;
    /** Max questions per batch (default 20). */
    maxQuestionsPerBatch?: number;
    /** The ask deadline in ms (default 1 hour); an unanswered ask errors after this. */
    askDeadlineMs?: number;
    /**
     * Present transport: submit an HTML bundle for sandboxed presentation,
     * returning the render URL. Optional — without it the `present` tool is not
     * registered (questions still work). Presentations stay a tool (the gkqa
     * fold): the present-host sandbox is unchanged.
     */
    presentTransport?: PresentTransport;
}
/** The present transport seam: submit an HTML bundle, get the render URL. */
export interface PresentTransport {
    /** Submit a single-file HTML presentation; resolves with the render URL. */
    presentHtml(html: string, title?: string): Promise<{
        url: string;
    }>;
}
/**
 * Build the question-tool durable extension. `ask_human` parks until the
 * operator answers (signal) or the deadline passes (tool error).
 */
export declare function createQuestionToolExtension(options: QuestionToolOptions): Extension<ToolRegistration>;
/** The answer-received signal token, exported so the worker's answer path can
 *  signal a parked ask_human task (the cross-DO wake wire). Declared after the
 *  const it re-exports (a re-export before the declaration is a TDZ error). */
export declare const AnswerReceivedSignal: import("@earendil-works/pi-durable").SignalToken<unknown>;
