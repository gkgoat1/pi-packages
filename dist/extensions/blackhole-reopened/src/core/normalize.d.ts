/**
 * Message normalization — converts raw messages to NormalizedBlock array.
 *
 * Upstream: https://github.com/sting8k/pi-vcc (src/core/normalize.ts)
 * Unmodified.
 */
import type { Message } from "@earendil-works/pi-ai";
import type { NormalizedBlock } from "../types.js";
/**
 * Normalize messages to blocks. `sourceIndices`, when provided, supplies the
 * session-global `#N` index per input position (see src/core/global-indices.ts).
 * A missing entry yields `sourceIndex: undefined`, which downstream renderers
 * display as no ref — never a window-relative number. Omitted entirely, the
 * legacy positional behavior is preserved.
 */
export declare const normalize: (messages: Message[], sourceIndices?: Array<number | undefined>) => NormalizedBlock[];
