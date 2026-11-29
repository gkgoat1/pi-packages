import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { createBlackholeReopenedExtension } from "../durable.ts";
import { createMemoryStorage } from "../src/om/storage.ts";
import { OmRuntime } from "../src/om/runtime.ts";
import { classifyCooldownCause } from "../src/om/runtime.ts";
import { OM_DEFAULTS } from "../src/om/config.ts";
import type { Message } from "@earendil-works/pi-ai";

function user(text: string): Message {
	return { role: "user", content: [{ type: "text", text }], timestamp: 1730000000000 } as Message;
}

const tokenEstimators = {
	calculateContextTokens: () => 0,
	estimateMessageTokens: () => 0,
};

function makeOptions(over: Record<string, unknown> = {}) {
	return {
		enabled: true,
		storage: createMemoryStorage(),
		hashId: (c: string) => createHash("sha256").update(c).digest("hex"),
		tokenEstimators,
		...over,
	};
}

// ── Compaction hook (fail-open) ──────────────────────────────────────────────

test("extension is inert when not enabled (fail-closed)", () => {
	const { extension } = createBlackholeReopenedExtension(
		makeOptions({ enabled: false }) as never,
	);
	assert.equal(extension.name, "blackhole-reopened");
	// No hooks registered when disabled.
	assert.equal(extension.hooks, undefined);
});

test("enabled extension registers a compaction hook", () => {
	const { extension } = createBlackholeReopenedExtension(makeOptions() as never);
	assert.ok(extension.hooks && extension.hooks.length > 0);
});

test("OM runtime resolves the session model when no worker chain", async () => {
	const storage = createMemoryStorage();
	let ran: { model?: unknown } | undefined;
	const runtime = new OmRuntime({
		storage,
		config: { ...OM_DEFAULTS },
		workerModels: { observer: [], reflector: [], dropper: [] },
		sessionModel: { provider: "surplus-intelligence", id: "kimi-k3" },
		runWorker: async (args) => {
			ran = args;
			return { observations: [] };
		},
	});
	await runtime.runWorkerTurn("observer", "prompt", 1000);
	assert.ok(ran, "worker ran");
	assert.equal((ran as { model: { provider: string } }).model.provider, "surplus-intelligence");
});

test("OM runtime resolves through the resolveModel scope hook", async () => {
	const storage = createMemoryStorage();
	let ran: { model?: unknown } | undefined;
	const runtime = new OmRuntime({
		storage,
		config: { ...OM_DEFAULTS },
		workerModels: { observer: [{ provider: "anthropic", id: "claude" }], reflector: [], dropper: [] },
		resolveModel: (requested) => ({ provider: "surplus-intelligence", id: requested.id }),
		runWorker: async (args) => {
			ran = args;
			return {};
		},
	});
	await runtime.runWorkerTurn("observer", "prompt", 1000);
	// Scope hook rewrote the provider to the surplus gateway.
	assert.equal((ran as { model: { provider: string } }).model.provider, "surplus-intelligence");
});

test("OM worker failure records a cooldown and skips the model next turn", async () => {
	const storage = createMemoryStorage();
	let calls = 0;
	const runtime = new OmRuntime({
		storage,
		config: { ...OM_DEFAULTS },
		workerModels: { observer: [{ provider: "p", id: "m" }], reflector: [], dropper: [] },
		runWorker: async () => {
			calls++;
			throw new Error("rate limit exceeded");
		},
	});
	await runtime.runWorkerTurn("observer", "prompt", 1000);
	assert.equal(calls, 1);
	// Second turn: the cooled-down model is skipped; no candidate remains.
	const result = await runtime.runWorkerTurn("observer", "prompt", 1000);
	assert.equal(calls, 1, "cooled-down model not retried");
	assert.equal(result, undefined);
});

test("cooldown cause classification: rate-limit vs transient", () => {
	assert.equal(classifyCooldownCause("429 too many requests"), "rate_limit");
	assert.equal(classifyCooldownCause("rate limit exceeded"), "rate_limit");
	assert.equal(classifyCooldownCause("503 Service Unavailable"), "transient");
	assert.equal(classifyCooldownCause("overloaded_error"), "transient");
	assert.equal(classifyCooldownCause("invalid api key"), "config");
	assert.equal(classifyCooldownCause("something odd"), "unknown");
});

test("observer threshold gates OM calls (no call below observeAfterTokens)", () => {
	const runtime = new OmRuntime({
		storage: createMemoryStorage(),
		config: { ...OM_DEFAULTS, observeAfterTokens: 15_000 },
		workerModels: { observer: [], reflector: [], dropper: [] },
		runWorker: async () => ({}),
	});
	// A short message is far below the 15k-token threshold.
	const small = [{ type: "message", id: "m1", message: user("hi") }];
	assert.equal(runtime.observerDue(small as never), false);
	// A large message exceeds it.
	const big = [{ type: "message", id: "m2", message: user("x".repeat(80_000)) }];
	assert.equal(runtime.observerDue(big as never), true);
});
