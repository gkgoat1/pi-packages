import type { NormalizedBlock } from "../types.js";
export declare const extractPreferences: (blocks: NormalizedBlock[]) => string[];
/**
 * Remove preferences that duplicate goals (case-insensitive, trimmed).
 * Called by `buildSections` so that the two sections do not overlap.
 */
export declare const dedupPreferencesAgainstGoals: (prefs: string[], goals: string[]) => string[];
