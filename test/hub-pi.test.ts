/**
 * Tests for gkqa-hub-pi's self-sandbox-first load path (P-1.4) and the wire
 * helpers. The hub round-trip is covered by the Rust integration tests; here
 * we pin the fail-closed self-sandbox behavior.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

// The extension module's default export touches `process` and registers Pi
// handlers; we only import the pure selfSandboxFirst helper.
import { selfSandboxFirst } from "../extensions/hub-pi/index.ts";

function fakeNative(
	overrides: Partial<{
		version: number;
		outcome: "applied" | "already" | "reexec";
		reexecArgv: string[];
		reexecEnv: string;
	}> = {},
) {
	return () => ({
		policySchemaVersion: () => overrides.version ?? 1,
		selfSandbox: () => ({
			outcome: overrides.outcome ?? "applied",
			reexecArgv: overrides.reexecArgv,
			reexecEnv: overrides.reexecEnv,
		}),
		makeProfile: () => "",
	});
}

it("applies an rlimits-only policy in-process", () => {
	assert.equal(selfSandboxFirst(fakeNativeWith("applied"), "{}"), "applied");
});

it("reports the already-sandboxed (re-exec'd child) case", () => {
	assert.equal(selfSandboxFirst(fakeNativeWith("already"), "{}"), "already");
});

it("fails closed on a schema version mismatch", () => {
	assert.throws(
		() => selfSandboxFirst(fakeNativeWith("applied", 2), "{}"),
		/schema mismatch/,
	);
});

it("fails closed on a Seatbelt reexec request (the wrapper's job)", () => {
	// A Node extension cannot exec() its host — a reexec outcome means the
	// policy needs Seatbelt but no gpi wrapper applied it. Fail closed.
	assert.throws(() => selfSandboxFirst(fakeNativeWith("reexec"), "{}"), /gpi/);
});

it("fails closed when the native module cannot load", () => {
	assert.throws(
		() =>
			selfSandboxFirst(() => {
				throw new Error("module not found");
			}, "{}"),
		/module not found/,
	);
});

// Helper to reduce repetition: version defaults to 1.
function fakeNativeWith(
	outcome: "applied" | "already" | "reexec",
	version = 1,
): ReturnType<typeof fakeNative> {
	return fakeNative({ outcome, version });
}
