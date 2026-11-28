import assert from "node:assert/strict";
import test from "node:test";
import { compile } from "../src/core/summarize.ts";
import { formatSummary, RECALL_NOTE } from "../src/core/format.ts";
import type { Message } from "@earendil-works/pi-ai";

// Minimal pi-ai-shaped messages (the compiler only reads role/content/timestamp).
function user(text: string, timestamp = 1730000000000): Message {
	return { role: "user", content: [{ type: "text", text }], timestamp } as Message;
}
function assistant(text: string, timestamp = 1730000001000): Message {
	return { role: "assistant", content: [{ type: "text", text }], timestamp } as Message;
}

test("compile produces a deterministic structural summary, no model call", () => {
	const messages = [
		user("Fix the login bug in auth.ts"),
		assistant("I found the issue in the session handler."),
		user("Thanks, also update the tests"),
		assistant("Done, all green."),
	];
	const out = compile({ messages });
	// Deterministic structure: the recall-note marker marks the compaction boundary
	// (wrapLongLines may split the full note across lines, so match the marker).
	assert.ok(
		out.includes("The conversation before this point has been compacted"),
		"summary carries the recall note marker",
	);
	// No LLM was called (compile is synchronous and pure).
	assert.equal(typeof out, "string");
});

test("compile is deterministic across identical inputs", () => {
	const messages = [user("hello"), assistant("world")];
	const a = compile({ messages });
	const b = compile({ messages });
	assert.equal(a, b);
});

test("formatSummary renders sections", () => {
	const out = formatSummary({
		sessionGoal: ["ship the port"],
		outstandingContext: [],
		filesAndChanges: [],
		commits: [],
		userPreferences: [],
		userDecisions: [],
		briefTranscript: "",
	});
	assert.match(out, /\[Session Goal\]/);
	assert.match(out, /ship the port/);
});
