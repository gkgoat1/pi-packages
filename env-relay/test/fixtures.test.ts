/**
 * Conformance fixtures (gkgoat plan §5 P-3): every frame exchange in
 * env-relay/fixtures/ runs against the TypeScript reference implementation
 * (serveEnvRelay over a real NodeExecutionEnv on a tempdir). The gkqa Rust
 * serve side runs the same fixtures (cargo test -p gkqa env_relay_fixtures).
 */
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { NodeExecutionEnv } from "@earendil-works/pi-durable/env/node";
import { runEnvRelayFixture, type EnvRelayFixture } from "../src/testing.ts";

const FIXTURES = new URL("../fixtures/", import.meta.url).pathname;

for (const file of (await readdir(FIXTURES)).filter((f) => f.endsWith(".json")).sort()) {
	const fixture = JSON.parse(await readFile(join(FIXTURES, file), "utf8")) as EnvRelayFixture;
	test(`fixture: ${fixture.name}`, { timeout: 30_000 }, async () => {
		const dir = await mkdtemp(join(tmpdir(), "env-relay-fixture-"));
		try {
			for (const [path, content] of Object.entries(fixture.files)) {
				await mkdir(dirname(join(dir, path)), { recursive: true });
				await writeFile(join(dir, path), content);
			}
			await runEnvRelayFixture(fixture, () => new NodeExecutionEnv({ cwd: dir }), { cwd: dir });
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});
}
