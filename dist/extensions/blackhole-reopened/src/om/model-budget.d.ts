import type { Model } from "@earendil-works/pi-ai";
import { type OmModelConfig } from "../core/unified-config.js";
export declare const AGENT_LOOP_MAX_TOKENS = 32000;
export interface CompactThresholdConfig {
    compactAfterTokens?: number;
    compactAfterRatio?: number;
    compactReserveTokens?: number;
    /** Selection knob: name of the preset curve to apply (built-in or user-defined). */
    compactAfterPreset?: string;
    /** User-editable preset definitions (hand-edited JSON only — never a modal/DEFAULTS key). */
    compactAfterPresets?: Record<string, PresetAnchor[]>;
}
/** One anchor of a threshold curve: at `window`, compact at `ratio` of the window. */
export interface PresetAnchor {
    window: number;
    ratio: number;
}
/**
 * Built-in preset definitions. Effective presets = these overlaid by any user
 * `compactAfterPresets` entries in the config file (same-name override, new
 * names appended). Curve data is user-tunable (spec §7).
 */
export declare const BUILTIN_PRESETS: Record<string, PresetAnchor[]>;
/** Built-ins overlaid by the user's file definitions (spec §4.2). */
export declare function effectivePresets(cfg: Pick<CompactThresholdConfig, "compactAfterPresets">): Record<string, PresetAnchor[]>;
/**
 * Ratio of `window` at which to compact under `anchors`: piecewise-linear
 * interpolation in window space, constant extrapolation outside the anchor
 * range. Anchors must be non-empty and sorted ascending by `window` (parse
 * guarantees this; literal callers keep them sorted). A single anchor yields a
 * constant ratio — a global-ratio preset.
 */
export declare function presetRatioForWindow(anchors: PresetAnchor[], window: number): number;
/**
 * Resolve the effective auto-compaction threshold.
 *
 * Precedence (each tier applies only when its value is valid — 0 means
 * "not set" and invalid values fall through to the next tier):
 *  1. Explicit `compactAfterTokens` (positive integer; always wins when valid)
 *  2. `compactAfterRatio` (in (0, 1]) → max(1, floor(window × ratio))
 *  3. `compactReserveTokens` (positive integer) → max(1, window − reserve)
 *  4. Selected preset curve (`compactAfterPreset`, defaulting to "default") →
 *     max(1, floor(window × ratio₍window₎)) over the effective anchors
 *
 * A config straight from loadUnifiedConfig always carries `compactAfterPreset`
 * (DEFAULTS "default"), so the built-in curve is the no-knob behavior. Always
 * returns a positive integer ≥ 1 — never undefined (an undefined threshold
 * would invert the trigger gate and compact on every event).
 */
export declare function compactThresholdTokens(cfg: CompactThresholdConfig, contextWindow: number): number;
/**
 * Per-model context-window override slots on UnifiedConfig that may carry an
 * OmModelConfig.contextWindow value (base session model + OM stage models and
 * their fallbacks).
 */
export interface SessionWindowConfig {
    model?: OmModelConfig;
    observerModel?: OmModelConfig;
    reflectorModel?: OmModelConfig;
    dropperModel?: OmModelConfig;
    observerFallbackModels?: readonly OmModelConfig[];
    reflectorFallbackModels?: readonly OmModelConfig[];
    dropperFallbackModels?: readonly OmModelConfig[];
}
/**
 * Effective context window for the session model: honors a per-model config
 * override (matched by provider + id across the configured model slots)
 * before the model registry value, then the 128k fallback.
 */
export declare function sessionContextWindow(model: Model<any> | undefined, config: SessionWindowConfig): number;
/**
 * Effective auto-compaction threshold for a session model: resolve the model's
 * window first, then derive the threshold from it. Evaluated per check, so a
 * mid-session `/model` switch is picked up on the next evaluation.
 */
export declare function autoCompactThreshold(cfg: CompactThresholdConfig & SessionWindowConfig, model: Model<any> | undefined): number;
export declare function boundedMaxTokens(model: Model<any>, requested?: number): number;
/**
 * Get the effective context window for a resolved model.
 *
 * Resolution order:
 * 1. Config override on the model config (OmModelConfig.contextWindow)
 * 2. Pi's model registry value (model.contextWindow)
 * 3. Fallback default (128000)
 */
export declare function effectiveContextWindow(resolvedModel: Model<any> | undefined, modelConfig?: OmModelConfig): number;
