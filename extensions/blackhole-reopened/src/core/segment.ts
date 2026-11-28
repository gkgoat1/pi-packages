/**
 * Unicode script helpers + lazy word segmentation.
 *
 * Ported from pi-blackhole@0.5.19 (src/core/segment.ts) — workerd-safe
 * (pure, no Node imports). CJK ranges drive token estimation + BM25 length
 * accounting; NOT a precise tokenizer.
 */

// CJK script ranges: CJK punctuation/symbols, kana, ideograph ext A,
// ideographs, compatibility ideographs, hangul, fullwidth forms, plus
// supplementary Han (ext B–F, compat supplement, ext G–H — astral, hence the
// u flag).
const CJK_SCRIPT_CLASS =
	"[\\u3000-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\uac00-\\ud7af\\uff00-\\uff5e\\u{20000}-\\u{2fa1f}\\u{30000}-\\u{323af}]";
// Non-global: test() never advances lastIndex, no reset needed
const CJK_SCRIPT_RE = new RegExp(CJK_SCRIPT_CLASS, "u");
// Global: matchAll iterates code points (u flag), each match is one code point
const CJK_SCRIPT_GLOBAL_RE = new RegExp(CJK_SCRIPT_CLASS, "gu");

/** True when the text contains at least one CJK character. */
export const hasCJK = (text: string): boolean => CJK_SCRIPT_RE.test(text);

/**
 * CJK coverage of the text, both ways that matter: `count` = CJK code points
 * (astral chars count once), `units` = UTF-16 code units they occupy (astral
 * chars count twice). `text.length - units` is the non-CJK remainder.
 */
export const cjkScriptStats = (text: string): { count: number; units: number } => {
	let count = 0;
	let units = 0;
	for (const m of text.matchAll(CJK_SCRIPT_GLOBAL_RE)) {
		count++;
		units += m[0].length;
	}
	return { count, units };
};
