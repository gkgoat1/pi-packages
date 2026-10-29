import assert from "node:assert/strict";
import test from "node:test";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createContextFilesExtension, loadContextFiles } from "../durable.ts";

const context = BACKGROUND_CONTEXT;

/** A fake in-memory ExecutionEnv slice serving a canned file tree. */
function fakeEnv(files: Record<string, string>) {
	return {
		cwd: "/repo",
		joinPath: async (parts: string[]) => ({ ok: true, value: parts.join("/").replace(/\/+/g, "/") }),
		readTextFile: async (path: string) => (path in files ? { ok: true, value: files[path] } : { ok: false }),
		listFiles: async (path: string) => {
			const prefix = `${path}/`;
			const entries = Object.keys(files)
				.filter((p) => p.startsWith(prefix))
				.map((p) => ({ path: p.slice(prefix.length), kind: "file" }));
			return { ok: true, value: { entries } };
		},
	};
}

function renderSection(extension: ReturnType<typeof createContextFilesExtension>): string | undefined {
	const section = extension.sections![0] as { key: string; render: () => string | undefined };
	assert.equal(section.key, "agent-context");
	return section.render();
}

test("loadContextFiles reads AGENTS.md and SYSTEM.md from the env cwd", async () => {
	const text = await loadContextFiles(fakeEnv({ "/repo/AGENTS.md": "agent rules", "/repo/SYSTEM.md": "system ctx" }), {}, context);
	assert.ok(text);
	assert.match(text!, /agent rules/);
	assert.match(text!, /system ctx/);
});

test("loadContextFiles loads skills in path order", async () => {
	const text = await loadContextFiles(
		fakeEnv({ "/repo/AGENTS.md": "rules", "/repo/.pi/skills/a.md": "skill A", "/repo/.pi/skills/b.md": "skill B" }),
		{},
		context,
	);
	assert.ok(text);
	const aIdx = text!.indexOf("skill A");
	const bIdx = text!.indexOf("skill B");
	assert.ok(aIdx !== -1 && bIdx !== -1 && aIdx < bIdx);
	assert.match(text!, /# skill: a\.md/);
});

test("loadContextFiles returns undefined when no context files exist", async () => {
	assert.equal(await loadContextFiles(fakeEnv({}), {}, context), undefined);
});

test("loadContextFiles truncates large files", async () => {
	const text = await loadContextFiles(fakeEnv({ "/repo/AGENTS.md": "x".repeat(100) }), { maxBytesPerFile: 16 }, context);
	assert.match(text!, /truncated/);
});

test("the extension renders the host-provided primed context synchronously", () => {
	let primed: string | undefined = "cached context";
	const extension = createContextFilesExtension({ enabled: true, getContext: () => primed });
	assert.equal(renderSection(extension), "cached context");
	// The cache is read at render time, so an update is reflected.
	primed = undefined;
	assert.equal(renderSection(extension), undefined);
});

test("disabled extension renders nothing", () => {
	const extension = createContextFilesExtension({ enabled: false, getContext: () => "context" });
	assert.equal(renderSection(extension), undefined);
});
