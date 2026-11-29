import type { Message } from "@earendil-works/pi-ai";
export declare const clip: (text: string, max?: number) => string;
/**
 * Clip text to last sentence boundary at or before `max` chars.
 * Falls back to word boundary (clip()) if no sentence end is found in the
 * acceptable range. Trailing whitespace stripped.
 */
export declare const clipSentence: (text: string, max?: number) => string;
export declare const nonEmptyLines: (text: string) => string[];
export declare const firstLine: (text: string, max?: number) => string;
export declare const textParts: (content: Message["content"]) => string[];
export declare const textOf: (content: Message["content"]) => string;
/**
 * Check if tool call arguments contain content-bearing data.
 *
 * A call is content-bearing if it has a path argument AND at least one
 * large string/array field (content, edits, oldText, newText).
 * This is a generic heuristic — not dependent on tool names.
 */
export declare const isContentBearing: (args: Record<string, unknown>) => boolean;
/**
 * Extract textual content from tool call arguments (write, edit, hex_edit).
 *
 * Looks for content-bearing tool calls (those with a `path` argument and
 * at least one large string/array field like `content`, `edits`, `oldText`, `newText`).
 * Each call is capped at `maxBytesPerCall` to avoid inflating the search index.
 */
export declare const toolCallArgsText: (content: Message["content"], maxBytesPerCall?: number) => string;
/** Extract scalar tool-call arguments for general transcript search. */
export declare const extractToolCallArgsText: (args: Record<string, unknown>) => string;
/** Extract a snippet of ~`radius` chars around the first match of `term` in `text`. */
export declare const snippet: (text: string, term: string, radius?: number) => string | null;
