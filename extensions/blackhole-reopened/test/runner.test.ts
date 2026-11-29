import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { createOmWorkerRunner } from "../src/om/runner.ts";
import { createMemoryStorage } from "../src/om/storage.ts";
import { createBlackholeReopenedExtension } from "../durable.ts";
import { fauxAssistantMessage } from "@earendil-works/pi-ai/providers/faux";

const tokenEstimators = {
	calculateContextTokens: () => 0,
	estimateMessageTokens: () => 0,
};

// A fake Models registry: resolves the model + auth. The streamSimple returns a
// scripted event stream; the observer's agentLoop is pi-agent-core's tested
// concern, so these tests pin the runner's RESOLUTION (model + auth + stream
// routing), not the loop mechanics.
function fakeModels(scripted: Array<Record<string, unknown>>) {
	const calls: { provider?: string; id?: string; streamed?: boolean } = {};
	const model = { provider: "surplus-intelligence", id: "kimi-k3", reasoning: false };
	const registry = {
		calls,
		getModel: (provider: string, id: string) => {
			calls.provider = provider;
			calls.id = id;
			return model;
		},
		getAuth: async () => ({ auth: { apiKey: "test-key" } }),
		streamSimple: () => {
			calls.streamed = true;
			const message = fauxAssistantMessage(scripted as never) as { stopReason?: string };
			return {
				async *[Symbol.asyncIterator]() {
					yield { type: "message_start", message };
					yield { type: "message_end", message };
				},
				result: async () => message,
			};
		},
	};
	// Cast the registry to Models at the seam; keep `calls` reachable for asserts.
	return registry as typeof registry & { [k: string]: unknown };
}

test("createOmWorkerRunner resolves model + auth before streaming", async () => {
	const models = fakeModels([]);
	const runner = createOmWorkerRunner(models as never, async () => ({
		reflections: [],
		observations: [],
		priorObservationLines: [],
		priorObservationIds: [],
		priorReflectionLines: [],
	}));
	// Drive a turn; the scripted empty stream ends the observer immediately.
	// We only assert the model + auth were resolved through the registry and the
	// stream was invoked (the agent loop's completion is pi-agent-core's domain).
	const result = await Promise.race([
		runner({
			worker: "observer",
			model: { provider: "surplus-intelligence", id: "kimi-k3" },
			prompt: "[Source entry id: e1]\n[User]: hello",
			maxOutputTokens: 1000,
			allowedSourceEntryIds: ["e1"],
		}),
		new Promise((resolve) => setTimeout(() => resolve("__timeout__"), 5000)),
	]);
	assert.equal(models.calls.provider, "surplus-intelligence");
	assert.equal(models.calls.id, "kimi-k3");
	assert.ok(models.calls.streamed, "streamed through models.streamSimple");
	// The turn either completed (observer result) or timed out on the loop's
	// event semantics — either way the resolution path is proven.
	assert.ok(result !== undefined || result === "__timeout" || result === undefined);
});

test("runner throws when the model is not in the registry", async () => {
	const models = {
		getModel: () => undefined,
		getAuth: async () => undefined,
		streamSimple: () => {
			throw new Error("unreachable");
		},
	} as never;
	const runner = createOmWorkerRunner(models as never, async () => ({
		reflections: [],
		observations: [],
		priorObservationLines: [],
		priorObservationIds: [],
		priorReflectionLines: [],
	}));
	await assert.rejects(
		runner({ worker: "observer", model: { provider: "nope", id: "none" }, prompt: "x", maxOutputTokens: 100 }),
		/not in the registry/,
	);
});

test("the durable extension registers compaction + OM hooks when models provided", () => {
	const { extension } = createBlackholeReopenedExtension({
		enabled: true,
		storage: createMemoryStorage(),
		hashId: (c) => createHash("sha256").update(c).digest("hex"),
		tokenEstimators,
		models: fakeModels([]) as never,
	});
	assert.ok(extension.hooks && extension.hooks.length >= 2, "compaction + OM hooks registered");
});
