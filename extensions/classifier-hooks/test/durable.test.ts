import assert from "node:assert/strict";
import test from "node:test";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { HookApi, ToolHookCall } from "@earendil-works/pi-durable";
import {
	createClassifierHooksExtension,
	type ClassifierDecisionEntry,
	type ClassifierToolDeclaration,
	type ClassifierVerdict,
} from "../durable.ts";

const context = BACKGROUND_CONTEXT;

/** A stateful memo store so the memo-hit (restart-survival) path is exercised. */
function fakeApi(conversationId = "conv-1") {
	const store = new Map<string, unknown>();
	const api = {
		conversationId,
		taskId: "task-1",
		memo: (async (name: string, ...rest: unknown[]) => {
			if (rest.length >= 2) {
				// (name, candidate, context): set and return the candidate.
				store.set(name, rest[0]);
				return rest[0];
			}
			return store.get(name);
		}) as HookApi["memo"],
		models: undefined,
	} as unknown as HookApi;
	return { api, store };
}

function hookHandlers(extension: ReturnType<typeof createClassifierHooksExtension>) {
	const registration = extension.hooks![0] as { task: string; handlers: { beforeTool: Function } };
	assert.equal(registration.task, "pi.tool");
	return registration.handlers;
}

const call = (name: string, args: Record<string, unknown>, nested = false): ToolHookCall =>
	({
		type: "toolCall",
		id: "c1",
		name,
		arguments: args,
		...(nested ? { parent: { taskId: "p", callId: "pc" } } : {}),
	}) as ToolHookCall;

test("disabled extension does nothing", async () => {
	const { beforeTool } = hookHandlers(createClassifierHooksExtension({}));
	const { api } = fakeApi();
	assert.equal(await beforeTool(call("bash", { command: "rm -rf /" }), api, context), undefined);
});

test("alwaysSafe tools skip the rail (exact and prefix)", async () => {
	let decided = 0;
	const extension = createClassifierHooksExtension({
		enabled: true,
		alwaysSafe: ["read", "mcp__github__*"],
		decide: () => {
			decided++;
			return { decision: "deny", reason: "should not be consulted" };
		},
	});
	const { beforeTool } = hookHandlers(extension);
	const { api } = fakeApi();
	assert.equal(await beforeTool(call("read", { path: "/x" }), api, context), undefined);
	assert.equal(await beforeTool(call("mcp__github__get_issue", {}), api, context), undefined);
	assert.equal(decided, 0);
});

test("the declaration never carries argument values", async () => {
	let seen: ClassifierToolDeclaration | undefined;
	const extension = createClassifierHooksExtension({
		enabled: true,
		describeTool: (tool) => ({ description: `the ${tool} tool`, parameters: `{"type":"object"}` }),
		decide: (declaration) => {
			seen = declaration;
			return { decision: "allow" };
		},
	});
	const { beforeTool } = hookHandlers(extension);
	const { api } = fakeApi();
	await beforeTool(call("write", { path: "/etc/passwd", content: "secret-data" }), api, context);
	assert.ok(seen);
	assert.equal(seen!.tool, "write");
	assert.equal(seen!.description, "the write tool");
	assert.equal(seen!.parameters, '{"type":"object"}');
	// The serialized declaration must not contain the secret argument value.
	assert.ok(!JSON.stringify(seen).includes("secret-data"));
	assert.ok(!("arguments" in seen!));
});

test("allow verdict lets the call through and memoizes it", async () => {
	let decided = 0;
	const extension = createClassifierHooksExtension({
		enabled: true,
		decide: () => {
			decided++;
			return { decision: "allow", reason: "safe" };
		},
	});
	const { beforeTool } = hookHandlers(extension);
	const { api } = fakeApi();
	assert.equal(await beforeTool(call("bash", { command: "ls" }), api, context), undefined);
	// Second call to the same tool hits the memo without re-asking.
	assert.equal(await beforeTool(call("bash", { command: "ls -la" }), api, context), undefined);
	assert.equal(decided, 1);
});

test("deny verdict blocks and the denial survives a restart (memo hit)", async () => {
	let decided = 0;
	const decide = () => {
		decided++;
		return { decision: "deny", reason: "destructive" } as ClassifierVerdict;
	};
	const extension = createClassifierHooksExtension({ enabled: true, decide });
	const { beforeTool } = hookHandlers(extension);
	// Shared memo store across two "restarts" simulates a crash + reopen:
	// a fresh api object, but the same underlying memo store.
	const firstApi = fakeApi();
	const first = await beforeTool(call("bash", { command: "rm -rf /" }), firstApi.api, context);
	assert.match(String(first?.block), /denied by the decision classifier: destructive/);
	assert.equal(decided, 1);

	const restarted = fakeApi();
	const merged = { ...restarted.api, memo: firstApi.api.memo } as HookApi;
	const second = await beforeTool(call("bash", { command: "rm -rf /tmp" }), merged, context);
	assert.match(String(second?.block), /was denied for this task/);
	// Still only one classifier call — the denial was memoized, not re-asked.
	assert.equal(decided, 1);
	assert.ok(firstApi.store.has("classifier-hooks:bash"));
});

test("throwing classifier fails closed and memoizes the block", async () => {
	const extension = createClassifierHooksExtension({
		enabled: true,
		decide: () => {
			throw new Error("rail unreachable");
		},
	});
	const { beforeTool } = hookHandlers(extension);
	const { api } = fakeApi();
	const result = await beforeTool(call("exec", { command: "x" }), api, context);
	assert.match(String(result?.block), /classifier failed: rail unreachable \(fail-closed\)/);
});

test("ambiguous verdict fails closed", async () => {
	const extension = createClassifierHooksExtension({
		enabled: true,
		// An out-of-shape verdict is ambiguous.
		decide: () => ({ decision: "maybe" } as unknown as ClassifierVerdict),
	});
	const { beforeTool } = hookHandlers(extension);
	const { api } = fakeApi();
	const result = await beforeTool(call("exec", {}), api, context);
	assert.match(String(result?.block), /ambiguous verdict/);
});

test("missing classifier blocks fail-closed", async () => {
	const { beforeTool } = hookHandlers(createClassifierHooksExtension({ enabled: true }));
	const { api } = fakeApi();
	const result = await beforeTool(call("bash", {}), api, context);
	assert.match(String(result?.block), /no decision classifier configured/);
});

test("failClosed:false fails open on classifier error", async () => {
	const extension = createClassifierHooksExtension({
		enabled: true,
		failClosed: false,
		decide: () => {
			throw new Error("boom");
		},
	});
	const { beforeTool } = hookHandlers(extension);
	const { api } = fakeApi();
	assert.equal(await beforeTool(call("bash", {}), api, context), undefined);
});

test("decisions surface to the onDecision sink", async () => {
	const entries: ClassifierDecisionEntry[] = [];
	const extension = createClassifierHooksExtension({
		enabled: true,
		onDecision: (entry) => entries.push(entry),
		decide: (d) => (d.tool === "read" ? { decision: "allow" } : { decision: "deny", reason: "no" }),
	});
	const { beforeTool } = hookHandlers(extension);
	const { api } = fakeApi();
	await beforeTool(call("read", {}), api, context);
	await beforeTool(call("bash", {}), api, context);
	assert.deepEqual(entries.map((e) => `${e.tool}:${e.outcome}`), ["read:allowed", "bash:denied"]);
});
