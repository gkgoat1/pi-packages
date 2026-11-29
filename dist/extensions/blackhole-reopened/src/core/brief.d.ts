import type { NormalizedBlock } from "../types.js";
export interface BriefLine {
    /** Section header like "[user]", "[assistant]", "[tool_error] bash" */
    header: string;
    /** Content lines for this section */
    lines: string[];
}
/** Structured transcript entry for JSON output */
export interface TranscriptEntry {
    role: "user" | "assistant" | "tool_error";
    text?: string;
    tool?: string;
    cmd?: string;
    ref?: string;
    /** Collapse count when identical tool calls are grouped */
    count?: number;
}
/**
 * Build BriefLine sections from NormalizedBlocks.
 */
export declare const buildBriefSections: (blocks: NormalizedBlock[]) => BriefLine[];
/**
 * Stringify BriefLine sections into text format.
 */
export declare const stringifyBrief: (sections: BriefLine[]) => string;
/**
 * Convert BriefLine sections to structured TranscriptEntry array for JSON output.
 */
export declare const sectionsToTranscript: (sections: BriefLine[]) => TranscriptEntry[];
/** Convenience: build sections from blocks and stringify to text */
export declare const compileBrief: (blocks: NormalizedBlock[]) => string;
