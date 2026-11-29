/**
 * Unicode script helpers + lazy word segmentation.
 *
 * Extracted from brief.ts so recall query tokenization, BM25 length
 * accounting, and the brief word budget share one segmenter (#106).
 */
/** True when the text contains at least one CJK character. */
export declare const hasCJK: (text: string) => boolean;
/**
 * CJK coverage of the text, both ways that matter: `count` = CJK code points
 * (astral chars count once), `units` = UTF-16 code units they occupy (astral
 * chars count twice). `text.length - units` is the non-CJK remainder.
 */
export declare const cjkScriptStats: (text: string) => {
    count: number;
    units: number;
};
/**
 * Approximate word count across scripts: whitespace-delimited words for
 * ASCII/Latin text (unchanged behavior), non-Hangul CJK chars halved (average
 * CJK word ≈ 1.7 chars) and added in. Hangul is excluded — Korean words are
 * already whitespace-delimited, and the added term would inflate them. Used
 * for BM25 document length, which needs a comparable scale for CJK docs where
 * `split(/\s+/)` yields 1; the approximation is fine because BM25 only uses
 * the ratio dl/avgDl, so a uniform per-language skew cancels.
 */
export declare const estimateWordCount: (text: string) => number;
export declare const wordSegments: (text: string) => Array<{
    segment: string;
    index: number;
    isWordLike?: boolean;
}>;
/**
 * Check if segment is a word (Bun's isWordLike is unreliable for
 * alphanumeric tokens).
 */
export declare const isWordSegment: (seg: {
    segment: string;
    isWordLike?: boolean;
}) => boolean;
