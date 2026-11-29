/**
 * question-tool — local Pi extension entrypoint.
 *
 * `ask_human` as a native tool for local agents (gpi's agents run Pi in tmux
 * with this extension loaded). Asking a question BLOCKS the tool call until the
 * operator answers — fail-soft (review point 2): a poll timeout returns an
 * explicit error result, and the tool respects abort (Esc kills the call).
 *
 * Grant-merged: the tool authenticates as the agent's own session grant (no
 * separate agent:questions token). The transport fetches the worker's question
 * routes over HTTPS with the agent's credential.
 *
 * OPT-IN GATE (package invariant): the tool registers only when
 * PI_QUESTION_TOOL=true/1/yes is set — without it the extension is an inert
 * no-op, so installing it never injects a tool into every session.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { validateBatch, buildBatch, answersToResult, type QuestionTransport, type Answer } from "./src/core.js";
import { pollUntilAnswered } from "./src/poll.js";

const ENABLED = /^(true|1|yes)$/i.test(process.env.PI_QUESTION_TOOL ?? "");

/** HTTPS transport to the worker's question routes, authenticated with the
 *  agent's session credential (grant-merged — the agent:questions grant is gone). */
function httpTransport(workerUrl: string, token: string): QuestionTransport {
	const base = workerUrl.replace(/\/$/, "");
	const headers = { "content-type": "application/json", authorization: `Bearer ${token}` };
	return {
		async createBatch(request) {
			const res = await fetch(`${base}/api/questions`, {
				method: "POST",
				headers,
				body: JSON.stringify(request),
			});
			if (!res.ok) throw new Error(`create batch failed: ${res.status}`);
			return (await res.json()) as { id: string; expiresAt: number; runnerId?: string };
		},
		async pollAnswers(batchId) {
			const res = await fetch(`${base}/api/questions/${batchId}/answers`, { headers });
			if (!res.ok) throw new Error(`poll answers failed: ${res.status}`);
			const body = (await res.json()) as { answers: Answer[] };
			return body.answers;
		},
		async batchStatus(batchId) {
			const res = await fetch(`${base}/api/questions/${batchId}/status`, { headers });
			if (res.status === 404) return undefined;
			if (!res.ok) throw new Error(`batch status failed: ${res.status}`);
			const body = (await res.json()) as { status: string; expiresAt: number };
			return body;
		},
	};
}

export default function (pi: ExtensionAPI) {
	// Opt-in gate: inert without the env var (package invariant).
	if (!ENABLED) return;

	const workerUrl = process.env.GKQA_WORKER_URL;
	// The agent's session credential (grant-merged); the OIDC token is the CI case.
	const token = process.env.GKQA_SESSION_TOKEN ?? process.env.GITHUB_ACTIONS_OIDC_TOKEN ?? "";
	if (!workerUrl || !token) {
		// Fail-soft: the tool registers but errors clearly when unconfigured,
		// rather than hanging the session.
		pi.registerTool({
			name: "ask_human",
			label: "Ask the operator",
			description: "Ask the operator questions (unconfigured: set GKQA_WORKER_URL + the session token).",
			parameters: Type.Object({ questions: Type.Array(Type.Object({ title: Type.String(), body: Type.String() })) }),
			execute: async () => {
				throw new Error("ask_human is unconfigured: set GKQA_WORKER_URL and the agent's session token");
			},
		});
		return;
	}

	const transport = httpTransport(workerUrl, token);

	pi.registerTool({
		name: "ask_human",
		label: "Ask the operator",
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
		execute: async (_toolCallId, params, signal) => {
			const request = buildBatch(params.questions, params.context);
			const invalid = validateBatch(request);
			if (invalid) throw new Error(`ask_human: ${invalid}`);

			const created = await transport.createBatch(request);
			// Block for the answer — abort-aware, bounded (Esc kills; a timeout
			// returns an explicit error, never an unbounded hang).
			const outcome = await pollUntilAnswered(transport, created.id, {
				signal,
				timeoutMs: 30 * 60 * 1000, // 30 min local cap
			});
			if (outcome.kind === "answered") {
				const mapped = answersToResult(request.questions, outcome.answers);
				return { content: [{ type: "text" as const, text: JSON.stringify(mapped) }], details: mapped };
			}
			if (outcome.kind === "aborted") throw new Error("ask_human: aborted by the user");
			if (outcome.kind === "gone") throw new Error("ask_human: the question batch is no longer open");
			throw new Error("ask_human: the question timed out without an answer");
		},
	});
}
