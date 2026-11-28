/**
 * Text clipping helpers.
 *
 * Ported from pi-blackhole@0.5.19 (src/core/content.ts) — workerd-safe (pure).
 */
import { hasCJK } from "./segment.js";

const CJK_PAUSE_GLOBAL_RE = /[。！？；，、：]/gu;

/** Clip text to a word boundary (or a CJK pause boundary) at or before `max` chars. */
export const clip = (text: string, max = 200): string => {
	if (text.length <= max) return text;
	// Try to cut at a word boundary
	const cut = text.lastIndexOf(" ", max);
	let end = cut > max * 0.6 ? cut : max;
	// No usable space boundary (CJK text is space-free): fall back to the last
	// CJK pause punctuation in the window instead of a hard character cut
	if (end === max && hasCJK(text)) {
		CJK_PAUSE_GLOBAL_RE.lastIndex = 0;
		let m: RegExpExecArray | null;
		let pauseIdx = -1;
		while ((m = CJK_PAUSE_GLOBAL_RE.exec(text)) !== null && m.index < max) {
			if (m.index >= max * 0.6) pauseIdx = m.index;
		}
		if (pauseIdx >= 0) end = pauseIdx + 1;
	}
	// Avoid splitting a surrogate pair
	if (end > 0 && end < text.length) {
		const code = text.charCodeAt(end - 1);
		if (code >= 0xd800 && code <= 0xdbff) end--;
	}
	return text.slice(0, end);
};
