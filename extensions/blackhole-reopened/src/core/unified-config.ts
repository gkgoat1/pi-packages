/**
 * Unified config — workerd-safe subset.
 *
 * pi-blackhole@0.5.19's core/unified-config.ts owns the config FILE (node:fs)
 * plus threshold validators. The durable worker's config is declarative (see
 * om/config.ts); this module carries only the pure validators + model-config
 * shape the OM budget/agent code imports, so they don't pull in the fs-backed
 * file machinery.
 */

import type { ModelThinkingLevel } from "@earendil-works/pi-ai";

export interface OmModelConfig {
	provider?: string;
	id?: string;
	thinking?: ModelThinkingLevel;
	cooldownHours?: number;
	cooldownMinutesTransient?: number;
	contextWindow?: number;
}

export function isFixedTokenThreshold(v: unknown): v is number {
	return typeof v === "number" && Number.isInteger(v) && v > 0;
}

export function isWindowRatio(v: unknown): v is number {
	return typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 1;
}

export function isReserveTokens(v: unknown): v is number {
	return typeof v === "number" && Number.isInteger(v) && v > 0;
}
