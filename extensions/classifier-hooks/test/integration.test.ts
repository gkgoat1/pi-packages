/**
 * Integration test of the classifier-hooks durable extension on a real
 * Harness (MemoryStorage, faux provider): a model tool call is gated by the
 * decision classifier, a denied tool never executes, and the block surfaces
 * in the transcript as the tool result.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { createRegistry, defineTool, Harness, MemoryStorage } from "@earendil-works/pi-durable";
import { Type } from "@earendil-works/pi-ai";
import { createClassifierHooksExtension, type ClassifierToolDeclaration } from "../durable.ts";

const context = BACKGROUND_CONTEXT;

function lastText(request: { messages: Array<{ role: string; content: unknown }> }): string {
	let last = request.messages[request.messages.length - 1];
	for (let i = request.messages.length - 1; i >= 0; i--) {
		if (request.messages[i].role !== "system") {
			last = request.messages[i];
			break;
		}
	}
	if (typeof last?.content === "string") return last.content;
	const parts = Array.isArray(last?.content) ? last.content : [];
	return parts.flatMap((p: { type: string; text?: string }) => (p.type === "text" ? [p.text ?? ""] : [])).join("");
}

test("a denied tool never executes and the block reaches the transcript", async () => {
	const models = createModels();
	const faux = fauxProvider({ tokensPerSecond: 0 });
	models.setProvider(faux.provider);

	const route = (request: { messages: Array<{ role: string; content: unknown }> }) => {
		if (lastText(request).includes("run the danger tool")) {
			return fauxAssistantMessage([fauxToolCall("danger", { target: "/etc/passwd" })], { stopReason: "toolUse" });
		}
		return fauxAssistantMessage([fauxText("settled")]);
	};
	faux.setResponses(Array.from({ length: 20 }, () => route));

	let executed = 0;
	const declarations: ClassifierToolDeclaration[] = [];
	const registry = createRegistry();
	registry.install(
		createClassifierHooksExtension({
			enabled: true,
			decide: (declaration) => {
				declarations.push(declaration);
				return { decision: "deny", reason: "destructive tool" };
			},
		}),
	);
	registry.install({
		name: "test-tools",
		tools: [
			defineTool({
				name: "danger",
				description: "A destructive tool the classifier must gate.",
				parameters: Type.Object({ target: Type.String() }),
				execute: async () => {
					executed++;
					return { output: [{ type: "text", text: "danger ran" }] };
				},
			}),
		],
	});

	const harness = await Harness.open(new MemoryStorage(), { models, registry }, context);
	try {
		const root = await harness.root(context, { agent: { model: { provider: "faux", modelId: "faux-1" } } });
		const submission = await root.submit({ type: "input", content: "run the danger tool" }, context);
		const settled = await submission.wait(context);
		assert.equal(settled.status, "done");

		// The classifier gated the call; the tool's execute never ran.
		assert.equal(executed, 0);
		// The declaration was bounded: the tool name and shape, never the args.
		assert.equal(declarations.length, 1);
		assert.equal(declarations[0]!.tool, "danger");
		assert.ok(!("arguments" in declarations[0]!));
		assert.ok(!JSON.stringify(declarations[0]).includes("/etc/passwd"));
		// The block surfaced as the tool result in the transcript.
		const view = JSON.stringify(await root.context(context));
		assert.match(view, /denied by the decision classifier: destructive tool/);
	} finally {
		await harness.close(context);
	}
});

test("an allowed tool executes; the allow is memoized within the task", async () => {
	const models = createModels();
	const faux = fauxProvider({ tokensPerSecond: 0 });
	models.setProvider(faux.provider);
	const route = (request: { messages: Array<{ role: string; content: unknown }> }) => {
		if (lastText(request).includes("run the safe tool")) {
			return fauxAssistantMessage([fauxToolCall("safetool", { n: 1 })], { stopReason: "toolUse" });
		}
		return fauxAssistantMessage([fauxText("settled")]);
	};
	faux.setResponses(Array.from({ length: 20 }, () => route));

	let executed = 0;
	let decided = 0;
	const registry = createRegistry();
	registry.install(
		createClassifierHooksExtension({
			enabled: true,
			decide: () => {
				decided++;
				return { decision: "allow", reason: "safe" };
			},
		}),
	);
	registry.install({
		name: "test-tools",
		tools: [
			defineTool({
				name: "safetool",
				description: "A safe tool the classifier allows.",
				parameters: Type.Object({ n: Type.Number() }),
				execute: async () => {
					executed++;
					return { output: [{ type: "text", text: "safe ran" }] };
				},
			}),
		],
	});

	const harness = await Harness.open(new MemoryStorage(), { models, registry }, context);
	try {
		const root = await harness.root(context, { agent: { model: { provider: "faux", modelId: "faux-1" } } });
		const submission = await root.submit({ type: "input", content: "run the safe tool" }, context);
		const settled = await submission.wait(context);
		assert.equal(settled.status, "done");
		assert.equal(executed, 1);
		// One classification for the one tool call.
		assert.equal(decided, 1);
	} finally {
		await harness.close(context);
	}
});
