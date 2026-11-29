import type { NormalizedBlock } from "../types.js";
export declare const ASK_TOOL = "ask_user_question";
export declare const ASK_TOOL_NAMES: Set<string>;
/** Newest-wins cap on rendered decision lines per compile. */
export declare const MAX_DECISIONS = 8;
/** Question text clip: enough to identify the question, not its preamble. */
export declare const QUESTION_CLIP = 120;
/** Selected labels / custom answer clip: labels are short; this bounds a pasted essay. */
export declare const ANSWER_CLIP = 240;
/** User note clip: ~2-3 sentences of intent; the rest stays reachable via recall `#N`. */
export declare const NOTE_CLIP = 300;
export type DecisionProjection = {
    lines: string[];
    status?: string;
};
export declare function projectUserDecision(block: Extract<NormalizedBlock, {
    kind: "tool_result";
}>): DecisionProjection;
export declare const extractUserDecisions: (blocks: NormalizedBlock[]) => string[];
