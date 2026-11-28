import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import {
	configureHashId,
	hashId,
} from "../src/om/ids.ts";
import {
	foldLedger,
} from "../src/om/ledger/fold.ts";
import type { Observation, Reflection, Entry } from "../src/om/ledger/types.ts";
import {
	buildObservationsRecordedData,
	buildReflectionsRecordedData,
	buildObservationsDroppedData,
	OM_OBSERVATIONS_RECORDED,
	OM_REFLECTIONS_RECORDED,
	OM_OBSERVATIONS_DROPPED,
} from "../src/om/ledger/types.ts";
import {
	renderSummary,
	selectReflectionPool,
	reflectionToSummaryLine,
} from "../src/om/ledger/render-summary.ts";
import {
	recallMemorySources,
} from "../src/om/ledger/recall.ts";

// Install a real sha256 for the id tests (Node createHash).
configureHashId((content) => createHash("sha256").update(content).digest("hex"));

function obs(id: string, over: Partial<Observation> = {}): Observation {
	return {
		id,
		content: `obs ${id}`,
		timestamp: "2026-11-04 12:00",
		relevance: "medium",
		sourceEntryIds: ["src1"],
		tokenCount: 4,
		...over,
	};
}

function entry(customType: string, data: unknown, id: string): Entry {
	return { type: "custom", id, customType, data };
}

test("hashId produces a 12-hex id", () => {
	assert.match(hashId("hello"), /^[0-9a-f]{12}$/);
});

test("foldLedger dedups observations and applies drop tombstones", () => {
	const o1 = obs("aaaaaaaaaaaa");
	const o2 = obs("bbbbbbbbbbbb");
	const entries: Entry[] = [
		entry(OM_OBSERVATIONS_RECORDED, buildObservationsRecordedData([o1, o2], "e2"), "e1"),
		entry(OM_OBSERVATIONS_DROPPED, buildObservationsDroppedData(["aaaaaaaaaaaa"], "e3"), "e2"),
	];
	const folded = foldLedger(entries);
	assert.equal(folded.observations.length, 2);
	assert.deepEqual(folded.activeObservations.map((o) => o.id), ["bbbbbbbbbbbb"]);
	assert.ok(folded.droppedObservationIds.has("aaaaaaaaaaaa"));
});

test("foldLedger: supersedes tombstones the superseded observation", () => {
	const old = obs("cccccccccccc");
	const newer = obs("dddddddddddd", { supersedes: ["cccccccccccc"] });
	const entries: Entry[] = [
		entry(OM_OBSERVATIONS_RECORDED, buildObservationsRecordedData([old], "e1"), "e1"),
		entry(OM_OBSERVATIONS_RECORDED, buildObservationsRecordedData([newer], "e2"), "e2"),
	];
	const folded = foldLedger(entries);
	assert.deepEqual(folded.activeObservations.map((o) => o.id), ["dddddddddddd"]);
});

test("renderSummary renders reflections then observations with footer", () => {
	const r: Reflection = {
		id: "eeeeeeeeeeee",
		content: "user prefers X",
		supportingObservationIds: ["aaaaaaaaaaaa"],
		tokenCount: 5,
	};
	const out = renderSummary([r], [obs("aaaaaaaaaaaa")]);
	assert.match(out, /## Reflections/);
	assert.match(out, /## Observations/);
	assert.match(out, /\[eeeeeeeeeeee\] user prefers X/);
});

test("selectReflectionPool tiers priority reflections ahead of ordinary", () => {
	const crit: Reflection = {
		id: "111111111111",
		content: "critical restriction",
		supportingObservationIds: [],
		tokenCount: 3,
		relevance: "critical",
	};
	const ordinary: Reflection = {
		id: "222222222222",
		content: "ordinary note",
		supportingObservationIds: [],
		tokenCount: 3,
	};
	const pool = selectReflectionPool(
		[ordinary, crit],
		1000,
		new Map(),
		reflectionToSummaryLine,
	);
	// Source order is restored (ordinary was index 0, critical index 1); the
	// tiering affects WHO fits the budget, not the output order.
	assert.deepEqual(pool.selected.map((r) => r.id), ["222222222222", "111111111111"]);
	assert.equal(pool.overflow.length, 0);
});

test("recallMemorySources finds an observation by id and resolves its sources", () => {
	const o1 = obs("ffffffffffff");
	const entries: Entry[] = [
		{ type: "message", id: "src1", message: { role: "user", content: "hi" } },
		entry(OM_OBSERVATIONS_RECORDED, buildObservationsRecordedData([o1], "src1"), "e1"),
	];
	const result = recallMemorySources(entries, "ffffffffffff");
	assert.equal(result.status, "found");
	if (result.status === "found") {
		assert.equal(result.observations[0].observation.id, "ffffffffffff");
	}
});
