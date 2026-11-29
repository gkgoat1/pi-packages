import assert from "node:assert/strict";
import test from "node:test";
import { createQuestionToolExtension } from "../durable.ts";
import type { QuestionTransport, Answer } from "../src/core.ts";

function fakeTransport(answers: Answer[]): QuestionTransport {
	return {
		async createBatch() {
			return { id: "batch-1", expiresAt: Date.now() + 60_000 };
		},
		async pollAnswers() {
			return answers;
		},
	};
}

// A minimal ToolExecutionApi fake for driving execute() directly.
function fakeApi(over: { wake?: unknown; checkpoint?: unknown; signalValue?: unknown } = {}) {
	return {
		conversationId: "conv-1",
		taskId: "task-1",
		wake: over.wake,
		checkpoint: over.checkpoint,
		readSignal: async () => over.signalValue,
	} as never;
}

test("inert when not enabled (fail-closed)", () => {
	const ext = createQuestionToolExtension({ enabled: false, transport: fakeTransport([]) });
	assert.equal(ext.name, "question-tool");
	assert.equal(ext.tools, undefined);
});

test("registers the ask_human tool when enabled", () => {
	const ext = createQuestionToolExtension({ enabled: true, transport: fakeTransport([]) });
	assert.ok(ext.tools?.some((t) => t.name === "ask_human"));
});

test("a fresh ask parks via ToolPark with the batch id + signal + deadline", async () => {
	const ext = createQuestionToolExtension({ enabled: true, transport: fakeTransport([]) });
	const tool = ext.tools!.find((t) => t.name === "ask_human")!;
	const result = await tool.execute(
		{ questions: [{ title: "Color", body: "Pick one" }] },
		fakeApi(),
		undefined as never,
	);
	assert.equal((result as { kind: string }).kind, "sleep");
	const park = result as { kind: "sleep"; checkpoint: { batchId: string; deadline: number }; until: number; signals: unknown[] };
	assert.equal(park.checkpoint.batchId, "batch-1");
	assert.ok(park.until > Date.now(), "parks with a deadline");
	assert.equal(park.signals.length, 1, "sleeps on the answer signal");
});

test("a woken ask returns the answers keyed by question title", async () => {
	const ext = createQuestionToolExtension({ enabled: true, transport: fakeTransport([]) });
	const tool = ext.tools!.find((t) => t.name === "ask_human")!;
	const checkpoint = {
		batchId: "batch-1",
		deadline: Date.now() + 60_000,
		questions: [{ id: "q1-0", title: "Color", body: "Pick one" }],
	};
	const signalValue = {
		kind: "value",
		value: { answers: [{ questionId: "q1-0", text: "blue", submittedBy: "op", submittedAt: 1 }] },
	};
	const result = await tool.execute(
		{ questions: [{ title: "Color", body: "Pick one" }] },
		fakeApi({ wake: { kind: "signal" }, checkpoint, signalValue }),
		undefined as never,
	);
	// A woken ask returns a result (not a park).
	assert.notEqual((result as { kind?: string }).kind, "sleep");
	const out = (result as { structuredOutput: Record<string, string> }).structuredOutput;
	assert.equal(out.Color, "blue");
});

test("an ask woken past its deadline errors (no orphaned park)", async () => {
	const ext = createQuestionToolExtension({ enabled: true, transport: fakeTransport([]) });
	const tool = ext.tools!.find((t) => t.name === "ask_human")!;
	const checkpoint = { batchId: "batch-1", deadline: Date.now() - 1000, questions: [] };
	await assert.rejects(
		tool.execute(
			{ questions: [{ title: "Color", body: "Pick" }] },
			fakeApi({ wake: { kind: "signal" }, checkpoint, signalValue: { kind: "expired" } }),
			undefined as never,
		),
		/timed out/,
	);
});

test("present tool submits HTML and returns the render URL", async () => {
	const presented: { html?: string; title?: string } = {};
	const ext = createQuestionToolExtension({
		enabled: true,
		transport: fakeTransport([]),
		presentTransport: {
			async presentHtml(html, title) {
				presented.html = html;
				presented.title = title;
				return { url: "https://present.example/abc123" };
			},
		},
	});
	const tool = ext.tools!.find((t) => t.name === "present")!;
	const result = await tool.execute({ html: "<html><body>hi</body></html>", title: "Demo" }, fakeApi(), undefined as never);
	assert.equal(presented.html, "<html><body>hi</body></html>");
	assert.equal((result as { structuredOutput: { url: string } }).structuredOutput.url, "https://present.example/abc123");
});

test("present tool is not registered without a presentTransport", () => {
	const ext = createQuestionToolExtension({ enabled: true, transport: fakeTransport([]) });
	assert.equal(ext.tools!.some((t) => t.name === "present"), false);
});
