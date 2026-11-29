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

import { defineExtension, defineTool, defineSignal, type Extension, type ToolRegistration } from "@earendil-works/pi-durable";
import type { Context } from "@earendil-works/chord/context";
import type { JsonValue } from "@earendil-works/chord/json";
import { Type } from "typebox";
import {
	validateBatch,
	buildBatch,
	answersToResult,
	type QuestionTransport,
	type Answer,
} from "./src/core.js";

// Re-export the core types so consumers (the worker's cloud glue) import them
// from the durable subpath without reaching into src/.
export type { QuestionTransport, Answer, Question } from "./src/core.js";
export type { BatchCreateRequest, BatchCreateResponse } from "./src/core.js";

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
	presentHtml(html: string, title?: string): Promise<{ url: string }>;
}

interface AskCheckpoint {
	batchId: string;
	/** Absolute deadline (ms) after which the ask errors. */
	deadline: number;
	/** The questions asked (for mapping answers back to titles). */
	questions: Array<{ id: string; title: string; body: string }>;
}

/**
 * Build the question-tool durable extension. `ask_human` parks until the
 * operator answers (signal) or the deadline passes (tool error).
 */
export function createQuestionToolExtension(
	options: QuestionToolOptions,
): Extension<ToolRegistration> {
	if (!options.enabled) return defineExtension({ name: "question-tool" });

	const transport = options.transport;
	const maxQuestions = options.maxQuestionsPerBatch ?? 20;
	const askDeadlineMs = options.askDeadlineMs ?? 60 * 60 * 1000;

	const askHuman = defineTool({
		name: "ask_human",
		description:
			"Ask the operator one or more questions and block for the answers. " +
			"The question appears in the operator's inbox; the call returns the answers keyed by question title.",
		parameters: Type.Object({
			questions: Type.Array(
				Type.Object({
					title: Type.String(),
					body: Type.String(),
					recommendedAnswer: Type.Optional(Type.String()),
				}),
			),
			context: Type.Optional(Type.String()),
		}),
		// The checkpoint (batchId + deadline + questions) drives the park/wake.
		// SAFETY: AskCheckpoint is plain JSON data; the JsonValue cast is sound.
		execute: async (args, api, context: Context): Promise<import("@earendil-works/pi-durable").ToolExecutionResult | import("@earendil-works/pi-durable").ToolPark<JsonValue>> => {
			const wake = api.wake;
			const checkpoint = api.checkpoint as AskCheckpoint | undefined;

			// Woken by the answer signal: read the delivered answers and return them.
			if (wake && checkpoint) {
				const state = await api.readSignal(AnswerReceived, checkpoint.batchId, context);
				if (state?.kind === "value") {
					const answers = (state.value as { answers: Array<{ questionId: string; text: string }> }).answers as Answer[];
					return {
						output: [{ type: "text" as const, text: JSON.stringify(answersToResult(checkpoint.questions, answers)) }],
						structuredOutput: answersToResult(checkpoint.questions, answers),
					};
				}
				// Woken by the deadline without an answer: tool error.
				throw new Error("ask_human: the question timed out without an answer");
			}

			// Fresh call: validate, create the batch, park. The batch's context
			// carries the agent name + parked task id so the worker's answer path
			// signals THIS task when the operator answers (the cross-DO wake wire).
			const request = buildBatch(args.questions, args.context);
			const invalid = validateBatch(request, maxQuestions);
			if (invalid) throw new Error(`ask_human: ${invalid}`);

			// The transport's createBatch tags the batch with the ask's task id so
			// the answer route knows which parked task to signal.
			const created = await transport.createBatch(request, {
				taskId: String(api.taskId),
			});
			const deadline = Date.now() + askDeadlineMs;
			const checkpointData: AskCheckpoint = {
				batchId: created.id,
				deadline,
				questions: request.questions.map((q) => ({ id: q.id, title: q.title, body: q.body })),
			};

			// Park: sleep until the answer signal (the worker signals under the
			// batch id) or the deadline, whichever first. The parked task survives
			// DO eviction (checkpoint in storage) and resumes on the signal.
			return {
				kind: "sleep" as const,
				// SAFETY: AskCheckpoint is plain JSON data (string/number/string-keyed
				// array), so it satisfies the JsonValue the checkpoint requires.
				checkpoint: checkpointData as unknown as JsonValue,
				until: deadline,
				signals: [AnswerReceived.key(created.id)],
			};
		},
	});

	const present = options.presentTransport
		? defineTool({
				name: "present",
				description:
					"Present an HTML document to the operator in a sandboxed view. " +
					"Pass the full HTML; the call returns the render URL the operator can open.",
				parameters: Type.Object({
					html: Type.String({ description: "The full HTML document to present" }),
					title: Type.Optional(Type.String({ description: "A title for the presentation" })),
				}),
				execute: async (args, _api, _context) => {
					if (!args.html || args.html.length === 0) throw new Error("present: html is required");
					const result = await options.presentTransport!.presentHtml(args.html, args.title);
					return {
						output: [{ type: "text" as const, text: result.url }],
						structuredOutput: { url: result.url },
					};
				},
			})
		: undefined;

	return defineExtension({
		name: "question-tool",
		tools: [askHuman as unknown as ToolRegistration, ...(present ? [present as unknown as ToolRegistration] : [])],
	});
}

/** The answer-received signal token, exported so the worker's answer path can
 *  signal a parked ask_human task (the cross-DO wake wire). Declared after the
 *  const it re-exports (a re-export before the declaration is a TDZ error). */
export const AnswerReceivedSignal = AnswerReceived;
