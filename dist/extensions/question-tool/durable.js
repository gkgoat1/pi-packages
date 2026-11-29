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
import { defineExtension, defineTool, defineSignal } from "@earendil-works/pi-durable";
import { Type } from "typebox";
import { validateBatch, buildBatch, answersToResult, } from "./src/core.js";
/** The signal a parked ask sleeps on: the worker delivers the batch's answers
 *  under the batch id when the operator answers. */
const AnswerReceived = defineSignal({
    name: "question-tool.answer",
    version: 1,
    schema: {
        type: "object",
        properties: {
            answers: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        questionId: { type: "string" },
                        text: { type: "string" },
                        submittedBy: { type: "string" },
                        submittedAt: { type: "number" },
                    },
                },
            },
        },
    },
});
/**
 * Build the question-tool durable extension. `ask_human` parks until the
 * operator answers (signal) or the deadline passes (tool error).
 */
export function createQuestionToolExtension(options) {
    if (!options.enabled)
        return defineExtension({ name: "question-tool" });
    const transport = options.transport;
    const maxQuestions = options.maxQuestionsPerBatch ?? 20;
    const askDeadlineMs = options.askDeadlineMs ?? 60 * 60 * 1000;
    const askHuman = defineTool({
        name: "ask_human",
        description: "Ask the operator one or more questions and block for the answers. " +
            "The question appears in the operator's inbox; the call returns the answers keyed by question title.",
        parameters: Type.Object({
            questions: Type.Array(Type.Object({
                title: Type.String(),
                body: Type.String(),
                recommendedAnswer: Type.Optional(Type.String()),
            })),
            context: Type.Optional(Type.String()),
        }),
        // The checkpoint (batchId + deadline + questions) drives the park/wake.
        // SAFETY: AskCheckpoint is plain JSON data; the JsonValue cast is sound.
        execute: async (args, api, context) => {
            const wake = api.wake;
            const checkpoint = api.checkpoint;
            // Woken by the answer signal: read the delivered answers and return them.
            if (wake && checkpoint) {
                const state = await api.readSignal(AnswerReceived, checkpoint.batchId, context);
                if (state?.kind === "value") {
                    const answers = state.value.answers;
                    return {
                        output: [{ type: "text", text: JSON.stringify(answersToResult(checkpoint.questions, answers)) }],
                        structuredOutput: answersToResult(checkpoint.questions, answers),
                    };
                }
                // Woken by the deadline without an answer: tool error.
                throw new Error("ask_human: the question timed out without an answer");
            }
            // Fresh call: validate, create the batch, park.
            const request = buildBatch(args.questions, args.context);
            const invalid = validateBatch(request, maxQuestions);
            if (invalid)
                throw new Error(`ask_human: ${invalid}`);
            const created = await transport.createBatch(request);
            const deadline = Date.now() + askDeadlineMs;
            const checkpointData = {
                batchId: created.id,
                deadline,
                questions: request.questions.map((q) => ({ id: q.id, title: q.title, body: q.body })),
            };
            // Park: sleep until the answer signal (the worker signals under the
            // batch id) or the deadline, whichever first. The parked task survives
            // DO eviction (checkpoint in storage) and resumes on the signal.
            return {
                kind: "sleep",
                // SAFETY: AskCheckpoint is plain JSON data (string/number/string-keyed
                // array), so it satisfies the JsonValue the checkpoint requires.
                checkpoint: checkpointData,
                until: deadline,
                signals: [AnswerReceived.key(created.id)],
            };
        },
    });
    return defineExtension({
        name: "question-tool",
        tools: [askHuman],
    });
}
