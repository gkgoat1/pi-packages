/**
 * Pi-vcc compile entry — orchestrates normalization → noise filtering → section building.
 *
 * Upstream: https://github.com/sting8k/pi-vcc (src/core/summarize.ts)
 * Modified by pi-blackhole:
 * - threads touchMessages/cwd into buildSections for file-touch attribution
 *   (src/extract/file-touch.ts); merge logic otherwise unchanged.
 */
import type { Message } from "@earendil-works/pi-ai";
import type { FileOps } from "../types.js";
export interface CompileInput {
    messages: Message[];
    previousSummary?: string;
    fileOps?: FileOps;
    /**
     * Raw (pre-convertToLlm) session messages for file-touch attribution.
     * Falls back to `messages` when omitted. bashExecution messages only exist
     * in the raw form, so passing these preserves bash mutation tracking.
     */
    touchMessages?: Message[];
    /** Working directory — merges relative/absolute file references. */
    cwd?: string;
    /** Git working-tree tags for fresh-window annotations (abs path → tag). */
    gitTags?: Map<string, string>;
    /**
     * Session-global `#N` index per message position (see
     * src/core/global-indices.ts). Parallel to `messages`; a missing entry
     * renders as no ref (fail-closed). Omitted entirely → legacy positional.
     */
    sourceIndices?: Array<number | undefined>;
}
/** Extract a header section WITHOUT rejoining continuation lines — preserves
 *  multi-line list format for Files And Changes merge. */
export declare const extractSection: (text: string, header: string) => string;
export declare const mergeFileLines: (prev: string, fresh: string) => string;
/** Build one fresh immutable VCC segment. It never reads an older summary. */
export declare const compileSegment: (input: Pick<CompileInput, "messages" | "fileOps" | "sourceIndices" | "touchMessages" | "cwd" | "gitTags">) => string;
export declare const compile: (input: CompileInput) => string;
/** Return the one mutable recall-note paragraph from a complete summary. */
export declare const extractRecallNote: (text: string) => string;
export declare const stripRecallNotes: (text: string) => string;
export declare const stripOMContent: (text: string) => string;
