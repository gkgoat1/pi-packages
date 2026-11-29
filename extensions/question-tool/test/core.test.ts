import assert from "node:assert/strict";
import test from "node:test";
import { buildBatch, validateBatch, answersToResult, type QuestionTransport, type Answer } from "../src/core.ts";
import { pollUntilAnswered } from "../src/poll.ts";

test("buildBatch validates + assigns ids", () => {
	const batch = buildBatch([{ title: "Pick", body: "Which color?" }]);
	assert.equal(batch.questions.length, 1);
	assert.match(batch.questions[0].id, /^q/);
	assert.equal(validateBatch(batch), undefined);
});

test("validateBatch rejects empty + oversized batches", () => {
	assert.equal(validateBatch({ questions: [] }), "Questions required");
	assert.ok(validateBatch({ questions: Array.from({ length: 25 }, (_, i) => ({ id: `q${i}`, title: "t", body: "b" })) }));
});

test("answersToResult maps answers to question titles", () => {
	const questions = [{ id: "q1", title: "Color", body: "Pick" }];
	const answers = [{ questionId: "q1", text: "blue", submittedBy: "op", submittedAt: 1 }];
	assert.deepEqual(answersToResult(questions, answers), { Color: "blue" });
});

function fakeTransport(answersAfterCalls: number, answers: Answer[]): QuestionTransport & { calls: number } {
	let calls = 0;
	return {
		get calls() {
			return calls;
		},
		async createBatch() {
			return { id: "b1", expiresAt: Date.now() + 60_000 };
		},
		async pollAnswers() {
			calls++;
			return calls >= answersAfterCalls ? answers : [];
		},
	};
}

test("pollUntilAnswered returns answers when they land", async () => {
	const t = fakeTransport(2, [{ questionId: "q1", text: "blue", submittedBy: "op", submittedAt: 1 }]);
	const outcome = await pollUntilAnswered(t, "b1", { intervalMs: 1, sleep: async () => {} });
	assert.equal(outcome.kind, "answered");
	if (outcome.kind === "answered") assert.equal(outcome.answers[0].text, "blue");
});

test("pollUntilAnswered times out (never hangs unbounded)", async () => {
	const t = fakeTransport(Infinity, []);
	let now = 0;
	const outcome = await pollUntilAnswered(t, "b1", {
		intervalMs: 1,
		timeoutMs: 100,
		sleep: async () => {},
		now: () => (now += 50),
	});
	assert.equal(outcome.kind, "timeout");
});

test("pollUntilAnswered respects abort (Esc kills the call)", async () => {
	const t = fakeTransport(Infinity, []);
	const controller = new AbortController();
	controller.abort();
	const outcome = await pollUntilAnswered(t, "b1", { signal: controller.signal });
	assert.equal(outcome.kind, "aborted");
});

test("pollUntilAnswered reports a closed batch as gone", async () => {
	const t: QuestionTransport = {
		async createBatch() {
			return { id: "b1", expiresAt: 1 };
		},
		async pollAnswers() {
			return [];
		},
		async batchStatus() {
			return { status: "answered", expiresAt: 1 };
		},
	};
	const outcome = await pollUntilAnswered(t, "b1", { intervalMs: 1, sleep: async () => {} });
	assert.equal(outcome.kind, "gone");
});
