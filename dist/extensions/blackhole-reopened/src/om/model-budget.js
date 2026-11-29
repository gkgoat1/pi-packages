import { isFixedTokenThreshold, isReserveTokens, isWindowRatio, } from "../core/unified-config.js";
export const AGENT_LOOP_MAX_TOKENS = 32_000;
/**
 * Built-in preset definitions. Effective presets = these overlaid by any user
 * `compactAfterPresets` entries in the config file (same-name override, new
 * names appended). Curve data is user-tunable (spec §7).
 */
export const BUILTIN_PRESETS = {
    default: [
        { window: 32_768, ratio: 0.9 },
        { window: 131_072, ratio: 0.8 },
        { window: 262_144, ratio: 0.7 },
        { window: 1_048_576, ratio: 0.4 },
    ],
};
/** Built-ins overlaid by the user's file definitions (spec §4.2). */
export function effectivePresets(cfg) {
    return { ...BUILTIN_PRESETS, ...cfg.compactAfterPresets };
}
/**
 * Ratio of `window` at which to compact under `anchors`: piecewise-linear
 * interpolation in window space, constant extrapolation outside the anchor
 * range. Anchors must be non-empty and sorted ascending by `window` (parse
 * guarantees this; literal callers keep them sorted). A single anchor yields a
 * constant ratio — a global-ratio preset.
 */
export function presetRatioForWindow(anchors, window) {
    if (anchors.length === 0)
        return 0.5; // unreachable via validated config; keep pure + finite
    if (window <= anchors[0].window)
        return anchors[0].ratio;
    const last = anchors[anchors.length - 1];
    if (window >= last.window)
        return last.ratio;
    for (let i = 0; i < anchors.length - 1; i++) {
        const a0 = anchors[i];
        const a1 = anchors[i + 1];
        if (window < a0.window || window > a1.window)
            continue;
        const span = a1.window - a0.window;
        if (span <= 0)
            return a1.ratio; // defensive: duplicate windows
        const t = (window - a0.window) / span;
        return a0.ratio + t * (a1.ratio - a0.ratio);
    }
    return last.ratio;
}
/** Names already warned about (unknown preset fallback) — warn once per process. */
const warnedPresetNames = new Set();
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
export function compactThresholdTokens(cfg, contextWindow) {
    // Validity (not mere presence) decides: 0 means "not set" and out-of-range
    // values fall through to the next tier — see isFixedTokenThreshold et al.
    // A literal 81000 still pins here; dropping that residue is the loader's job.
    if (isFixedTokenThreshold(cfg.compactAfterTokens))
        return cfg.compactAfterTokens;
    if (isWindowRatio(cfg.compactAfterRatio)) {
        return Math.max(1, Math.floor(contextWindow * cfg.compactAfterRatio));
    }
    if (isReserveTokens(cfg.compactReserveTokens)) {
        return Math.max(1, contextWindow - cfg.compactReserveTokens);
    }
    const name = cfg.compactAfterPreset ?? "default";
    const anchors = effectivePresets(cfg)[name];
    if (anchors === undefined) {
        if (!warnedPresetNames.has(name)) {
            warnedPresetNames.add(name);
            console.warn(`blackhole: unknown compaction preset "${name}" — falling back to the built-in "default" curve`);
        }
        return Math.max(1, Math.floor(contextWindow * presetRatioForWindow(BUILTIN_PRESETS.default, contextWindow)));
    }
    return Math.max(1, Math.floor(contextWindow * presetRatioForWindow(anchors, contextWindow)));
}
/** Collect every configured model slot that could carry a contextWindow override. */
function contextWindowOverrides(config) {
    const out = [];
    const push = (m) => {
        if (m)
            out.push(m);
    };
    push(config.model);
    push(config.observerModel);
    push(config.reflectorModel);
    push(config.dropperModel);
    for (const list of [
        config.observerFallbackModels,
        config.reflectorFallbackModels,
        config.dropperFallbackModels,
    ]) {
        if (list) {
            for (const m of list)
                push(m);
        }
    }
    return out;
}
/**
 * Effective context window for the session model: honors a per-model config
 * override (matched by provider + id across the configured model slots)
 * before the model registry value, then the 128k fallback.
 */
export function sessionContextWindow(model, config) {
    if (model && typeof model.provider === "string" && typeof model.id === "string") {
        const override = contextWindowOverrides(config).find((m) => m.provider === model.provider && m.id === model.id);
        if (override)
            return effectiveContextWindow(model, override);
    }
    return effectiveContextWindow(model, undefined);
}
/**
 * Effective auto-compaction threshold for a session model: resolve the model's
 * window first, then derive the threshold from it. Evaluated per check, so a
 * mid-session `/model` switch is picked up on the next evaluation.
 */
export function autoCompactThreshold(cfg, model) {
    return compactThresholdTokens(cfg, sessionContextWindow(model, cfg));
}
export function boundedMaxTokens(model, requested = AGENT_LOOP_MAX_TOKENS) {
    return typeof model.maxTokens === "number" && model.maxTokens > 0
        ? Math.min(model.maxTokens, requested)
        : requested;
}
/**
 * Get the effective context window for a resolved model.
 *
 * Resolution order:
 * 1. Config override on the model config (OmModelConfig.contextWindow)
 * 2. Pi's model registry value (model.contextWindow)
 * 3. Fallback default (128000)
 */
export function effectiveContextWindow(resolvedModel, modelConfig) {
    if (modelConfig?.contextWindow !== undefined && modelConfig.contextWindow > 0) {
        return modelConfig.contextWindow;
    }
    if (resolvedModel &&
        typeof resolvedModel.contextWindow === "number" &&
        resolvedModel.contextWindow > 0) {
        return resolvedModel.contextWindow;
    }
    return 128_000;
}
