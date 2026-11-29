/**
 * OM worker configuration — workerd-safe subset of pi-blackhole's
 * unified-config. The durable worker has no config FILE; config is declarative
 * (extension options / env JSON), validated fail-closed.
 *
 * Model refs are provider/id pairs resolved through the harness's Models
 * registry — the port deliberately has NO custom-provider registry (per the
 * approved plan: models come from api.models only).
 */

import type { ModelThinkingLevel } from "@earendil-works/pi-ai";

/** A model reference for an OM worker. */
export interface OmModelRef {
	provider: string;
	id: string;
	thinking?: ModelThinkingLevel;
}

/** Per-worker model selection: a primary ref plus ordered fallbacks. */
export interface OmWorkerModels {
	observer: OmModelRef[];
	reflector: OmModelRef[];
	dropper: OmModelRef[];
}

/** OM budgets + thresholds (defaults mirror pi-blackhole@0.5.19 DEFAULTS). */
export interface OmConfig {
	/** Token threshold for observer runs (default 15_000). */
	observeAfterTokens: number;
	/** Token threshold for reflector/dropper runs (default 25_000). */
	reflectAfterTokens: number;
	/** Full-fold pressure + max rendered observation-pool tokens (default 20_000). */
	observationsPoolMaxTokens: number;
	/** Cap for rendered reflection lines in compaction output (default 8_000). */
	reflectionsPoolMaxTokens: number;
	/** Dropper target for the observation pool (default 10_000). */
	observationsPoolTargetTokens: number;
	/** Max prompt tokens for reflector input (default 80_000). */
	reflectorInputMaxTokens: number;
	/** Max prompt tokens for dropper input (default 80_000). */
	dropperInputMaxTokens: number;
	/** Max source-entry tokens per observer chunk (default 40_000). */
	observerChunkMaxTokens: number;
	/** Hard per-conversation byte backstop for the OM ledger (~1–2MB default).
	 *  On cap-hit the runtime degrades (skips new observations) rather than
	 *  failing the session. */
	ledgerMaxBytes: number;
	/** Cooldown after rate-limit/config/unknown error, in ms (default 1h). */
	cooldownMs: number;
	/** Cooldown after transient network/overload/5xx, in ms (default 5min). */
	cooldownTransientMs: number;
	/** Thinking level applied to OM workers (default "low" — OM should think low). */
	thinkingLevel: ModelThinkingLevel;
}

export const OM_DEFAULTS: OmConfig = {
	observeAfterTokens: 15_000,
	reflectAfterTokens: 25_000,
	observationsPoolMaxTokens: 20_000,
	reflectionsPoolMaxTokens: 8_000,
	observationsPoolTargetTokens: 10_000,
	reflectorInputMaxTokens: 80_000,
	dropperInputMaxTokens: 80_000,
	observerChunkMaxTokens: 40_000,
	ledgerMaxBytes: 1_500_000,
	cooldownMs: 60 * 60 * 1000,
	cooldownTransientMs: 5 * 60 * 1000,
	thinkingLevel: "low",
};

const PROVIDER_ID = /^[a-z0-9-]{1,64}$/i;

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Validate a model ref; undefined when malformed (fail-closed). */
export function parseOmModelRef(value: unknown): OmModelRef | undefined {
	if (!isRecord(value)) return undefined;
	if (typeof value.provider !== "string" || !PROVIDER_ID.test(value.provider)) return undefined;
	if (typeof value.id !== "string" || value.id.length === 0) return undefined;
	return { provider: value.provider, id: value.id };
}

/** Validate a fallback chain (primary first); empty array when absent. */
export function parseOmModelChain(value: unknown): OmModelRef[] {
	if (!Array.isArray(value)) return [];
	const out: OmModelRef[] = [];
	for (const item of value) {
		const ref = parseOmModelRef(item);
		if (ref) out.push(ref);
	}
	return out;
}
