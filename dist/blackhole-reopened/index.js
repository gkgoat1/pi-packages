import { createRequire as __createRequire } from "node:module";
__createRequire(import.meta.url);
import "node:crypto";
import "@earendil-works/pi-coding-agent";
import "node:child_process";
// extensions/blackhole-reopened/src/core/segment.ts
/**
* Unicode script helpers + lazy word segmentation.
*
* Extracted from brief.ts so recall query tokenization, BM25 length
* accounting, and the brief word budget share one segmenter (#106).
*/
const CJK_SCRIPT_CLASS = "[\\u3000-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\uac00-\\ud7af\\uff00-\\uff5e\\u{20000}-\\u{2fa1f}\\u{30000}-\\u{323af}]";
const CJK_SCRIPT_RE = new RegExp(CJK_SCRIPT_CLASS, "u");
new RegExp(CJK_SCRIPT_CLASS, "gu");
/** True when the text contains at least one CJK character. */
const hasCJK = (text) => CJK_SCRIPT_RE.test(text);
let _segmenter = void 0;
const wordSegments = (text) => {
	if (_segmenter) return Array.from(_segmenter.segment(text));
	if (_segmenter === null) {
		const parts = [];
		let idx = 0;
		for (const part of text.split(/(\s+)/)) {
			if (!part) continue;
			parts.push({
				segment: part,
				index: idx,
				isWordLike: /\S/.test(part)
			});
			idx += part.length;
		}
		return parts;
	}
	try {
		_segmenter = new Intl.Segmenter(void 0, { granularity: "word" });
		return Array.from(_segmenter.segment(text));
	} catch {
		_segmenter = null;
		const parts = [];
		let idx = 0;
		for (const part of text.split(/(\s+)/)) {
			if (!part) continue;
			parts.push({
				segment: part,
				index: idx,
				isWordLike: /\S/.test(part)
			});
			idx += part.length;
		}
		return parts;
	}
};
/**
* Check if segment is a word (Bun's isWordLike is unreliable for
* alphanumeric tokens).
*/
const isWordSegment = (seg) => !!seg.isWordLike || /[\p{L}\p{N}]/u.test(seg.segment);
// extensions/blackhole-reopened/src/core/tool-args.ts
/** Canonical list of path-like argument keys across all Pi tools. */
const PATH_KEYS = [
	"path",
	"file_path",
	"filePath",
	"file"
];
const extractPath = (args) => {
	for (const key of PATH_KEYS) if (typeof args[key] === "string") return args[key];
	return null;
};
// extensions/blackhole-reopened/src/core/content.ts
const CJK_PAUSE_GLOBAL_RE = /[。！？；，、：]/gu;
const clip = (text, max = 200) => {
	if (text.length <= max) return text;
	const cut = text.lastIndexOf(" ", max);
	let end = cut > max * .6 ? cut : max;
	if (end === max && hasCJK(text)) {
		CJK_PAUSE_GLOBAL_RE.lastIndex = 0;
		let m;
		let pauseIdx = -1;
		while ((m = CJK_PAUSE_GLOBAL_RE.exec(text)) !== null && m.index < max) if (m.index >= max * .6) pauseIdx = m.index;
		if (pauseIdx >= 0) end = pauseIdx + 1;
	}
	if (end > 0 && end < text.length) {
		const code = text.charCodeAt(end - 1);
		if (code >= 55296 && code <= 56319) end--;
	}
	return text.slice(0, end);
};
/**
* Clip text to last sentence boundary at or before `max` chars.
* Falls back to word boundary (clip()) if no sentence end is found in the
* acceptable range. Trailing whitespace stripped.
*/
const clipSentence = (text, max = 200) => {
	if (text.length <= max) return text;
	const matches = [...text.slice(0, max).matchAll(/[.!?](?:\s|$)|[。！？；]/g)];
	if (matches.length > 0) {
		const end = (matches[matches.length - 1].index ?? 0) + 1;
		if (end >= max * .5) return text.slice(0, end);
	}
	return clip(text, max);
};
const nonEmptyLines = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);
const firstLine = (text, max = 200) => clip(text.split("\n")[0] ?? "", max);
const textParts = (content) => {
	if (!content) return [];
	if (typeof content === "string") return [content];
	return content.filter((part) => part.type === "text").map((part) => part.text);
};
const textOf = (content) => textParts(content).join("\n");
// extensions/blackhole-reopened/src/core/sanitize.ts
const ANSI_RE = /\x1b\[[0-9;]*[A-Za-z]/g;
const CTRL_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f]/g;
const sanitize = (text) => text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(ANSI_RE, "").replace(CTRL_RE, "");
const ASK_TOOL_NAMES = /* @__PURE__ */ new Set([
	"ask_user_question",
	"ask_user",
	"ask"
]);
const flat = (s) => s.replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();
const fromDetails = (d) => {
	if (!d || typeof d !== "object") return;
	const r = d;
	if (r.cancelled) return { answers: [] };
	if (!Array.isArray(r.answers)) return;
	const answers = [];
	for (const a of r.answers) {
		if (!a || typeof a.question !== "string") continue;
		const selected = Array.isArray(a.selected) ? a.selected.filter((x) => typeof x === "string") : [];
		const notes = [];
		if (typeof a.notes === "string" && a.notes.trim()) notes.push(a.notes);
		for (const n of Array.isArray(a.optionNotes) ? a.optionNotes : []) if (n && selected.includes(n.label) && typeof n.notes === "string" && n.notes.trim()) notes.push(`note on ${n.label}: ${n.notes}`);
		answers.push({
			question: a.question,
			selected,
			answer: typeof a.answer === "string" && a.answer.trim() ? a.answer : void 0,
			notes
		});
	}
	return {
		answers,
		globalNote: typeof r.globalNote === "string" && r.globalNote.trim() ? r.globalNote : void 0
	};
};
const HEADER_RE = /^\d+\. (.+)$/;
const STATUS_RE = /^(?:Selected: |Answer: |No option selected\.)/;
const OPTION_NOTES_RE = /^Notes for (.+) \((selected|not selected)\):$/;
/** Parse the ask_user_question text result when structured `details` is unavailable. */
const fromText = (text) => {
	if (!text.startsWith("User answers:")) return;
	const lines = text.split("\n");
	const answers = [];
	let cur;
	let mode = "none";
	let optLabel = "";
	let buf = [];
	let globalNote;
	const flush = () => {
		const body = buf.join("\n").trim();
		buf = [];
		if (!body) return;
		if (mode === "notes" && cur) cur.notes.push(body);
		else if (mode === "optnote" && cur) cur.notes.push(`note on ${optLabel}: ${body}`);
		else if (mode === "global") globalNote = body;
	};
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const header = HEADER_RE.exec(line);
		if (header && (mode === "none" || lines[i - 1]?.trim() === "") && STATUS_RE.test(lines[i + 1] ?? "")) {
			flush();
			cur = {
				question: header[1],
				selected: [],
				notes: []
			};
			answers.push(cur);
			mode = "none";
			continue;
		}
		if (!cur) continue;
		if (mode === "none") {
			if (line.startsWith("Selected: ")) {
				cur.selected = line.slice(10).split(", ").map((s) => s.trim()).filter(Boolean);
				mode = "none";
				continue;
			}
			if (line.startsWith("Answer: ") || line.startsWith("Custom answer: ")) {
				cur.answer = line.slice(line.indexOf(": ") + 2);
				mode = "none";
				continue;
			}
		}
		if (line === "Selected preview:") {
			flush();
			mode = "preview";
			continue;
		}
		if (line === "User notes:") {
			flush();
			mode = "notes";
			continue;
		}
		if (line === "Global note:") {
			flush();
			mode = "global";
			continue;
		}
		const on = OPTION_NOTES_RE.exec(line);
		if (on) {
			flush();
			mode = on[2] === "selected" ? "optnote" : "skip";
			optLabel = on[1];
			continue;
		}
		if (/^Attached images: \d+$/.test(line) || line.startsWith("Questions without an answer:")) {
			flush();
			mode = "skip";
			continue;
		}
		if (mode === "notes" || mode === "optnote" || mode === "global") buf.push(line);
	}
	flush();
	return {
		answers,
		globalNote
	};
};
const asObj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : void 0;
const asString = (v) => typeof v === "string" && v.trim() ? v : void 0;
const asStrings = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
const renderDecision = (question, selected, answer, notes = []) => {
	let value = selected.join(", ") || answer || "";
	if (selected.length && answer) value += `; custom: ${answer}`;
	const note = flat(notes.join(" / "));
	if (!value && !note) return;
	if (!value && note) value = "(no option selected)";
	let line = `User decided: ${clip(flat(question), 120)} → ${clip(flat(value), 240)}`;
	if (note) line += ` — user note: ${clip(note, 300)}`;
	return line;
};
function projectOther(name, d) {
	const lines = [];
	if (name === "ask" && d.timedOut === true) return {
		lines,
		status: "automatic timeout selection ignored as user intent."
	};
	if (name === "ask" && d.chatRedirect === true) return {
		lines,
		status: "chat redirect; answer-shaped text is not a confirmed choice."
	};
	if (d.cancelled === true || d.kind === "cancelled") return {
		lines,
		status: "cancelled; answer-shaped text is not a confirmed choice."
	};
	if (d.error !== void 0 || d.kind === "error" || d.isError === true) return {
		lines,
		status: "error; answer-shaped text is not a confirmed choice."
	};
	if (name === "ask_user" && d.mode === "elaborate") return {
		lines,
		status: "elaboration request; answer-shaped text is not a confirmed choice."
	};
	if (name === "ask_user" && d.mode === "submit" && Array.isArray(d.questions)) {
		const answers = asObj(d.answers);
		for (const raw of d.questions) {
			const q = asObj(raw);
			const a = asObj(answers?.[String(q?.id)]);
			if (!q || !a || typeof q.prompt !== "string") continue;
			const values = asStrings(a.values);
			const selected = asStrings(a.labels);
			const notes = [];
			if (typeof a.note === "string" && a.note.trim()) notes.push(a.note);
			const optionNotes = asObj(a.optionNotes);
			if (optionNotes) {
				for (const [key, value] of Object.entries(optionNotes)) if (typeof value === "string" && value.trim()) notes.push(`note on ${values.includes(key) ? "selected" : "unselected"} option value ${key}: ${value}`);
			}
			const line = renderDecision(q.prompt, selected, asString(a.customText), notes);
			if (line) lines.push(line);
		}
		return { lines };
	}
	if (name === "ask_user" && d.kind === "batch" && Array.isArray(d.questions) && Array.isArray(d.answers)) {
		d.questions.forEach((raw, i) => {
			const q = asObj(raw);
			const a = Array.isArray(d.answers) ? asObj(d.answers[i]) : void 0;
			const response = asObj(a?.response);
			if (!q || a?.status !== "answered" || !response) return;
			const question = asString(q.question) ?? asString(q.prompt);
			if (!question) return;
			const selected = response.kind === "selection" ? asStrings(response.selections) : [];
			const custom = response.kind === "freeform" ? asString(response.text) : void 0;
			const comment = asString(response.comment);
			const line = renderDecision(question, selected, custom, comment ? [comment] : []);
			if (line) lines.push(line);
		});
		return { lines };
	}
	if (name === "ask_user" && d.question !== void 0 && asObj(d.response)) {
		const q = asString(d.question);
		const r = asObj(d.response);
		if (!q || !r) return { lines };
		if ([
			"cancelled",
			"timed_out",
			"end_turn",
			"new_session"
		].includes(String(r.kind))) return {
			lines,
			status: r.kind === "timed_out" ? "automatic timeout selection ignored as user intent." : "control or cancellation result; answer-shaped text is not a confirmed choice."
		};
		if ([
			"selection",
			"combined",
			"freeform"
		].includes(String(r.kind))) {
			const selected = asStrings(r.selections);
			const custom = asString(r.text);
			if (selected.length || custom) {
				const comment = asString(r.comment);
				const line = renderDecision(q, selected, custom, comment ? [comment] : []);
				if (line) lines.push(line);
			}
		}
		return { lines };
	}
	if (name === "ask_user" && (d.outcome === "submitted" || d.outcome === "needs_discussion") && Array.isArray(d.questions) && Array.isArray(d.responses)) {
		const questions = /* @__PURE__ */ new Map();
		for (const raw of d.questions) {
			const q = asObj(raw);
			if (q && typeof q.id === "string") questions.set(q.id, q);
		}
		for (const raw of d.responses) {
			const r = asObj(raw);
			const answer = asObj(r?.answer);
			const q = questions.get(String(r?.questionId));
			if (!r || answer?.answered !== true || !q || !["choice", "text"].includes(String(answer.kind))) continue;
			const notes = [];
			if (typeof r.questionComment === "string" && r.questionComment.trim()) notes.push(r.questionComment);
			const selected = [];
			if (Array.isArray(answer.options)) for (const rawOption of answer.options) {
				const o = asObj(rawOption);
				if (!o) continue;
				const label = asString(o.label) ?? asString(o.value);
				if (!label) continue;
				if (o.selected === true) selected.push(label);
				if (typeof o.comment === "string" && o.comment.trim()) notes.push(`note on ${o.selected === true ? "selected" : "unselected"} option ${label}: ${o.comment}`);
			}
			if (d.outcome === "needs_discussion") notes.push("form status: needs discussion before a complete decision");
			const question = asString(q.prompt) ?? asString(q.header);
			if (!question) continue;
			const line = renderDecision(question, selected, answer.kind === "text" ? asString(answer.value) : void 0, notes);
			if (line) lines.push(line);
		}
		const formComment = asString(d.comment);
		if (formComment) lines.push(`User note (global): ${clip(flat(formComment), 300)}`);
		return { lines };
	}
	if (name === "ask") {
		let timedOut = false;
		let chatRedirect = false;
		const results = Array.isArray(d.results) ? d.results : [d];
		for (const raw of results) {
			const r = asObj(raw);
			if (!r) continue;
			if (r.chatRedirect === true) {
				chatRedirect = true;
				continue;
			}
			if (r.timedOut === true) {
				timedOut = true;
				continue;
			}
			const q = asString(r.question);
			if (!q) continue;
			const selected = asStrings(r.selectedOptions);
			const custom = asString(r.customInput);
			const notes = typeof r.note === "string" && r.note.trim() ? [r.note] : [];
			const chosen = selected.length ? selected : r.multi === true && Array.isArray(r.selectedOptions) ? ["(selected none)"] : [];
			if (chosen.length || custom) {
				const line = renderDecision(q, chosen, custom, notes);
				if (line) lines.push(line);
			}
		}
		if (timedOut) return {
			lines,
			status: "automatic timeout selection ignored as user intent."
		};
		if (chatRedirect) return {
			lines,
			status: "chat redirect; answer-shaped text is not a confirmed choice."
		};
		return { lines };
	}
	return {
		lines,
		status: "unrecognized question result; raw answer-shaped text is not confirmed intent."
	};
}
function projectUserDecision(block) {
	if (!ASK_TOOL_NAMES.has(block.name)) return { lines: [] };
	if (block.isError) return {
		lines: [],
		status: "error; answer-shaped text is not a confirmed choice."
	};
	const d = asObj(block.details);
	if (block.name !== "ask_user_question") return d ? projectOther(block.name, d) : {
		lines: [],
		status: "unrecognized question result; raw answer-shaped text is not confirmed intent."
	};
	if (d?.cancelled === true) return {
		lines: [],
		status: "cancelled; answer-shaped text is not a confirmed choice."
	};
	if (d?.error !== void 0) return {
		lines: [],
		status: "error; answer-shaped text is not a confirmed choice."
	};
	if (!fromDetails(block.details) && block.text.startsWith("User has answered your questions:")) {
		const match = /^User has answered your questions: (.+)\. You can now continue with the user's answers in mind\.$/.exec(block.text);
		if (match && !/unanswered:|global note:|preview:/i.test(match[1])) {
			const pairs = [...match[1].matchAll(/"([^"\n]+)"="([^"\n]*)"/g)];
			const residue = match[1].replace(/"([^"\n]+)"="([^"\n]*)"/g, "").replace(/[;,.\s]+/g, "");
			const exactMultiEnvelope = /^\s*(?:"[^"\n]+"="[^"\n]*"\.?\s*)+$/.test(match[1]);
			if (pairs.length && exactMultiEnvelope && !residue) return { lines: pairs.map((p) => renderDecision(p[1], [p[2]])).filter((x) => !!x) };
			return {
				lines: [],
				status: "ambiguous question result; raw answer-shaped text is not confirmed intent."
			};
		}
	}
	const parsed = fromDetails(block.details) ?? fromText(block.text);
	if (!parsed) return {
		lines: [],
		status: ASK_TOOL_NAMES.has(block.name) ? "unrecognized question result; raw answer-shaped text is not confirmed intent." : void 0
	};
	const lines = parsed.answers.map((a) => renderDecision(a.question, a.selected, a.answer, a.notes)).filter((x) => !!x);
	if (parsed.globalNote) lines.push(`User note (global): ${clip(flat(parsed.globalNote), 300)}`);
	return { lines };
}
const extractUserDecisions = (blocks) => {
	const out = [];
	for (const b of blocks) if (b.kind === "tool_result") out.push(...projectUserDecision(b).lines);
	return out.slice(-8);
};
// extensions/blackhole-reopened/src/core/normalize.ts
const normalizeOne = (msg, msgIndex) => {
	if (msg.role === "user") {
		const blocks = [];
		const text = sanitize(textOf(msg.content));
		if (text) blocks.push({
			kind: "user",
			text,
			sourceIndex: msgIndex
		});
		if (msg.content && typeof msg.content !== "string") {
			for (const part of msg.content) if (part.type === "image") blocks.push({
				kind: "user",
				text: `[image: ${part.mimeType}]`,
				sourceIndex: msgIndex
			});
		}
		return blocks.length > 0 ? blocks : [{
			kind: "user",
			text: "",
			sourceIndex: msgIndex
		}];
	}
	if (msg.role === "bashExecution") {
		const bashMsg = msg;
		return [{
			kind: "bash",
			command: bashMsg.command ?? "",
			output: bashMsg.output ?? "",
			exitCode: bashMsg.exitCode,
			sourceIndex: msgIndex
		}];
	}
	if (msg.role === "toolResult") {
		const details = msg.details;
		return [{
			kind: "tool_result",
			name: msg.toolName,
			text: sanitize(textOf(msg.content)),
			isError: msg.isError,
			...ASK_TOOL_NAMES.has(msg.toolName) && details !== void 0 ? { details } : {},
			sourceIndex: msgIndex
		}];
	}
	if (msg.role === "assistant") {
		if (!msg.content) return [];
		if (typeof msg.content === "string") return [{
			kind: "assistant",
			text: sanitize(msg.content),
			sourceIndex: msgIndex
		}];
		const blocks = [];
		for (const part of msg.content) if (part.type === "text") blocks.push({
			kind: "assistant",
			text: sanitize(part.text),
			sourceIndex: msgIndex
		});
		else if (part.type === "thinking") blocks.push({
			kind: "thinking",
			text: sanitize(part.thinking),
			redacted: part.redacted ?? false,
			sourceIndex: msgIndex
		});
		else if (part.type === "toolCall") blocks.push({
			kind: "tool_call",
			name: part.name,
			args: part.arguments,
			sourceIndex: msgIndex
		});
		return blocks;
	}
	return [];
};
/**
* Normalize messages to blocks. `sourceIndices`, when provided, supplies the
* session-global `#N` index per input position (see src/core/global-indices.ts).
* A missing entry yields `sourceIndex: undefined`, which downstream renderers
* display as no ref — never a window-relative number. Omitted entirely, the
* legacy positional behavior is preserved.
*/
const normalize = (messages, sourceIndices) => messages.flatMap((msg, i) => normalizeOne(msg, sourceIndices ? sourceIndices[i] : i));
// extensions/blackhole-reopened/src/core/filter-noise.ts
const NOISE_TOOLS = /* @__PURE__ */ new Set([
	"TodoWrite",
	"TodoRead",
	"ToolSearch",
	"WebSearch",
	"AskUser",
	"ExitSpecMode",
	"GenerateDroid"
]);
const NOISE_STRINGS = [
	"Continue from where you left off.",
	"No response requested.",
	"IMPORTANT: TodoWrite was not called yet."
];
const XML_WRAPPER_RE = /<(system-reminder|ide_opened_file|command-message|context-window-usage)[^>]*>[\s\S]*?<\/\1>/g;
/** Return cleaned user text, or null if the block is noise. Cleans once. */
const cleanOrNull = (text) => {
	const trimmed = text.trim();
	if (NOISE_STRINGS.some((s) => trimmed.includes(s))) return null;
	const cleaned = trimmed.replace(XML_WRAPPER_RE, "").trim();
	return cleaned.length > 0 ? cleaned : null;
};
const filterNoise = (blocks) => {
	const out = [];
	for (const b of blocks) {
		if (b.kind === "thinking") continue;
		if (b.kind === "tool_call" && NOISE_TOOLS.has(b.name)) continue;
		if (b.kind === "tool_result" && NOISE_TOOLS.has(b.name)) continue;
		if (b.kind === "user") {
			const cleaned = cleanOrNull(b.text);
			if (!cleaned) continue;
			out.push({
				...b,
				text: cleaned
			});
			continue;
		}
		out.push(b);
	}
	return out;
};
// extensions/blackhole-reopened/src/core/skill-collapse.ts
/** Shared skill-tag collapse utilities */
const SKILL_TAG_RE = /^-?\s*<skill\s+name="([^"]+)"/;
const SKILL_CLOSE_RE = /^-?\s*<\/skill>/;
/** Collapse skill tags in an array of lines — dedup by name, drop all content inside block */
const collapseSkillLines = (lines) => {
	const result = [];
	const seenSkills = /* @__PURE__ */ new Set();
	let insideSkill = false;
	for (const line of lines) {
		const skillMatch = line.match(SKILL_TAG_RE);
		if (skillMatch) {
			insideSkill = true;
			const name = skillMatch[1];
			if (!seenSkills.has(name)) {
				seenSkills.add(name);
				result.push(`[skill: ${name}]`);
			}
			continue;
		}
		if (insideSkill) {
			if (SKILL_CLOSE_RE.test(line)) insideSkill = false;
			continue;
		}
		result.push(line);
	}
	return result;
};
/** Collapse <skill name="X" ...>...</skill> blocks in raw text */
const SKILL_BLOCK_RE = /<skill\s+name="([^"]+)"[^>]*>[\s\S]*?(?:<\/skill>|$)/g;
const collapseSkillText = (text) => text.replace(SKILL_BLOCK_RE, (_, name) => `[skill: ${name}]`);
// extensions/blackhole-reopened/src/extract/goals.ts
const SCOPE_CHANGE_RE = /\b(instead|actually|change of plan|forget that|new task|switch to|now I want|pivot|let'?s do|stop .* and)\b/i;
const TASK_RE = /\b(fix|implement|add|create|build|refactor|debug|investigate|update|remove|delete|migrate|deploy|test|write|set up)\b/i;
const NOISE_SHORT_RE = /^(ok|yes|no|sure|yeah|yep|go|hi|hey|thx|thanks|ok\b.*|y|n|k)\s*[.!?]*$/i;
const NON_GOAL_RE = /^\s*[[│├└─╭╰]|```|^\s*(=[A-Z]+\(|function |const |let |var |import |export |class )|^(https?:|file:|\/[A-Za-z])|\\n|^\s*For each\b|\bin full\b[^\n]*\b(comments|issue|issues|PRs?|linked)\b/;
const TEMPLATE_SIGNAL_RE = /^\s*(For each\b|Do NOT implement\b|Analyze and propose\b|If Task\/context\b|Output:\s*$)/i;
const truncateAtTemplate = (lines) => {
	const idx = lines.findIndex((l) => TEMPLATE_SIGNAL_RE.test(l));
	return idx >= 0 ? lines.slice(0, idx) : lines;
};
const stripLeadingBullet = (line) => line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "").trim();
const MAX_GOAL_CHARS = 200;
const isSubstantiveGoal = (text) => {
	const t = text.trim();
	if (t.length <= 5) return false;
	if (t.length > MAX_GOAL_CHARS) return false;
	if (NOISE_SHORT_RE.test(t)) return false;
	if (NON_GOAL_RE.test(t)) return false;
	return true;
};
const FIRST_MSG_CLIP = 200;
const indexSuffix = (sourceIndex) => sourceIndex != null ? ` (#${sourceIndex})` : "";
const LEADING_CHARS = 200;
const extractGoals = (blocks) => {
	const goals = [];
	let latestScopeChange = null;
	let latestScopeIndex;
	let scopeMarkerIndex = -1;
	for (const b of blocks) {
		if (b.kind !== "user") continue;
		const rawLines = nonEmptyLines(b.text);
		const truncated = truncateAtTemplate(rawLines);
		const lines = collapseSkillLines(truncated.filter(isSubstantiveGoal)).map(stripLeadingBullet).filter((l) => l.length > 5);
		if (lines.length === 0) continue;
		if (goals.length === 0) {
			goals.push(...lines.slice(0, 6).map((l) => clip(l, FIRST_MSG_CLIP) + indexSuffix(b.sourceIndex)));
			continue;
		}
		const leading = b.text.slice(0, LEADING_CHARS);
		if (SCOPE_CHANGE_RE.test(leading)) {
			latestScopeChange = lines.slice(0, 3).map((l) => clip(l, MAX_GOAL_CHARS));
			latestScopeIndex = b.sourceIndex;
		} else if (TASK_RE.test(leading) && lines[0].length > 15) {
			latestScopeChange = lines.slice(0, 2).map((l) => clip(l, MAX_GOAL_CHARS));
			latestScopeIndex = b.sourceIndex;
		}
	}
	if (latestScopeChange && latestScopeChange.length > 0) {
		scopeMarkerIndex = goals.length;
		goals.push("[Scope change]" + indexSuffix(latestScopeIndex));
		for (const line of latestScopeChange) goals.push(line + indexSuffix(latestScopeIndex));
	}
	if ((scopeMarkerIndex >= 0 ? goals.length - 1 : goals.length) <= 8) return goals;
	if (scopeMarkerIndex < 0) return goals.slice(0, 8);
	const tail = goals.slice(scopeMarkerIndex);
	const head = goals.slice(0, scopeMarkerIndex);
	const tailGoalCount = tail.length - 1;
	return [...head.slice(Math.max(0, head.length - (8 - tailGoalCount))), ...tail];
};
/** Normalize Windows separators to `/` and collapse redundant slashes. */
function normalizeSep(p) {
	return p.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
}
/** Last path component (basename). */
function basename(p) {
	const norm = normalizeSep(p);
	const idx = norm.lastIndexOf("/");
	return idx === -1 ? norm : norm.slice(idx + 1);
}
/** True when the path is absolute (POSIX `/x` or Windows drive `C:/x`). */
function isAbsolute(p) {
	const norm = normalizeSep(p);
	return norm.startsWith("/") || /^[A-Za-z]:\//.test(norm);
}
/**
* Resolve `target` against `base` (a directory). Relative targets join onto
* base; absolute targets win. Handles `.` and `..` segments.
*/
function resolve(base, target) {
	const t = normalizeSep(target);
	if (isAbsolute(t)) return normalizePath(t);
	return normalizePath(normalizeSep(`${normalizeSep(base)}/${t}`));
}
/** Collapse `.` and `..` segments (no symlink resolution — pure string math). */
function normalizePath(p) {
	const norm = normalizeSep(p);
	const isAbs = norm.startsWith("/") || /^[A-Za-z]:\//.test(norm);
	const prefix = /^[A-Za-z]:\//.test(norm) ? norm.slice(0, 2) : isAbs ? "/" : "";
	const body = prefix === "/" ? norm.slice(1) : /^[A-Za-z]:\//.test(norm) ? norm.slice(3) : norm;
	const parts = [];
	for (const seg of body.split("/")) {
		if (seg === "" || seg === ".") continue;
		if (seg === "..") {
			if (parts.length > 0 && parts[parts.length - 1] !== "..") parts.pop();
			else if (!isAbs) parts.push("..");
			continue;
		}
		parts.push(seg);
	}
	const joinedBody = parts.join("/");
	if (prefix === "/") return `/${joinedBody}`;
	if (prefix) return `${prefix}/${joinedBody}`;
	return joinedBody || ".";
}
/**
* Relative path from `from` (a directory) to `to`, or `to` unchanged when it
* escapes above `from`. Mirrors node:path.relative for the compaction use
* (relativizing tool file paths against cwd).
*/
function relative(from, to) {
	const fromNorm = normalizePath(normalizeSep(from));
	const toNorm = normalizePath(normalizeSep(to));
	const fromParts = fromNorm === "/" ? [] : fromNorm.split("/").filter(Boolean);
	const toParts = toNorm === "/" ? [] : toNorm.split("/").filter(Boolean);
	let i = 0;
	while (i < fromParts.length && i < toParts.length && fromParts[i] === toParts[i]) i++;
	const ups = fromParts.length - i;
	return [...Array(ups).fill(".."), ...toParts.slice(i)].join("/");
}
// extensions/blackhole-reopened/src/extract/files.ts
const FILE_READ_TOOLS = /* @__PURE__ */ new Set([
	"Read",
	"read_file",
	"View",
	"read",
	"view"
]);
const FILE_WRITE_TOOLS = /* @__PURE__ */ new Set([
	"Edit",
	"Write",
	"edit",
	"write",
	"edit_file",
	"write_file",
	"MultiEdit"
]);
const FILE_CREATE_TOOLS = /* @__PURE__ */ new Set();
/**
* Display form of a canonical absolute path: relative to the session cwd
* when inside it (`/repo/src/a.ts` → `src/a.ts`), absolute otherwise
* (`/tmp/up.ts` stays absolute). Forward slashes on all platforms so the
* summary reads the same on macOS, Linux, and Windows (drive-relative
* paths that escape the cwd fall back to absolute).
*/
const displayPath = (abs, cwd) => {
	if (cwd) {
		const rel = relative(cwd, abs);
		if (rel && rel !== ".." && !rel.startsWith(`../`) && !isAbsolute(rel)) return rel.split("/").join("/");
	}
	return abs;
};
const isOutsideCwd = (display) => display.startsWith("/") || /^[A-Za-z]:\//.test(display);
/**
* Rank in-cwd files before outside-cwd ones (scratch `/tmp` redirect
* targets, system paths). Stable within each group — recency order from
* the touch collector is preserved.
*/
const rankByCwd = (set) => new Set([...set].filter((p) => !isOutsideCwd(p)).concat([...set].filter(isOutsideCwd)));
/**
* Path cleanup ported from pi-files-touched (sanitizeReference/stripLineSuffix).
* Tool args carry raw strings: surrounding quotes/brackets, trailing
* punctuation, and editor line suffixes (`a.ts:10`, `a.ts:10-40`, `a.ts#L10`).
* Without stripping, `src/a.ts:10-40` and `/repo/src/a.ts` coexist as phantom
* duplicates that defeat display trimming and cross-compaction dedup.
*/
const sanitizeReference = (raw) => {
	let value = raw.trim();
	if (!value) return value;
	const first = value.charCodeAt(0);
	const last = value.charCodeAt(value.length - 1);
	if (first === 34 || first === 39 || first === 96 || first === 40 || first === 60 || first === 91 || last === 34 || last === 39 || last === 96 || last === 62 || last === 59 || last === 41 || last === 93 || last === 46 || last === 44 || last === 58 || last === 92) {
		value = value.replace(/^["'`(<[]+/, "");
		value = value.replace(/[>"'`,;).\\\]]+$/, "");
		value = value.replace(/[.,;:]+$/, "");
	}
	return value;
};
const stripLineSuffix = (value) => {
	if (!value.includes("#") && !value.includes(":")) return value;
	let result = value.replace(/#L\d+(C\d+)?$/i, "");
	const lastSeparator = Math.max(result.lastIndexOf("/"), result.lastIndexOf("\\"));
	const segmentStart = lastSeparator >= 0 ? lastSeparator + 1 : 0;
	const segment = result.slice(segmentStart);
	const colonIndex = segment.indexOf(":");
	if (colonIndex >= 0 && /\d/.test(segment[colonIndex + 1] ?? "")) {
		result = result.slice(0, segmentStart + colonIndex);
		return result;
	}
	const lastColon = result.lastIndexOf(":");
	if (lastColon > lastSeparator) {
		const suffix = result.slice(lastColon + 1);
		if (/^\d+(?::\d+)?$/.test(suffix)) result = result.slice(0, lastColon);
	}
	return result;
};
const stripReadSliceSuffix$1 = (p) => p.replace(/:(\d+)-(\d+)$/, "");
/**
* Merge session-touched file attribution (see file-touch.ts) into the
* activity sets. Files whose most recent operation was a delete (or that were
* moved away) are dropped entirely — scratch scripts created and deleted
* mid-session should not surface in [Files And Changes].
*/
const seedFromTouched = (act, touched) => {
	for (const t of touched) {
		if (t.lastOperation === "delete") continue;
		const ops = t.operations;
		if (ops.has("write") || ops.has("edit") || ops.has("move")) act.modified.add(t.path);
		else if (ops.has("read")) act.read.add(t.path);
	}
};
const toLookupPath = (p, cwd) => {
	const cleaned = stripLineSuffix(sanitizeReference(stripReadSliceSuffix$1(p)));
	const slashed = cleaned.replace(/\\/g, "/");
	return slashed.startsWith("/") || /^[A-Za-z]:\//.test(slashed) ? slashed : cwd ? resolve(cwd, cleaned).replace(/\\/g, "/") : cleaned;
};
const extractFiles = (blocks, fileOps, touched = [], gitTags, cwd) => {
	const canon = (p) => toLookupPath(p, cwd);
	const act = {
		read: /* @__PURE__ */ new Set(),
		modified: /* @__PURE__ */ new Set(),
		created: /* @__PURE__ */ new Set()
	};
	seedFromTouched(act, touched);
	for (const p of fileOps?.readFiles ?? []) act.read.add(canon(p));
	for (const p of fileOps?.modifiedFiles ?? []) act.modified.add(canon(p));
	for (const p of fileOps?.createdFiles ?? []) act.created.add(canon(p));
	for (const b of blocks) {
		if (b.kind !== "tool_call") continue;
		const p = extractPath(b.args);
		if (!p) continue;
		const c = canon(p);
		if (FILE_READ_TOOLS.has(b.name)) act.read.add(c);
		if (FILE_WRITE_TOOLS.has(b.name)) act.modified.add(c);
		if (FILE_CREATE_TOOLS.has(b.name)) act.created.add(c);
	}
	if (gitTags) {
		for (const p of act.modified) if (gitTags.get(toLookupPath(p, cwd)) === "new") {
			act.modified.delete(p);
			act.created.add(p);
		}
	}
	for (const p of act.modified) act.read.delete(p);
	if (gitTags) {
		const annotations = /* @__PURE__ */ new Map();
		const collect = (set, allowNew) => {
			for (const p of set) {
				const tag = gitTags.get(toLookupPath(p, cwd));
				if (!tag || tag === "new" && !allowNew) continue;
				annotations.set(displayPath(p, cwd), tag);
			}
		};
		collect(act.modified, true);
		collect(act.created, true);
		collect(act.read, false);
		if (annotations.size > 0) act.gitTags = annotations;
	}
	act.read = rankByCwd(new Set([...act.read].map((p) => displayPath(p, cwd))));
	act.modified = rankByCwd(new Set([...act.modified].map((p) => displayPath(p, cwd))));
	act.created = rankByCwd(new Set([...act.created].map((p) => displayPath(p, cwd))));
	return act;
};
/**
* Render one file category as a single section item: a `Name (n):` header
* followed by one path per line (indented so merge parser recognizes them
* as continuation lines). One entry per line (instead of a wrapped
* comma-joined bullet) keeps long paths scannable and never splits a path
* mid-word at the wrap width. Entries carry trailing commas so the list
* still parses after `sectionOf` rejoins continuation lines during
* cross-compaction merge.
*/
const formatFileList = (category, paths, limit, total) => {
	const shown = paths.slice(0, limit);
	const count = total ?? paths.length;
	const lines = [`${category} (${count}):`, ...shown.map((p) => `  ${p},`)];
	if (count > shown.length) lines.push(`  (+${count - shown.length} more)`);
	return lines.join("\n");
};
// extensions/blackhole-reopened/src/extract/file-touch.ts
/**
* File-touch attribution — which files did the agent actually mutate in this session?
*
* Ported from k0valik/pi-files-touched (files-touched-core.ts), adapted to
* blackhole's pipeline:
*  - operates on `Message[]` (pi-ai) instead of SessionEntry[], so it runs on
*    the raw pre-conversion messages already available at compaction time;
*  - the bash shell tokenizer/parser, rp/rp_exec parsing, no-op edit
*    suppression, move redirects and path normalization are kept verbatim;
*  - anchor-based edit tools (pi-hashline-edit-pro `replace`/`insert`) carry no
*    path in their arguments — the resolved path is recovered from the tool
*    result text ("Successfully replaced in <path>.", "Successfully wrote N
*    bytes to <path>.");
*  - no git-root/display machinery: callers get canonical paths and use their
*    own display trimming (see src/extract/files.ts longestCommonDirPrefix).
*
* Runs only during compaction (via buildSections), never per tool call.
*/
function uniqStrings(values) {
	const seen = /* @__PURE__ */ new Set();
	const out = [];
	for (const value of values) {
		const trimmed = value.trim();
		if (!trimmed || seen.has(trimmed)) continue;
		seen.add(trimmed);
		out.push(trimmed);
	}
	return out;
}
function normalizePathSeparators(value) {
	return value.replace(/\\/g, "/");
}
function normalizeSegments(value) {
	if (value === null || value === void 0) return "";
	const normalized = normalizePathSeparators(value);
	const segments = [];
	for (const segment of normalized.split("/")) {
		if (!segment || segment === ".") continue;
		if (segment === "..") {
			if (segments.length > 0 && segments[segments.length - 1] !== "..") {
				segments.pop();
				continue;
			}
		}
		segments.push(segment);
	}
	return segments.join("/");
}
function normalizeRelativePath(value) {
	return normalizeSegments(value.trim());
}
function normalizeAbsolutePath(value) {
	const normalized = normalizePathSeparators(value.trim());
	const windowsMatch = normalized.match(/^([A-Za-z]:)(?:\/(.*))?$/);
	if (windowsMatch) {
		const segments = normalizeSegments(windowsMatch[2] || "");
		return segments ? `${windowsMatch[1]}/${segments}` : `${windowsMatch[1]}/`;
	}
	const segments = normalizeSegments(normalized);
	return segments ? `/${segments}` : "/";
}
function isAbsolutePath(value) {
	const normalized = normalizePathSeparators(value.trim());
	return normalized.startsWith("/") || /^[A-Za-z]:\//.test(normalized);
}
function stripReadSliceSuffix(value) {
	return value.replace(/:(\d+)-(\d+)$/, "");
}
function firstDefinedString(...values) {
	for (const value of values) if (typeof value === "string" && value.length > 0) return value;
	return null;
}
function parseRootPrefixedPath(value) {
	const normalized = normalizePathSeparators(value.trim());
	if (!normalized || isAbsolutePath(normalized)) return null;
	const match = normalized.match(/^([^/:]+):(.*)$/);
	if (!match) return null;
	const root = match[1];
	if (/^[A-Za-z]$/.test(root)) return null;
	const relativePath = normalizeRelativePath(match[2]);
	if (!relativePath) return null;
	return {
		root,
		relativePath
	};
}
function splitPathSegments(value) {
	return normalizePathSeparators(value).split("/").filter(Boolean);
}
function deriveRootFromAbsoluteAndRelative(absPath, relativePath) {
	const absSegments = splitPathSegments(normalizeAbsolutePath(absPath));
	const relSegments = splitPathSegments(normalizeRelativePath(relativePath));
	if (relSegments.length === 0 || absSegments.length <= relSegments.length) return null;
	for (let index = 1; index <= relSegments.length; index += 1) if (absSegments[absSegments.length - index] !== relSegments[relSegments.length - index]) return null;
	const derivedSegments = absSegments.slice(0, absSegments.length - relSegments.length);
	const firstSegment = derivedSegments[0] || "";
	if (/^[A-Za-z]:$/.test(firstSegment)) return derivedSegments.join("/");
	return `/${derivedSegments.join("/")}`;
}
function inferRootMappings(paths) {
	const absolutePaths = uniqStrings(paths.filter((value) => isAbsolutePath(value)).map((value) => normalizeAbsolutePath(value)));
	const rootRefs = paths.map((value) => parseRootPrefixedPath(value)).filter((value) => Boolean(value));
	const scoresByRoot = /* @__PURE__ */ new Map();
	for (const ref of rootRefs) {
		const rootScores = scoresByRoot.get(ref.root) ?? /* @__PURE__ */ new Map();
		for (const absolutePath of absolutePaths) {
			const candidateRoot = deriveRootFromAbsoluteAndRelative(absolutePath, ref.relativePath);
			if (!candidateRoot) continue;
			const bonus = basename(candidateRoot) === ref.root ? 2 : 1;
			rootScores.set(candidateRoot, (rootScores.get(candidateRoot) ?? 0) + bonus);
		}
		scoresByRoot.set(ref.root, rootScores);
	}
	const out = /* @__PURE__ */ new Map();
	for (const [root, scores] of scoresByRoot) {
		const ranked = [...scores.entries()].sort((left, right) => right[1] - left[1]);
		if (ranked.length === 0) continue;
		if (ranked.length > 1 && ranked[0][1] === ranked[1][1]) continue;
		out.set(root, ranked[0][0]);
	}
	return out;
}
function getCurrentRootInfo(cwd) {
	if (!cwd || !isAbsolutePath(cwd)) return null;
	const absolutePath = normalizeAbsolutePath(cwd);
	return {
		absolutePath,
		name: basename(absolutePath)
	};
}
function buildRootMappings(paths, currentRoot) {
	const mappings = inferRootMappings(paths);
	if (currentRoot) mappings.set(currentRoot.name, currentRoot.absolutePath);
	return mappings;
}
function isWithinPath(filePath, rootPath) {
	return filePath === rootPath || filePath.startsWith(`${rootPath}/`);
}
function findRootForAbsolutePath(absolutePath, rootMappings) {
	const normalizedAbsolutePath = normalizeAbsolutePath(absolutePath);
	let bestMatch = null;
	for (const [root, rootPath] of rootMappings) {
		if (!isWithinPath(normalizedAbsolutePath, rootPath) || normalizedAbsolutePath === rootPath) continue;
		const relativePath = normalizedAbsolutePath.slice(rootPath.length + 1);
		if (!relativePath) continue;
		if (!bestMatch || rootPath.length > bestMatch.rootPathLength) bestMatch = {
			root,
			relativePath,
			rootPathLength: rootPath.length
		};
	}
	return bestMatch ? {
		root: bestMatch.root,
		relativePath: bestMatch.relativePath
	} : null;
}
function normalizeTrackedPath(pathValue, rootMappings, currentRoot, sortedRootKeys) {
	const strippedPath = stripReadSliceSuffix(pathValue.trim());
	if (!strippedPath) return "";
	const rootPrefixed = parseRootPrefixedPath(strippedPath);
	if (rootPrefixed) return `${rootPrefixed.root}:${rootPrefixed.relativePath}`;
	if (isAbsolutePath(strippedPath)) {
		const rooted = findRootForAbsolutePath(strippedPath, rootMappings);
		return rooted ? `${rooted.root}:${rooted.relativePath}` : normalizeAbsolutePath(strippedPath);
	}
	let relativePath = strippedPath;
	if (currentRoot && (relativePath === currentRoot.name || relativePath.startsWith(`${currentRoot.name}/`))) relativePath = relativePath === currentRoot.name ? "" : relativePath.slice(currentRoot.name.length + 1);
	const normalizedRelativePath = normalizeRelativePath(relativePath);
	if (!normalizedRelativePath) return currentRoot?.absolutePath ?? "";
	const rootedRelative = (sortedRootKeys ?? [...rootMappings.keys()].sort((left, right) => right.length - left.length)).find((root) => normalizedRelativePath.startsWith(`${root}/`));
	if (rootedRelative) return `${rootedRelative}:${normalizedRelativePath.slice(rootedRelative.length + 1)}`;
	return currentRoot ? `${currentRoot.name}:${normalizedRelativePath}` : normalizedRelativePath;
}
function resolveCanonicalPath(canonicalPath, rootMappings, currentRoot) {
	if (!canonicalPath) return canonicalPath;
	if (isAbsolutePath(canonicalPath)) return normalizeAbsolutePath(canonicalPath);
	const rootPrefixed = parseRootPrefixedPath(canonicalPath);
	if (rootPrefixed) {
		const rootPath = rootMappings.get(rootPrefixed.root) ?? (currentRoot?.name === rootPrefixed.root ? currentRoot.absolutePath : null);
		if (!rootPath) return canonicalPath;
		return `${rootPath}/${rootPrefixed.relativePath}`;
	}
	const normalizedRelativePath = normalizeRelativePath(canonicalPath);
	if (!normalizedRelativePath) return currentRoot?.absolutePath ?? canonicalPath;
	return currentRoot ? `${currentRoot.absolutePath}/${normalizedRelativePath}` : normalizedRelativePath;
}
function resolveMoveRedirect(pathValue, redirects) {
	let current = pathValue;
	const seen = /* @__PURE__ */ new Set();
	while (redirects.has(current) && !seen.has(current)) {
		seen.add(current);
		current = redirects.get(current) ?? current;
	}
	return current;
}
function extractJsonObject(text, prefix) {
	const trimmed = text.trim();
	if (!trimmed.startsWith(prefix)) return null;
	const jsonText = trimmed.slice(prefix.length).trim();
	if (!jsonText.startsWith("{")) return null;
	try {
		const parsed = JSON.parse(jsonText);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
	} catch {
		return null;
	}
}
/** Like extractJsonObject but searches for the prefix anywhere in the text. */
function extractJsonObjectAnywhere(text, prefix) {
	const idx = text.indexOf(prefix);
	if (idx === -1) return null;
	const after = text.slice(idx + prefix.length).trim();
	if (!after.startsWith("{")) return null;
	try {
		const parsed = JSON.parse(after);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
	} catch {
		return null;
	}
}
function extractFileActionsFromJson(args) {
	const action = typeof args.action === "string" ? args.action : "";
	const targetPath = typeof args.path === "string" ? args.path : null;
	const newPath = typeof args.new_path === "string" ? args.new_path : null;
	if (action === "create" && targetPath) return {
		kind: "touch",
		path: targetPath,
		operation: "write"
	};
	if (action === "delete" && targetPath) return {
		kind: "touch",
		path: targetPath,
		operation: "delete"
	};
	if (action === "move" && targetPath && newPath) return {
		kind: "move",
		from: targetPath,
		to: newPath
	};
	return null;
}
function actionAlreadyCaptured(existing, action) {
	for (const a of existing) {
		if (a.kind !== action.kind) continue;
		if (a.kind === "move" && action.kind === "move") {
			if (a.from === action.from && a.to === action.to) return true;
		} else if (a.kind === "touch" && action.kind === "touch") {
			if (a.path === action.path && a.operation === action.operation) return true;
		}
	}
	return false;
}
function extractCliNamedArg(cmd, key) {
	const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return firstDefinedString(...cmd.match(new RegExp(`(?:^|\\s)${escapedKey}=(?:"([^"]+)"|'([^']+)'|(\\S+))`))?.slice(1) ?? []);
}
function commandStartsWith(cmd, name) {
	const trimmed = cmd.trim();
	return trimmed === name || trimmed.startsWith(`${name} `);
}
function extractReadPathFromCliCommand(cmd) {
	const readFileMatch = cmd.match(/(?:^|\s)read_file\s+.*?\bpath=(?:"([^"]+)"|'([^']+)'|(\S+))/);
	if (readFileMatch) return stripReadSliceSuffix(firstDefinedString(...readFileMatch.slice(1)) ?? "");
	const simpleReadMatch = cmd.match(/^(?:read|cat)\s+(?:"([^"]+)"|'([^']+)'|(\S+))/);
	if (simpleReadMatch) return stripReadSliceSuffix(firstDefinedString(...simpleReadMatch.slice(1)) ?? "");
	return null;
}
function tokenizeShellCommand(cmd) {
	const tokens = [];
	let current = "";
	let quote = null;
	let escaped = false;
	const flush = () => {
		if (current) {
			tokens.push(current);
			current = "";
		}
	};
	for (let index = 0; index < cmd.length; index += 1) {
		const char = cmd[index];
		const next = cmd[index + 1] ?? "";
		if (escaped) {
			current += char;
			escaped = false;
			continue;
		}
		if (quote) {
			if (quote === "\"" && char === "\\") {
				escaped = true;
				continue;
			}
			if (char === quote) {
				quote = null;
				continue;
			}
			current += char;
			continue;
		}
		if (char === "\\") {
			escaped = true;
			continue;
		}
		if (char === "\"" || char === "'") {
			quote = char;
			continue;
		}
		if (char === "\r" || char === "\n") {
			flush();
			tokens.push(";");
			if (char === "\r" && next === "\n") index += 1;
			continue;
		}
		if (/\s/.test(char)) {
			flush();
			continue;
		}
		if (char === ";") {
			flush();
			tokens.push(char);
			continue;
		}
		if ((char === "&" || char === "|") && next === char) {
			flush();
			tokens.push(char + next);
			index += 1;
			continue;
		}
		if (char === "&" || char === "|") {
			flush();
			tokens.push(char);
			continue;
		}
		current += char;
	}
	flush();
	return tokens;
}
function splitShellCommands(cmd) {
	const commands = [];
	let current = [];
	for (const token of tokenizeShellCommand(cmd)) {
		if (token === ";" || token === "&&" || token === "||" || token === "|" || token === "&") {
			if (current.length > 0) {
				commands.push(current);
				current = [];
			}
			continue;
		}
		current.push(token);
	}
	if (current.length > 0) commands.push(current);
	return commands;
}
function stripShellCommandWrappers(tokens) {
	let current = [...tokens];
	while (current.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=.*/.test(current[0])) current = current.slice(1);
	for (const wrapper of [
		"command",
		"env",
		"noglob",
		"sudo"
	]) {
		if (current[0] !== wrapper) continue;
		current = current.slice(1);
		while (current.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=.*/.test(current[0])) current = current.slice(1);
	}
	return current;
}
function extractShellOperands(tokens) {
	const operands = [];
	let allowFlags = true;
	for (const token of tokens) {
		if (allowFlags && token === "--") {
			allowFlags = false;
			continue;
		}
		if (allowFlags && token.startsWith("-")) continue;
		operands.push(token);
	}
	return operands;
}
function extractHeadTailReadOperands(tokens) {
	const operands = [];
	let allowFlags = true;
	let skipNextOptionValue = false;
	for (const token of tokens) {
		if (skipNextOptionValue) {
			skipNextOptionValue = false;
			continue;
		}
		if (allowFlags && token === "--") {
			allowFlags = false;
			continue;
		}
		if (allowFlags && (token === "-n" || token === "-c" || token === "--lines" || token === "--bytes")) {
			skipNextOptionValue = true;
			continue;
		}
		if (allowFlags && (token.startsWith("-") || /^[+]\d+[bcflkm]?$/.test(token))) continue;
		operands.push(token);
	}
	return operands;
}
function isIgnoredRedirectTarget(value) {
	return value === "/dev/null" || value === "/dev/stderr" || value === "/dev/stdout";
}
function isLiteralShellPathOperand(value) {
	return !/[`$]/.test(value) && !value.startsWith("<(") && !value.startsWith(">(");
}
function pushShellTouch(actions, pathValue, operation) {
	if (isLiteralShellPathOperand(pathValue)) actions.push({
		kind: "touch",
		path: pathValue,
		operation
	});
}
function pushShellMove(actions, from, to) {
	if (isLiteralShellPathOperand(from) && isLiteralShellPathOperand(to)) actions.push({
		kind: "move",
		from,
		to
	});
}
function extractRedirectWriteTargets(tokens, actions) {
	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i];
		if (token === ">" || token === ">>" || token === "2>" || token === "2>>") {
			if (i + 1 < tokens.length && !isIgnoredRedirectTarget(tokens[i + 1])) {
				if (tokens[i + 1] === "|") {
					if (i + 2 < tokens.length && !isIgnoredRedirectTarget(tokens[i + 2])) pushShellTouch(actions, tokens[i + 2], "write");
					i += 2;
				} else {
					pushShellTouch(actions, tokens[i + 1], "write");
					i += 1;
				}
			} else i += 1;
			continue;
		}
		if ((token.startsWith(">>") || token.startsWith("2>>")) && token.length > (token.startsWith("2") ? 3 : 2)) {
			const target = token.slice(token.startsWith("2") ? 3 : 2);
			if (!isIgnoredRedirectTarget(target)) pushShellTouch(actions, target, "write");
			continue;
		}
		if ((token.startsWith(">") || token.startsWith("2>")) && token.length > (token.startsWith("2") ? 2 : 1)) {
			const target = token.slice(token.startsWith("2") ? 2 : 1);
			if (!isIgnoredRedirectTarget(target)) pushShellTouch(actions, target, "write");
			continue;
		}
	}
}
function looksLikeSedExpression(value) {
	return /^[sy]([^A-Za-z0-9\s]).*?\1.*?\1/.test(value) || /^\/.+\//.test(value) || /^\d+[,\d]*[acdipqs]?$/.test(value);
}
function stripRedirectTokens(tokens) {
	const result = [];
	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i];
		if (token === ">" || token === ">>" || token === "2>" || token === "2>>" || token === ">|" || token === "<") {
			i += 1;
			continue;
		}
		if (token === "<<" || token === "<<-" || token === "<<~") {
			i += 1;
			continue;
		}
		if (token.startsWith(">>") || token.startsWith(">") || token.startsWith("2>>") || token.startsWith("2>") || token.startsWith("<<") || token.startsWith("<")) continue;
		result.push(token);
	}
	return result;
}
function stripHeredocBodies$1(cmd) {
	const lines = cmd.split("\n");
	const result = [];
	let terminator = null;
	let justClosedHeredoc = false;
	for (const line of lines) {
		if (terminator !== null) {
			if (line.trim() === terminator) {
				terminator = null;
				justClosedHeredoc = true;
			}
			continue;
		}
		const match = line.match(/<<-?\s*(?:['"]([\w]+)['"]|([\w]+))/);
		if (match) terminator = match.at(1) ?? match.at(2) ?? null;
		if (justClosedHeredoc) {
			result.push("; " + line);
			justClosedHeredoc = false;
		} else result.push(line);
	}
	return result.join("\n");
}
function parseBashActions(cmd) {
	const actions = [];
	for (const tokens of splitShellCommands(stripHeredocBodies$1(cmd))) {
		extractRedirectWriteTargets(tokens, actions);
		const command = stripShellCommandWrappers(stripRedirectTokens(tokens));
		if (command.length === 0) continue;
		if (command[0] === "git" && command[1] === "mv") {
			const operands = extractShellOperands(command.slice(2));
			if (operands.length === 2) pushShellMove(actions, operands[0], operands[1]);
			continue;
		}
		if (command[0] === "git" && command[1] === "rm") {
			for (const operand of extractShellOperands(command.slice(2))) pushShellTouch(actions, operand, "delete");
			continue;
		}
		if (command[0] === "mv") {
			const operands = extractShellOperands(command.slice(1));
			if (operands.length === 2) pushShellMove(actions, operands[0], operands[1]);
			continue;
		}
		if (command[0] === "rm" || command[0] === "trash" || command[0] === "trash-put" || command[0] === "unlink") {
			for (const operand of extractShellOperands(command.slice(1))) pushShellTouch(actions, operand, "delete");
			continue;
		}
		if (command[0] === "sed") {
			if (command.some((t) => /^-[a-z]*i/.test(t))) {
				const hasExplicitExpr = command.some((t) => t === "-e" || t === "-f");
				const operands = extractShellOperands(command.slice(1));
				const fileOperands = hasExplicitExpr ? operands : operands.slice(1);
				for (const operand of fileOperands) if (!looksLikeSedExpression(operand)) pushShellTouch(actions, operand, "edit");
			}
			continue;
		}
		if (command[0] === "cp" || command[0] === "rsync") {
			const operands = extractShellOperands(command.slice(1));
			if (operands.length >= 2) pushShellTouch(actions, operands[operands.length - 1], "write");
			continue;
		}
		if (command[0] === "tee") {
			for (const operand of extractShellOperands(command.slice(1))) pushShellTouch(actions, operand, "write");
			continue;
		}
		if (command[0] === "touch") {
			for (const operand of extractShellOperands(command.slice(1))) pushShellTouch(actions, operand, "write");
			continue;
		}
		if (command[0] === "patch") {
			const operands = extractShellOperands(command.slice(1));
			if (operands.length >= 1) pushShellTouch(actions, operands[0], "edit");
			continue;
		}
		if (command[0] === "curl") {
			for (let i = 1; i < command.length; i++) if ((command[i] === "-o" || command[i] === "--output") && i + 1 < command.length) {
				pushShellTouch(actions, command[i + 1], "write");
				break;
			}
			continue;
		}
		if (command[0] === "wget") {
			for (let i = 1; i < command.length; i++) if ((command[i] === "-O" || command[i] === "--output-document") && i + 1 < command.length) {
				pushShellTouch(actions, command[i + 1], "write");
				break;
			}
			continue;
		}
		if (command[0] === "cat") {
			for (const operand of extractShellOperands(command.slice(1))) pushShellTouch(actions, operand, "read");
			continue;
		}
		if (command[0] === "head" || command[0] === "tail") {
			for (const operand of extractHeadTailReadOperands(command.slice(1))) pushShellTouch(actions, operand, "read");
			continue;
		}
	}
	return actions;
}
function parseRpExecActions(cmd) {
	const normalized = cmd.trim();
	if (!normalized) return [];
	const actions = [];
	const jsonSearches = [
		["call read_file", (args) => typeof args.path === "string" ? {
			kind: "touch",
			path: stripReadSliceSuffix(args.path),
			operation: "read"
		} : null],
		["call apply_edits", (args) => typeof args.path === "string" ? {
			kind: "touch",
			path: args.path,
			operation: "edit"
		} : null],
		["call file_actions", (args) => extractFileActionsFromJson(args)]
	];
	for (const line of normalized.split(/\r?\n/)) {
		const trimmedLine = line.trim();
		if (!trimmedLine) continue;
		for (const [prefix, build] of jsonSearches) {
			const args = extractJsonObject(trimmedLine, prefix);
			if (args) {
				const action = build(args);
				if (action) actions.push(action);
			}
		}
	}
	for (const [prefix, build] of jsonSearches) {
		const args = extractJsonObjectAnywhere(normalized, prefix);
		if (args) {
			const action = build(args);
			if (action && !actionAlreadyCaptured(actions, action)) actions.push(action);
		}
	}
	if (commandStartsWith(normalized, "apply_edits")) {
		const targetPath = extractCliNamedArg(normalized, "path");
		if (targetPath) actions.push({
			kind: "touch",
			path: targetPath,
			operation: "edit"
		});
	}
	if (commandStartsWith(normalized, "file_actions")) {
		const action = extractCliNamedArg(normalized, "action");
		const targetPath = extractCliNamedArg(normalized, "path");
		const newPath = extractCliNamedArg(normalized, "new_path");
		if (action === "create" && targetPath) actions.push({
			kind: "touch",
			path: targetPath,
			operation: "write"
		});
		if (action === "delete" && targetPath) actions.push({
			kind: "touch",
			path: targetPath,
			operation: "delete"
		});
		if (action === "move" && targetPath && newPath) actions.push({
			kind: "move",
			from: targetPath,
			to: newPath
		});
	}
	for (const command of splitShellCommands(normalized)) {
		if (command[0] !== "file") continue;
		if (command[1] === "delete") {
			for (const operand of extractShellOperands(command.slice(2))) actions.push({
				kind: "touch",
				path: operand,
				operation: "delete"
			});
			continue;
		}
		if (command[1] === "move") {
			const operands = extractShellOperands(command.slice(2));
			if (operands.length === 2) actions.push({
				kind: "move",
				from: operands[0],
				to: operands[1]
			});
		}
	}
	const readPath = extractReadPathFromCliCommand(normalized);
	if (readPath) actions.push({
		kind: "touch",
		path: readPath,
		operation: "read"
	});
	return actions;
}
function getTrackedToolActions(name, args) {
	const pathLikeArg = firstDefinedString(args.path, args.file_path, args.filePath, args.file);
	if ((name === "read" || name === "write" || name === "edit") && pathLikeArg) return [{
		kind: "touch",
		path: pathLikeArg,
		operation: name
	}];
	if (name === "rp") {
		const rpCall = typeof args.call === "string" ? args.call : null;
		const rpArgs = args.args && typeof args.args === "object" && !Array.isArray(args.args) ? args.args : null;
		if (!rpCall || !rpArgs) return [];
		if (rpCall === "read_file" && typeof rpArgs.path === "string") return [{
			kind: "touch",
			path: rpArgs.path,
			operation: "read"
		}];
		if (rpCall === "apply_edits" && typeof rpArgs.path === "string") return [{
			kind: "touch",
			path: rpArgs.path,
			operation: "edit"
		}];
		if (rpCall === "file_actions") {
			const action = typeof rpArgs.action === "string" ? rpArgs.action : "";
			if (action === "create" && typeof rpArgs.path === "string") return [{
				kind: "touch",
				path: rpArgs.path,
				operation: "write"
			}];
			if (action === "delete" && typeof rpArgs.path === "string") return [{
				kind: "touch",
				path: rpArgs.path,
				operation: "delete"
			}];
			if (action === "move" && typeof rpArgs.path === "string" && typeof rpArgs.new_path === "string") return [{
				kind: "move",
				from: rpArgs.path,
				to: rpArgs.new_path
			}];
		}
	}
	if (name === "rp_exec") return parseRpExecActions(typeof args.cmd === "string" ? args.cmd : "");
	if (name === "bash") return parseBashActions(typeof args.command === "string" ? args.command : "");
	return [];
}
/**
* Anchor-based edit tools (pi-hashline-edit-pro `replace`/`insert`) carry no
* path in their arguments — the file is resolved from the anchor internally.
* The tool result text is the only place the resolved path appears, in one of
* these shapes (verified against real sessions):
*   "Successfully replaced in /abs/path.ts. Added 1 line(s), removed 1 line(s)."
*   "Successfully replaced 3 block(s) in src/x.ts."
*   "Successfully wrote 18601 bytes to tests/x.ts"
*   "No changes made to src/x.ts."  (handled by the no-op filter)
*/
const RESULT_TOUCH_PATTERNS = [
	{
		re: /\bSuccessfully replaced (?:\d+ block\(s\) )?in (\S+?)(?:\.\s|\.$|\s|$)/,
		op: "edit"
	},
	{
		re: /\bSuccessfully inserted[^\n]*?\bin (\S+?)(?:\.\s|\.$|\s|$)/,
		op: "edit"
	},
	{
		re: /\bSuccessfully wrote (?:\d+ bytes )?to (\S+?)(?:\.\s|\.$|\s|$)/,
		op: "write"
	}
];
/** Mutating-tool name guard so bash/build output can't trigger the fallback. */
const RESULT_FALLBACK_TOOL_RE = /(edit|replace|insert|patch|apply|write|save|update|create|remove|delete)/i;
function extractTouchActionsFromResultText(toolName, text) {
	if (!RESULT_FALLBACK_TOOL_RE.test(toolName)) return [];
	for (const { re, op } of RESULT_TOUCH_PATTERNS) {
		const match = text.match(re);
		if (match?.[1]) return [{
			kind: "touch",
			path: match[1],
			operation: op
		}];
	}
	return [];
}
function extractTextFromContent(content) {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content.map((block) => {
		if (typeof block === "string") return block;
		if (!block || typeof block !== "object") return "";
		return typeof block.text === "string" ? block.text : "";
	}).filter(Boolean).join("\n");
}
function getToolCallId(value) {
	if (!value || typeof value !== "object") return null;
	return firstDefinedString(value.id, value.toolCallId, value.tool_call_id, value.tool_use_id);
}
/**
* No-op edit detection — extended with the real-world pi / hashline result
* shapes ("No changes made to <path>.", "Classification: noop").
*/
const NOOP_EDIT_RE = /applied:\s*0|no changes applied|no changes made|nothing to (?:do|change)|classification:\s*noop/i;
/**
* Collect the files touched (read/written/edited/moved/deleted) across the
* given session messages. Pure — no filesystem access.
*
* `cwd` enables merging of relative and absolute references to the same file.
*/
function collectFilesTouched(messages, cwd) {
	const toolCalls = /* @__PURE__ */ new Map();
	for (const msg of messages) {
		if (msg.role !== "assistant" || !Array.isArray(msg.content)) continue;
		for (const block of msg.content) {
			if (typeof block !== "object" || block.type !== "toolCall") continue;
			const toolCallId = getToolCallId(block);
			const toolName = typeof block.name === "string" ? block.name : "";
			const args = block.arguments;
			const argObject = args && typeof args === "object" && !Array.isArray(args) ? args : {};
			if (!toolCallId || !toolName) continue;
			const actions = getTrackedToolActions(toolName, argObject);
			if (actions.length > 0) toolCalls.set(toolCallId, actions);
		}
	}
	const touches = [];
	const moves = [];
	for (const msg of messages) {
		const role = msg.role;
		if (role === "bashExecution") {
			const bashMsg = msg;
			const actions = parseBashActions(typeof bashMsg.command === "string" ? bashMsg.command : "");
			const timestamp = typeof bashMsg.timestamp === "number" ? bashMsg.timestamp : 0;
			for (const action of actions) if (action.kind === "move") {
				moves.push({
					from: action.from,
					to: action.to
				});
				touches.push({
					path: action.to,
					operation: "move",
					timestamp
				});
			} else touches.push({
				path: action.path,
				operation: action.operation,
				timestamp
			});
			continue;
		}
		if (role !== "toolResult") continue;
		const toolResultMsg = msg;
		if (toolResultMsg.isError) continue;
		const toolCallId = getToolCallId(msg);
		if (!toolCallId) continue;
		let actions = toolCalls.get(toolCallId);
		const toolResultText = extractTextFromContent(msg.content);
		const isNoOpEdit = NOOP_EDIT_RE.test(toolResultText);
		if ((!actions || actions.length === 0) && !isNoOpEdit) actions = extractTouchActionsFromResultText(toolResultMsg.toolName, toolResultText);
		if (!actions || actions.length === 0) continue;
		const timestamp = msg.timestamp ?? 0;
		for (const action of actions) {
			if (action.kind === "move") {
				moves.push({
					from: action.from,
					to: action.to
				});
				touches.push({
					path: action.to,
					operation: "move",
					timestamp
				});
				continue;
			}
			if (isNoOpEdit && action.operation === "edit") continue;
			touches.push({
				path: action.path,
				operation: action.operation,
				timestamp
			});
		}
	}
	const currentRoot = getCurrentRootInfo(cwd);
	const rootMappings = buildRootMappings([...touches.map((touch) => touch.path), ...moves.flatMap((move) => [move.from, move.to])], currentRoot);
	const sortedRootKeys = [...rootMappings.keys()].sort((left, right) => right.length - left.length);
	const redirects = /* @__PURE__ */ new Map();
	for (const move of moves) {
		const fromPath = normalizeTrackedPath(move.from, rootMappings, currentRoot, sortedRootKeys);
		const toPath = normalizeTrackedPath(move.to, rootMappings, currentRoot, sortedRootKeys);
		if (fromPath && toPath && fromPath !== toPath) redirects.set(fromPath, toPath);
	}
	const merged = /* @__PURE__ */ new Map();
	for (const touch of touches) {
		const canonicalPath = resolveMoveRedirect(normalizeTrackedPath(touch.path, rootMappings, currentRoot, sortedRootKeys), redirects);
		if (!canonicalPath) continue;
		const existing = merged.get(canonicalPath);
		if (existing) {
			existing.operations.add(touch.operation);
			if (touch.timestamp >= existing.lastTimestamp) {
				existing.lastTimestamp = touch.timestamp;
				existing.lastOperation = touch.operation;
			}
			continue;
		}
		merged.set(canonicalPath, {
			operations: /* @__PURE__ */ new Set([touch.operation]),
			lastTimestamp: touch.timestamp,
			lastOperation: touch.operation
		});
	}
	return [...merged.entries()].map(([canonicalPath, value]) => {
		return {
			path: resolveCanonicalPath(canonicalPath, rootMappings, currentRoot),
			operations: value.operations,
			lastOperation: value.lastOperation,
			lastTimestamp: value.lastTimestamp
		};
	}).sort((left, right) => right.lastTimestamp - left.lastTimestamp);
}
// extensions/blackhole-reopened/src/extract/preferences.ts
const PREF_PATTERNS = [
	/\bprefer(?:s|red|ring)?\s+\w/i,
	/\bdon'?t want\b/i,
	/\balways (?:use|do|run|prefer|keep|make|format|write|add|set|put|prefix|start|include|append)\b/i,
	/\bnever (?:use|do|run|push|commit|write|ignore|add|set|put|remove|delete|include|deploy)\b/i,
	/\bplease (?:use|avoid|keep|make|don'?t|do not|format|write)\b/i,
	/\b(?:style|format|language|naming)\s*[:=]\s*\S/i,
	/\bstop (?:doing|using|adding|running|writing|committing|pushing)\b/i,
	/\b(?:that's|this is) wrong\b/i,
	/\b(?:revert|undo) (?:that|this|the|it|your)\b/i,
	/不要|不用|别再|回退|错了|停止/,
	/以后|下次|必须|记住(?!了|吧|哦)/
];
const INTERROGATIVE_START_RE = /^(?:what|where|when|who|whom|whose|why|how|which)\b/i;
const CJK_INTERROGATIVE_RE = /为什么|怎么|如何|什么|哪里|哪儿|哪个|哪些|怎样|咋/;
const extractPreferences = (blocks) => {
	const prefs = [];
	const seen = /* @__PURE__ */ new Set();
	for (const b of blocks) {
		if (b.kind !== "user") continue;
		let perBlock = 0;
		for (const line of nonEmptyLines(b.text)) {
			const trimmed = line.trim();
			const minLength = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/.test(trimmed) ? 2 : 5;
			if (!trimmed || trimmed.length < minLength) continue;
			if (trimmed.length > 200) continue;
			const questionText = trimmed.replace(/^[“‘"'「『]+/, "").replace(/[”’"'」』]+$/, "");
			if ((questionText.endsWith("?") || questionText.endsWith("？")) && (INTERROGATIVE_START_RE.test(questionText) || CJK_INTERROGATIVE_RE.test(questionText))) continue;
			if (!PREF_PATTERNS.some((p) => p.test(trimmed))) continue;
			const clipped = clip(trimmed, 200);
			const key = clipped.toLowerCase();
			if (seen.has(key)) continue;
			seen.add(key);
			prefs.push(clipped);
			if (++perBlock >= 1) break;
		}
	}
	return prefs.slice(0, 10);
};
/**
* Remove preferences that duplicate goals (case-insensitive, trimmed).
* Called by `buildSections` so that the two sections do not overlap.
*/
const dedupPreferencesAgainstGoals = (prefs, goals) => {
	const norm = (s) => s.trim().toLowerCase();
	const goalSet = new Set(goals.map(norm));
	return prefs.filter((p) => !goalSet.has(norm(p)));
};
// extensions/blackhole-reopened/src/extract/commits.ts
const HASH_RE = /\b([0-9a-f]{8,12})\b/;
/** git's success line: `[branch ab12cd34] subject text`.
* The bracket head is free-form — first commits print
* `[main (root-commit) ab12cd34] …`, detached HEAD prints
* `[detached HEAD ab12cd34] …`. Scoped to actual git-commit invocations
* by the caller, so the loose prefix cannot misfire elsewhere. */
const OUTPUT_COMMIT_RE = /\[(?:[^\]\n]*\s)?([0-9a-f]{7,12})\]\s+(.+)/;
/** git refused to commit — not a commit artifact even though the command matched. */
const NOTHING_TO_COMMIT_RE = /nothing(?: to commit| added to commit but untracked)|no changes added to commit/;
const firstLineOf = (text) => {
	return (text.split(/\\n|\n/)[0] ?? "").trim();
};
const cleanMessage = (msg) => msg.replace(/\\"/g, "\"").replace(/\\'/g, "'").trim();
/**
* Tokenize a shell command respecting quotes and `\`-newline continuations.
* Quoted segments stay single tokens so `grep "git commit -m 'x'"` cannot
* masquerade as a git invocation. Bare newlines are kept as their own token
* so multi-line scripts split into segments (a `\`-continuation still joins).
*/
const tokenizeCommand = (cmd) => {
	const joined = cmd.replace(/\\\s*\n/g, " ");
	const tokens = [];
	let cur = "";
	let quote;
	for (let i = 0; i < joined.length; i++) {
		const c = joined[i];
		if (quote) {
			if (c === quote) {
				quote = void 0;
				cur += c;
			} else cur += c;
			continue;
		}
		if (c === "\"" || c === "'") {
			quote = c;
			cur += c;
			continue;
		}
		if (c === "\n") {
			if (cur) tokens.push(cur);
			cur = "";
			tokens.push("\n");
			continue;
		}
		if (/\s/.test(c)) {
			if (cur) tokens.push(cur);
			cur = "";
			continue;
		}
		cur += c;
	}
	if (cur) tokens.push(cur);
	return tokens;
};
/**
* Remove heredoc bodies from a command so their contents cannot leak into
* token-based commit detection (e.g. a `cat <<EOF` body that mentions
* `git commit` must not look like a git invocation). Delimiter start lines
* are kept; body lines between them are dropped.
*/
const stripHeredocBodies = (cmd) => {
	const out = [];
	let delim;
	for (const line of cmd.split("\n")) {
		if (delim !== void 0) {
			if (line.trim() === delim) delim = void 0;
			continue;
		}
		const m = line.match(/<<-?\s*(["']?)([A-Za-z_][A-Za-z0-9_]*)\1/);
		if (m) delim = m[2];
		out.push(line);
	}
	return out.join("\n");
};
const SHELL_CONTROL = /* @__PURE__ */ new Set([
	"&&",
	"||",
	";",
	"|",
	"&",
	"\n"
]);
/** Strip one layer of shell quotes from a token — the tokenizer keeps them. */
const unquoteToken = (t) => t.length >= 2 && (t[0] === "\"" && t[t.length - 1] === "\"" || t[0] === "'" && t[t.length - 1] === "'") ? t.slice(1, -1) : t;
/** `--dry-run`/`-n` flag a commit that never happened; quoted forms too. */
const isDryRunToken = (t) => {
	const u = unquoteToken(t);
	return u === "--dry-run" || u === "-n";
};
/** Exec wrappers / VAR=value assignments before the binary don't change the command. */
const EXEC_WRAPPER_RE = /^[A-Za-z_][A-Za-z0-9_]*=/;
const EXEC_WRAPPERS = /* @__PURE__ */ new Set([
	"sudo",
	"env",
	"time",
	"nice",
	"nohup",
	"command",
	"exec"
]);
/** Is the token at `start` (after skipping assignments/wrappers) a git binary? */
const segmentHeadIsGit = (tokens, start) => {
	let k = start;
	while (k < tokens.length) {
		const u = unquoteToken(tokens[k]);
		if (EXEC_WRAPPER_RE.test(u) || EXEC_WRAPPERS.has(u)) {
			k += 1;
			continue;
		}
		break;
	}
	const head = tokens[k];
	if (!head) return false;
	const u = unquoteToken(head);
	return u === "git" || u.endsWith("/git");
};
/** Index where the shell segment containing token `i` starts. */
const segmentStartOf = (tokens, i) => {
	for (let j = i - 1; j >= 0; j--) if (SHELL_CONTROL.has(tokens[j])) return j + 1;
	return 0;
};
/** Does this single-segment token list invoke `git commit` (not --dry-run)? */
const segmentInvokesCommit = (tokens) => {
	for (let i = 0; i < tokens.length; i++) {
		if (tokens[i] !== "commit") continue;
		if (!segmentHeadIsGit(tokens, segmentStartOf(tokens, i))) continue;
		if (tokens.some(isDryRunToken)) continue;
		return true;
	}
	return false;
};
/**
* Token segments of actual `git commit` invocations, one per invocation.
* Token-based: looks for a standalone `commit` token preceded by a `git`
* executable token within the same shell segment, so flag order (`-c`, `-C`,
* `--no-pager`, …) and flag values are irrelevant, and quoted occurrences
* inside other commands don't match.
*/
const commitSegments = (cmd) => {
	const tokens = tokenizeCommand(stripHeredocBodies(cmd));
	const segments = [];
	for (let i = 0; i < tokens.length; i++) {
		if (tokens[i] !== "commit") continue;
		const segEnd = tokens.findIndex((t, k) => k > i && SHELL_CONTROL.has(t));
		const segment = tokens.slice(segmentStartOf(tokens, i), segEnd === -1 ? tokens.length : segEnd);
		if (!segmentHeadIsGit(tokens, segmentStartOf(tokens, i))) continue;
		if (segment.some(isDryRunToken)) continue;
		segments.push(segment);
	}
	return segments;
};
/** Was this command an actual `git commit` invocation? */
const isGitCommitCommand = (cmd) => commitSegments(cmd).length > 0;
/** Extract the subject (first non-comment, non-empty line) from a heredoc body. */
const heredocSubject = (body) => {
	for (const raw of body.split("\n")) {
		const line = raw.trim();
		if (!line) continue;
		if (line.startsWith("#")) continue;
		return line;
	}
};
/**
* Extract the commit message from a `… commit … -F - <<DELIM … DELIM` heredoc
* in the raw command text. Returns undefined when there is no `-F -`/`--file=-`
* heredoc.
*
* Scoped to the commit's own stdin flag: an earlier command in the same bash
* call may use its own heredoc (`cat > notes.md <<'EOF' …`) or even its own
* stdin flag, which must not donate its body as the commit message. Each
* `-F -`/`--file`/`--stdin` flag is accepted only when the shell segment
* ending at it invokes `git commit` — only heredocs starting after such a
* flag belong to this commit.
*/
const STDIN_FLAG_RE = /(?:^|\s)(?:-F|--file)(?:=|\s+)-(?=\s|$)|(?:^|\s)--stdin(?:\s|$)/;
const HEREDOC_RE = /<<-?\s*(["']?)([A-Za-z_][A-Za-z0-9_]*)\1\s*\n([\s\S]*?)\n[ \t]*\2[ \t]*(?:\n|$)/;
const extractHeredocMessage = (cmd) => {
	for (const m of cmd.matchAll(new RegExp(STDIN_FLAG_RE.source, "g"))) {
		const flagIdx = m.index ?? 0;
		const before = stripHeredocBodies(cmd.slice(0, flagIdx));
		const tokens = tokenizeCommand(before);
		let segStart = 0;
		for (let k = 0; k < tokens.length; k++) if (SHELL_CONTROL.has(tokens[k])) segStart = k + 1;
		if (!segmentInvokesCommit(tokens.slice(segStart))) continue;
		const hm = cmd.slice(flagIdx).match(HEREDOC_RE);
		if (!hm) continue;
		return heredocSubject(hm[3]);
	}
};
/**
* Extract the message from a `-m`/`--message` flag, position-independent.
* Scoped to the commit invocation's own token segment: an `-m` belonging to
* a later command (`… && docker run -m 2g img`) or inside a heredoc body must
* not shadow the real message (or invent one for a `-F -` commit).
*/
const extractDashMMessage = (cmd) => {
	for (const segment of commitSegments(cmd)) {
		const text = segment.join(" ");
		const m = text.match(/(?:^|\s)-m\s+(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(\S+))/) ?? text.match(/(?:^|\s)--message(?:=|\s+)(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(\S+))/);
		if (!m) continue;
		const message = firstLineOf(cleanMessage(m[1] ?? m[2] ?? m[3] ?? ""));
		if (message) return message;
	}
};
/** Extract commit hash from git output text (tool_result or bash output). */
const extractHashFromOutput = (text) => {
	const bracket = text.match(/\[(?:[^\]\n]*\s)?([0-9a-f]{7,12})\]/);
	if (bracket) return bracket[1];
	const range = text.match(/\b([0-9a-f]{7,12})\.\.([0-9a-f]{7,12})\b/);
	if (range) return range[2];
	const plain = text.match(HASH_RE);
	if (plain) return plain[1];
};
/** Extract the subject from git's success line `[branch hash] subject`. */
const extractOutputSubject = (output) => {
	const m = output.match(OUTPUT_COMMIT_RE);
	if (!m) return void 0;
	const subject = firstLineOf(m[2]);
	return subject ? {
		hash: m[1],
		subject
	} : void 0;
};
/** Try to recover the commit message from a git commit command + its output. */
const extractFromCommitCommand = (cmd, output) => {
	if (!isGitCommitCommand(cmd)) return {};
	if (NOTHING_TO_COMMIT_RE.test(output)) return { failed: true };
	const dashM = extractDashMMessage(cmd);
	if (dashM) return { message: dashM };
	const heredoc = extractHeredocMessage(cmd);
	if (heredoc) return { message: heredoc };
	const fromOutput = extractOutputSubject(output);
	if (fromOutput) return { message: fromOutput.subject };
	if (extractHashFromOutput(output)) return { message: "(message not captured)" };
	return {};
};
/** Commit info from a command + the output of its execution, if any. */
const tryExtract = (cmd, output) => {
	const { message, failed } = extractFromCommitCommand(cmd, output);
	if (failed || !message) return void 0;
	return {
		hash: extractHashFromOutput(output),
		message
	};
};
/**
* Extract git commits from bash tool calls, bash execution messages,
* and user messages that wrap bash execution output (post-convertToLlm).
*
* Handles three block kinds:
* - tool_call (name: "bash") — agent tool call to the bash tool
* - bash — pi's internal bashExecution message
* - user — convertToLlm wraps bashExecution as "Ran `cmd`\n```\noutput\n```"
*/
const extractCommits = (blocks) => {
	const commits = [];
	const addCommit = (hash, message, sourceIndex) => {
		const key = `${hash ?? ""}::${message}`;
		if (!commits.some((c) => `${c.hash ?? ""}::${c.message}` === key)) commits.push({
			hash,
			message,
			sourceIndex
		});
	};
	for (let i = 0; i < blocks.length; i++) {
		const b = blocks[i];
		if (b.kind === "tool_call" && b.name === "bash") {
			const cmd = b.args && typeof b.args.command === "string" ? b.args.command : "";
			if (!isGitCommitCommand(cmd)) continue;
			for (let j = i + 1; j < Math.min(blocks.length, i + 3); j++) {
				const r = blocks[j];
				if (r.kind !== "tool_result") continue;
				if (r.name !== b.name) continue;
				if (r.isError) break;
				const commit = tryExtract(cmd, r.text);
				if (commit) addCommit(commit.hash, commit.message, b.sourceIndex);
				break;
			}
			continue;
		}
		if (b.kind === "bash") {
			if (b.exitCode !== void 0 && b.exitCode !== 0) continue;
			const commit = tryExtract(b.command, b.output);
			if (commit) addCommit(commit.hash, commit.message, b.sourceIndex);
			continue;
		}
		if (b.kind === "user") {
			const ranCmd = b.text.match(/Ran\s+`((?:[^`\\]|\\.)*)`/);
			if (!ranCmd) continue;
			if (!isGitCommitCommand(ranCmd[1])) continue;
			const codeBlock = b.text.match(/```\n([\s\S]*?)```/);
			const output = codeBlock ? codeBlock[1] : "";
			const commit = tryExtract(ranCmd[1], output);
			if (commit) addCommit(commit.hash, commit.message, b.sourceIndex);
		}
	}
	return commits;
};
const formatCommits = (commits, limit = 8) => {
	const lines = [];
	const items = commits.slice(-limit);
	for (const c of items) {
		const prefix = c.hash ? `${c.hash}: ` : "";
		const ref = c.sourceIndex != null ? ` (#${c.sourceIndex})` : "";
		lines.push(`${prefix}${c.message}${ref}`);
	}
	return lines;
};
// extensions/blackhole-reopened/src/core/brief.ts
const TRUNCATE_USER = 256;
const TRUNCATE_ASSISTANT = 200;
const SELF_TALK_PREFIX_RE = /^\s*(?:hmm|wait|actually|oh|okay|ok|well|so)[,.!\s-]+/i;
const isNoiseUser = (text) => {
	return !text.trim();
};
const STOP_WORDS = /* @__PURE__ */ new Set([
	"a",
	"an",
	"the",
	"is",
	"are",
	"was",
	"were",
	"be",
	"been",
	"being",
	"have",
	"has",
	"had",
	"do",
	"does",
	"did",
	"will",
	"would",
	"could",
	"should",
	"may",
	"might",
	"shall",
	"can",
	"need",
	"must",
	"to",
	"of",
	"in",
	"for",
	"on",
	"with",
	"at",
	"by",
	"from",
	"as",
	"into",
	"through",
	"during",
	"before",
	"after",
	"above",
	"below",
	"between",
	"under",
	"over",
	"and",
	"but",
	"or",
	"nor",
	"not",
	"so",
	"yet",
	"both",
	"either",
	"neither",
	"each",
	"every",
	"all",
	"any",
	"few",
	"more",
	"most",
	"other",
	"some",
	"such",
	"no",
	"that",
	"this",
	"these",
	"those",
	"it",
	"its",
	"i",
	"me",
	"my",
	"we",
	"our",
	"you",
	"your",
	"he",
	"him",
	"his",
	"she",
	"her",
	"they",
	"them",
	"their",
	"who",
	"which",
	"what",
	"if",
	"then",
	"than",
	"when",
	"where",
	"how",
	"just",
	"also"
]);
const truncateTokens = (text, limit) => {
	const flat = text.replace(/\s+/g, " ").trim();
	let count = 0;
	let lastEnd = 0;
	for (const seg of wordSegments(flat)) {
		if (isWordSegment(seg)) {
			if (!STOP_WORDS.has(seg.segment.toLowerCase())) {
				count++;
				if (count > limit) return flat.slice(0, lastEnd).trimEnd() + "...(truncated)";
			}
		}
		lastEnd = seg.index + seg.segment.length;
	}
	return flat;
};
const BASH_CAP = 120;
const PIPE_TAIL_RE = /\s*\|\s*(?:head|tail|sort|wc|column|tr|cut|uniq)(?:\s[^|]*)?$/;
/** Semantic compression: strip cd prefix, pipe tail formatting, cap length */
const compressBash = (raw) => {
	let cmd = raw.split("\n").map((l) => l.trim()).filter(Boolean).join("; ");
	cmd = cmd.replace(/^cd\s+\S+\s*&&\s*/, "");
	for (let i = 0; i < 10; i++) {
		const stripped = cmd.replace(PIPE_TAIL_RE, "");
		if (stripped === cmd) break;
		cmd = stripped;
	}
	if (cmd.length > BASH_CAP) {
		const cut = cmd.lastIndexOf(" ", 118);
		const end = cut > BASH_CAP * .6 ? cut : 117;
		return cmd.slice(0, end).trimEnd() + "...";
	}
	return cmd;
};
const TOOL_SUMMARY_FIELDS = {
	Read: "file_path",
	Edit: "file_path",
	Write: "file_path",
	read: "path",
	edit: "path",
	write: "path",
	Glob: "pattern",
	Grep: "pattern"
};
const toolOneLiner = (name, args) => {
	const field = TOOL_SUMMARY_FIELDS[name];
	if (field && typeof args[field] === "string") return `* ${name} "${args[field]}"`;
	const path = extractPath(args);
	if (path) return `* ${name} "${path}"`;
	if (name === "bash" || name === "Bash") {
		const raw = args.command ?? args.description ?? "";
		return `* ${name} "${compressBash(raw)}"`;
	}
	if (typeof args.query === "string") return `* ${name} "${clip(args.query, 60)}"`;
	return `* ${name}`;
};
/**
* Build BriefLine sections from NormalizedBlocks.
*/
const buildBriefSections = (blocks) => {
	const sections = [];
	let lastHeader = "";
	const push = (header, line) => {
		if (header === lastHeader && sections.length > 0) {
			sections[sections.length - 1].lines.push(line);
			return;
		}
		sections.push({
			header,
			lines: [line]
		});
		lastHeader = header;
	};
	for (const b of blocks) switch (b.kind) {
		case "user": {
			if (isNoiseUser(b.text)) break;
			const text = truncateTokens(collapseSkillText(b.text), TRUNCATE_USER);
			if (text) push("[user]", text + (b.sourceIndex != null ? ` (#${b.sourceIndex})` : ""));
			lastHeader = "[user]";
			break;
		}
		case "bash": {
			const cmd = compressBash(b.command);
			const ref = b.sourceIndex != null ? ` (#${b.sourceIndex})` : "";
			if (cmd) push("[user]", `$ ${cmd}${ref}`);
			lastHeader = "[user]";
			break;
		}
		case "assistant": {
			let raw = b.text;
			for (let i = 0; i < 2; i++) {
				const stripped = raw.replace(SELF_TALK_PREFIX_RE, "");
				if (stripped === raw) break;
				raw = stripped;
			}
			const text = truncateTokens(raw, TRUNCATE_ASSISTANT);
			if (text) push("[assistant]", text + (b.sourceIndex != null ? ` (#${b.sourceIndex})` : ""));
			break;
		}
		case "tool_call": {
			if (!b.name || b.name.trim() === "") break;
			const ref = b.sourceIndex != null ? ` (#${b.sourceIndex})` : "";
			push("[assistant]", toolOneLiner(b.name, b.args) + ref);
			break;
		}
		case "tool_result": if (b.isError) {
			const body = firstLine(b.text, 150);
			if (!body || body === "(no output)") break;
			const ref = b.sourceIndex != null ? ` (#${b.sourceIndex})` : "";
			const header = `[tool_error] ${b.name}${ref}`;
			push(header, body);
			lastHeader = header;
		}
	}
	for (const sec of sections) {
		if (sec.header !== "[assistant]") continue;
		const out = [];
		for (const line of sec.lines) {
			if (!line.startsWith("* ")) {
				out.push(line);
				continue;
			}
			const ref = line.match(/\(#(\d+)\)$/)?.[1] ?? "";
			const base = ref ? line.slice(0, -(ref.length + 3)).trimEnd() : line;
			const last = out.length > 0 ? out[out.length - 1] : "";
			const m = last.match(/^(.*) \((#[\d, #]+)\) x(\d+)$/);
			if (m && m[1] === base) out[out.length - 1] = `${base} (${m[2]}, #${ref}) x${parseInt(m[3]) + 1}`;
			else if (last.match(/\(#\d+\)$/) && last.replace(/\s*\(#\d+\)$/, "") === base) {
				const prevRef = last.match(/\(#(\d+)\)$/)?.[1];
				out[out.length - 1] = `${base} (#${prevRef}, #${ref}) x2`;
			} else out.push(line);
		}
		sec.lines = out;
	}
	const TOOL_CALLS_PER_TURN = 8;
	for (const sec of sections) {
		if (sec.header !== "[assistant]") continue;
		const toolIdxs = sec.lines.map((l, i) => l.startsWith("* ") ? i : -1).filter((i) => i >= 0);
		if (toolIdxs.length <= TOOL_CALLS_PER_TURN) continue;
		const dropCount = toolIdxs.length - TOOL_CALLS_PER_TURN;
		const dropSet = new Set(toolIdxs.slice(0, dropCount));
		const firstKeptToolIdx = toolIdxs[dropCount];
		const next = [];
		let inserted = false;
		for (let i = 0; i < sec.lines.length; i++) {
			if (dropSet.has(i)) continue;
			if (!inserted && i === firstKeptToolIdx) {
				next.push(`* (${dropCount} earlier tool-call entries omitted)`);
				inserted = true;
			}
			next.push(sec.lines[i]);
		}
		sec.lines = next;
	}
	const collapsedErrors = [];
	for (const sec of sections) {
		const m = sec.header.match(/^\[tool_error\]\s+(\S+?)(?:\s*\(#(\d+)\))?$/);
		if (!m || sec.lines.length !== 1) {
			collapsedErrors.push(sec);
			continue;
		}
		const tool = m[1];
		const ref = m[2];
		const body = sec.lines[0];
		const prev = collapsedErrors[collapsedErrors.length - 1];
		const prevMatch = prev?.header.match(/^\[tool_error\]\s+(\S+?)\s*\(((?:#\d+(?:,\s*)?)+)\)(?:\s*x(\d+))?$/);
		if (prev && prevMatch && prevMatch[1] === tool && prev.lines.length === 1 && prev.lines[0] === body) prev.header = `[tool_error] ${tool} (${prevMatch[2] + (ref ? `, #${ref}` : "")}) x${prevMatch[3] ? parseInt(prevMatch[3]) + 1 : 2}`;
		else collapsedErrors.push(sec);
	}
	sections.length = 0;
	sections.push(...collapsedErrors);
	return sections;
};
/**
* Stringify BriefLine sections into text format.
*/
const stringifyBrief = (sections) => {
	const out = [];
	for (let i = 0; i < sections.length; i++) {
		const sec = sections[i];
		if (i > 0) {
			const prev = sections[i - 1];
			const prevIsToolLike = prev.header === "[assistant]" && prev.lines.every((l) => l.startsWith("* ")) || prev.header.startsWith("[tool_error]");
			const curIsToolLike = sec.header === "[assistant]" && sec.lines.every((l) => l.startsWith("* ")) || sec.header.startsWith("[tool_error]");
			if (!(prevIsToolLike && curIsToolLike)) out.push("");
		}
		out.push(sec.header);
		for (const line of sec.lines) out.push(line);
	}
	return out.join("\n");
};
// extensions/blackhole-reopened/src/core/build-sections.ts
const BLOCKER_RE = /\b(fail(ed|s|ure|ing)?|broken|cannot|can't|won't work|does not work|doesn't work|still (broken|failing|wrong)|blocked|blocker|not (fixed|resolved|working)|crash(es|ed|ing)?)\b/i;
const BLOCKER_CJK_RE = /失败|报错|错误|卡住|崩溃/;
const CJK_BENIGN_RE = /错误(?:处理|信息|消息|码|类型|日志|堆栈)|失败(?:重试|率)/g;
const SENTENCE_START_RE = /^\s*["'`*_【『「]?[A-Z`\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
const OUTSTANDING_CLIP = 200;
const MAX_PATH_TOKENS = 200;
const PATH_SCAN_HEAD = 8e3;
/** Path-like tokens (`src/a.ts`, `/repo/b.md`) used to match an error to its retry. */
const pathTokens = (text) => {
	const out = /* @__PURE__ */ new Set();
	const scan = (chunk) => {
		for (const m of chunk.matchAll(/(?<![A-Za-z0-9_.$/-])[A-Za-z0-9_.$/-]*(?<=[A-Za-z0-9_-])\.[A-Za-z0-9]{1,5}\b/g)) {
			out.add(m[0].toLowerCase());
			if (out.size >= MAX_PATH_TOKENS) break;
		}
	};
	if (text.length <= 16e3) scan(text);
	else {
		scan(text.slice(0, PATH_SCAN_HEAD));
		if (out.size < MAX_PATH_TOKENS) scan(text.slice(-8e3));
	}
	return out;
};
const extractOutstandingContext = (blocks) => {
	const pending = [];
	const seen = /* @__PURE__ */ new Set();
	const push = (index, text) => {
		const key = text.toLowerCase();
		if (seen.has(key)) return;
		seen.add(key);
		pending.push({
			index,
			text
		});
	};
	const errors = [];
	const successes = [];
	const lastCallCommand = /* @__PURE__ */ new Map();
	blocks.forEach((b, index) => {
		if (b.kind === "tool_call") {
			if (b.name === "bash" && typeof b.args.command === "string") lastCallCommand.set(b.name, b.args.command);
			return;
		}
		if (b.kind !== "tool_result") return;
		if (b.isError) errors.push({
			name: b.name,
			index,
			command: lastCallCommand.get(b.name),
			paths: pathTokens(b.text),
			text: b.text
		});
		else successes.push({
			name: b.name,
			index,
			command: lastCallCommand.get(b.name),
			paths: pathTokens(b.text)
		});
	});
	const isExtinguished = (e) => successes.some((s) => {
		if (s.name !== e.name || s.index <= e.index) return false;
		if (e.name === "bash") return s.command !== void 0 && s.command === e.command;
		if (e.paths.size > 0 || s.paths.size > 0) return [...e.paths].some((p) => s.paths.has(p));
		return true;
	});
	for (const e of errors) {
		if (isExtinguished(e)) continue;
		push(e.index, `[${e.name}] ${firstLine(e.text, OUTSTANDING_CLIP)}`);
	}
	blocks.forEach((b, index) => {
		if (b.kind === "tool_result" && b.isError) return;
		if (b.kind === "assistant" || b.kind === "user") for (const line of nonEmptyLines(b.text)) {
			const scannable = line.replace(CJK_BENIGN_RE, "");
			if (!BLOCKER_RE.test(scannable) && !BLOCKER_CJK_RE.test(scannable)) continue;
			const minLength = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/.test(line) ? 2 : 15;
			if (line.length < minLength) continue;
			if (/^\s*[-*+>]\s/.test(line)) continue;
			if (/^\s*\(/.test(line)) continue;
			if (!SENTENCE_START_RE.test(line)) continue;
			const clipped = b.kind === "user" ? `[user] ${clipSentence(line, OUTSTANDING_CLIP)}` : clipSentence(line, OUTSTANDING_CLIP);
			const before = seen.size;
			push(index, clipped);
			if (seen.size > before) break;
		}
	});
	pending.sort((a, z) => a.index - z.index);
	return pending.slice(-5).map((p) => p.text);
};
const formatFileActivity = (input) => {
	const touched = input.messages ? collectFilesTouched(input.messages, input.cwd) : [];
	const act = extractFiles(input.blocks, input.fileOps, touched, input.gitTags, input.cwd);
	for (const p of act.modified) act.created.delete(p);
	const lines = [];
	const tagOf = (p) => {
		const tag = act.gitTags?.get(p);
		return tag ? ` (${tag})` : "";
	};
	const list = (set) => [...set].map((p) => `${p}${tagOf(p)}`);
	if (act.modified.size > 0) lines.push(formatFileList("Modified", list(act.modified), 20));
	if (act.created.size > 0) lines.push(formatFileList("Created", list(act.created), 20));
	if (act.read.size > 0) {
		const arr = list(act.read);
		lines.push(`Read: ${arr.slice(0, 10).join(", ")}${arr.length > 10 ? ` (+${arr.length - 10} more)` : ""}`);
	}
	return lines;
};
const buildSections = (input) => {
	const { blocks } = input;
	const briefSections = buildBriefSections(blocks);
	const sessionGoal = extractGoals(blocks);
	const userPreferences = dedupPreferencesAgainstGoals(extractPreferences(blocks), sessionGoal);
	return {
		sessionGoal,
		outstandingContext: extractOutstandingContext(blocks),
		filesAndChanges: formatFileActivity(input),
		commits: formatCommits(extractCommits(blocks)),
		userPreferences,
		userDecisions: extractUserDecisions(blocks),
		briefTranscript: stringifyBrief(briefSections)
	};
};
// extensions/blackhole-reopened/src/core/format.ts
const section = (title, items) => {
	if (items.length === 0) return "";
	return `[${title}]\n${items.map((i) => `- ${i}`).join("\n")}`;
};
const BRIEF_MAX_LINES = 120;
const TUI_SAFE_LINE_CHARS = 120;
/**
* Plain-text word wrap. pi-blackhole's format.ts uses pi-tui's
* wrapTextWithAnsi; the durable-worker summary carries no ANSI codes, so a
* plain word wrap is equivalent and workerd-safe.
*/
function wrapText(text, maxChars) {
	if (text.length <= maxChars) return [text];
	const words = text.split(" ");
	const lines = [];
	let current = "";
	for (const word of words) {
		const candidate = current ? `${current} ${word}` : word;
		if (candidate.length <= maxChars) current = candidate;
		else {
			if (current) lines.push(current);
			if (word.length > maxChars) {
				let rest = word;
				while (rest.length > maxChars) {
					lines.push(rest.slice(0, maxChars));
					rest = rest.slice(maxChars);
				}
				current = rest;
			} else current = word;
		}
	}
	if (current) lines.push(current);
	return lines;
}
/**
* Wrap a single line of text, preserving list-item continuation indent.
* Detects leading bullets (-, *, N.) and indents continuation lines
* to match, so wrapped list items remain visually grouped.
*/
function wrapLineWithContinuation(line, maxChars) {
	const indent = line.match(/^\s*(?:[-*]\s+|\d+\.\s+)?/)?.[0] ?? "";
	const continuationIndent = indent ? " ".repeat(Math.min(indent.length, 8)) : "";
	const wrapped = wrapText(line, continuationIndent ? maxChars - continuationIndent.length : maxChars);
	if (wrapped.length <= 1 || !continuationIndent) return wrapped;
	return [wrapped[0], ...wrapped.slice(1).map((l) => continuationIndent + l)];
}
const wrapLongLines = (text, maxChars = TUI_SAFE_LINE_CHARS) => text.split("\n").flatMap((line) => wrapLineWithContinuation(line, maxChars)).join("\n");
const capBrief = (text) => {
	const lines = text.split("\n");
	if (lines.length <= BRIEF_MAX_LINES) return text;
	const kept = lines.slice(-120);
	let firstHeader = kept.findIndex((l) => /^\[.+\]/.test(l));
	if (firstHeader < 0) {
		const anyAnchor = kept.findIndex((l) => /^\[[^\]]+\]/.test(l));
		if (anyAnchor > 0) firstHeader = anyAnchor;
	}
	const clean = firstHeader > 0 ? kept.slice(firstHeader) : kept;
	return `...(${lines.length - clean.length} earlier lines omitted)\n\n${clean.join("\n")}`;
};
const formatSummary = (data) => {
	const headerParts = [
		section("Session Goal", data.sessionGoal),
		section("Files And Changes", data.filesAndChanges),
		section("Commits", data.commits),
		section("Outstanding Context", data.outstandingContext),
		section("User Preferences", data.userPreferences),
		section("User Decisions", data.userDecisions)
	].filter(Boolean);
	const parts = [];
	if (headerParts.length > 0) parts.push(headerParts.join("\n\n"));
	if (data.briefTranscript) parts.push(capBrief(data.briefTranscript));
	if (parts.length === 0) return "";
	return wrapLongLines(parts.join("\n\n---\n\n"));
};
// extensions/blackhole-reopened/src/core/summarize.ts
const HEADER_NAMES = [
	"Session Goal",
	"Files And Changes",
	"Commits",
	"Outstanding Context",
	"User Preferences",
	"User Decisions"
];
const SEPARATOR = "\n\n---\n\n";
/**
* Join wrapped continuation lines back into their bullet item.
*
* formatSummary() wraps long lines at 120 chars with a space continuation
* indent; both the fresh output and stored previous summaries reach the merge
* below in that wrapped form. A wrapped "- Modified: a,\n  b,\n  c" bullet
* spans several physical lines of which only the first starts with the
* "- <Category>: " prefix — without rejoining, the merge silently keeps only
* the entries on the first line and drops the rest.
* Continuation lines start with spaces while bullets, headers and blank
* separator lines never do, so joining "\n + non-space" with a single space
* only ever rejoins wrapped content.
*/
const joinWrappedLines = (text) => text.replace(/\n +(?=\S)/g, " ");
/** Extract a named section from summary text.
*
* The header must start at a line boundary — inline mentions such as
* "`[Files And Changes]`" inside a hand-written pi-native summary must not
* match, otherwise the "previous section" becomes a giant blob from the
* mention to the end of the text and the merge drops almost everything.
*/
const sectionOf = (text, header) => {
	const openEscaped = header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const open = text.match(new RegExp(`(?:^|\\n)\\[${openEscaped}\\]`));
	if (!open || open.index === void 0) return "";
	const start = open.index + (open[0].startsWith("\n") ? 1 : 0);
	const after = joinWrappedLines(text.slice(start));
	const nextSection = HEADER_NAMES.filter((h) => h !== header).map((h) => {
		const escaped = h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const re = new RegExp(`(?:^|\\n)\\[${escaped}\\]`);
		const m = after.match(re);
		if (!m) return -1;
		return m.index + (m[0].startsWith("\n") ? 1 : 0);
	}).filter((n) => n >= 0);
	const nextSep = after.indexOf("\n\n---\n\n");
	const end = [...nextSection, ...nextSep > 0 ? [nextSep] : []].sort((a, b) => a - b)[0];
	return (end ? after.slice(0, end) : after).trim();
};
/** Extract a header section WITHOUT rejoining continuation lines — preserves
*  multi-line list format for Files And Changes merge. */
const extractSection = (text, header) => {
	const openEscaped = header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const open = text.match(new RegExp(`(?:^|\\n)\\[${openEscaped}\\]`));
	if (!open || open.index === void 0) return "";
	const headerStart = open.index + (open[0].startsWith("\n") ? 1 : 0);
	const headerEnd = text.indexOf("\n", headerStart);
	const start = headerEnd >= 0 ? headerEnd + 1 : text.length;
	const after = text.slice(start);
	const nextSection = HEADER_NAMES.filter((h) => h !== header).map((h) => {
		const escaped = h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const re = new RegExp(`(?:^|\\n)\\[${escaped}\\]`);
		const m = after.match(re);
		if (!m) return -1;
		return m.index + (m[0].startsWith("\n") ? 1 : 0);
	}).filter((n) => n >= 0);
	const nextSep = after.indexOf(SEPARATOR);
	const end = [...nextSection, ...nextSep > 0 ? [nextSep] : []].sort((a, b) => a - b)[0];
	return (end ? after.slice(0, end) : after).trim();
};
/** Extract the brief transcript part (everything after ---) */
const briefOf = (text) => {
	const idx = text.indexOf(SEPARATOR);
	if (idx < 0) return "";
	return text.slice(idx + 7).trim();
};
/** Merge a header section */
const mergeHeaderSection = (header, prev, fresh) => {
	if (header === "Outstanding Context") return fresh;
	if (!prev) return fresh;
	if (!fresh) return prev;
	if (header === "Files And Changes") return mergeFileLines(extractSection(prev, header), extractSection(fresh, header));
	const isClean = (l) => l.startsWith("- ") && !l.includes("<skill") && !l.includes("</skill");
	const prevLines = prev.split("\n").filter(isClean);
	const freshLines = fresh.split("\n").filter(isClean);
	const isMarker = (line) => /^-\s*\[Scope change\]/.test(line);
	const keyOf = (line) => {
		if (isMarker(line)) return line;
		return header === "Session Goal" ? line.replace(/\s*\(#\d+\)$/, "") : line;
	};
	const freshKeys = new Set(freshLines.map(keyOf));
	const seen = /* @__PURE__ */ new Set();
	const combined = [];
	const retained = prevLines.filter((line) => isMarker(line) || !freshKeys.has(keyOf(line)));
	for (const line of [...retained, ...freshLines]) {
		const key = keyOf(line);
		if (seen.has(key)) continue;
		seen.add(key);
		combined.push(line);
	}
	const CAP = header === "User Decisions" ? 8 : header === "Session Goal" ? 8 : header === "Commits" ? 8 : 15;
	let capped = combined;
	if (combined.filter((line) => !isMarker(line)).length > CAP) {
		let kept = 0;
		let start = 0;
		for (let i = combined.length - 1; i >= 0; i--) {
			if (!isMarker(combined[i])) {
				if (kept === CAP) {
					start = i + 1;
					break;
				}
				kept++;
			}
			start = i;
		}
		const window = combined.slice(start);
		if (isMarker(combined[start])) capped = window;
		else {
			let marker;
			for (let i = start - 1; i >= 0; i--) if (isMarker(combined[i])) {
				marker = combined[i];
				break;
			}
			capped = marker === void 0 ? window : [marker, ...window];
		}
	}
	if (capped.length === 0) return "";
	return `[${header}]\n${capped.join("\n")}`;
};
/** Merge Files And Changes by category, dedup paths across compactions. */
/**
* Git word-tag suffix appended by the fresh compile ("src/a.ts (staged)").
* Tags from the previous summary are stripped (stale point-in-time state);
* fresh-window tags survive.
*/
const GIT_TAG_SUFFIX_RE = /\s+\((?:staged|unstaged|new|renamed|deleted|conflicted|staged,unstaged)\)\s*$/;
/**
* Add one header-rest or continuation line to the merged map, splitting on
* top-level commas — a git word tag can contain one ("a.ts
* (staged,unstaged)"); splitting inside the parens yields partial keys
* ("a.ts (staged", "unstaged)") that defeat the prev/fresh dedup and
* duplicate the file on re-touch. New-shape list lines hold a single
* (comma-terminated) path, so the split is a no-op for them — including
* after wrapLineWithContinuation fragments are reassembled by mergeFileLines.
*/
const addEntries = (merged, cat, isFresh, rest) => {
	const text = rest.replace(/\s*\(\+\d+ more\)\s*$/, "");
	if (!text.trim()) return;
	const parts = text.split(/,(?![^()]*\))/);
	for (const p of parts) {
		const trimmed = p.trim();
		if (!trimmed) continue;
		const key = trimmed.replace(GIT_TAG_SUFFIX_RE, "");
		const map = merged[cat];
		if (!map.has(key)) map.set(key, isFresh ? trimmed : key);
	}
};
/** Last top-level comma ends the text (only whitespace after it). */
const endsWithTopLevelComma = (s) => {
	let lastComma = -1;
	let depth = 0;
	for (let i = 0; i < s.length; i++) {
		const ch = s[i];
		if (ch === "(") depth += 1;
		else if (ch === ")") depth = Math.max(0, depth - 1);
		else if (ch === "," && depth === 0) lastComma = i;
	}
	return lastComma >= 0 && s.slice(lastComma + 1).trim().length === 0;
};
/**
* Append the next physical line to the pending fragment.
*
* A line that was hard-broken mid-token (overlong single-token path —
* wrapTextWithAnsi splits without consuming a space) must be joined with NO
* space, or the reconstructed path is corrupted. A space-broken continuation
* (word wrap between entries/tags, e.g. a `(+N more)` tail) needs the space
* back. A fragment without whitespace is a mid-token tail; a partial `(+N`
* suffix is a space-broken token — joined with a space so the more-suffix
* regex still matches.
*/
const appendFragment = (fragment, next) => {
	if (fragment.length === 0) return next;
	if (/\s/.test(fragment) || /\(\+?\d*$/.test(fragment)) return `${fragment} ${next}`;
	return fragment + next;
};
const mergeFileLines = (prev, fresh) => {
	const categories = [
		"Modified",
		"Created",
		"Read"
	];
	const merged = {};
	for (const cat of categories) merged[cat] = /* @__PURE__ */ new Map();
	const totals = {};
	const bumpTotal = (cat, n) => {
		if (Number.isFinite(n) && n > (totals[cat] ?? 0)) totals[cat] = n;
	};
	const headerRe = /^- (Modified|Created|Read)( \(\d+\))?:(.*)$/;
	const moreRe = /^\(\+\d+ more\)$/;
	for (const text of [fresh, prev]) {
		const isFresh = text === fresh;
		let current = null;
		let fragment = "";
		let listed = 0;
		const flush = () => {
			if (current === null || !fragment.trim()) {
				fragment = "";
				return;
			}
			const more = fragment.match(/\(\+(\d+) more\)\s*$/);
			const parts = (more ? fragment.slice(0, more.index) : fragment).split(/,(?![^()]*\))/).filter((p) => p.trim());
			listed += parts.length;
			if (more) bumpTotal(current, parts.length + Number(more[1]));
			addEntries(merged, current, isFresh, fragment);
			fragment = "";
		};
		for (const line of text.split("\n")) {
			const header = line.match(headerRe);
			if (header) {
				flush();
				current = header[1];
				if (header[2]) bumpTotal(current, Number.parseInt(header[2].replace(/\D/g, ""), 10));
				fragment = header[3];
				if (endsWithTopLevelComma(fragment)) flush();
				continue;
			}
			if (current === null) continue;
			if (!line.startsWith(" ") && !line.startsWith("	")) {
				if (line.trim()) {
					flush();
					current = null;
				}
				continue;
			}
			const entry = line.trim();
			if (!entry || moreRe.test(entry)) {
				const more = entry.match(/^\(\+(\d+) more\)$/);
				if (more && current !== null) bumpTotal(current, listed + Number(more[1]));
				continue;
			}
			fragment = appendFragment(fragment, entry);
			if (endsWithTopLevelComma(fragment)) flush();
		}
		flush();
	}
	for (const key of merged.Modified.keys()) merged.Created.delete(key);
	for (const key of merged.Modified.keys()) merged.Read.delete(key);
	const preservedTotal = (cat) => Math.max(totals[cat] ?? 0, merged[cat].size);
	const lines = [];
	if (merged.Modified.size > 0) lines.push(`- ${formatFileList("Modified", [...merged.Modified.values()], 20, preservedTotal("Modified"))}`);
	if (merged.Created.size > 0) lines.push(`- ${formatFileList("Created", [...merged.Created.values()], 20, preservedTotal("Created"))}`);
	if (merged.Read.size > 0) {
		const arr = [...merged.Read.values()];
		const readTotal = preservedTotal("Read");
		lines.push(`- Read: ${arr.slice(0, 10).join(", ")}${readTotal > 10 ? ` (+${readTotal - 10} more)` : ""}`);
	}
	if (lines.length === 0) return "";
	return `[Files And Changes]\n${lines.join("\n")}`;
};
const mergeBriefTranscript = (prev, fresh) => {
	if (!prev) return fresh;
	if (!fresh) return prev;
	return prev + "\n\n" + fresh;
};
const mergePrevious = (prev, fresh) => {
	const headers = HEADER_NAMES.map((header) => {
		if (header === "Files And Changes") return mergeHeaderSection(header, prev, fresh);
		const freshSec = sectionOf(fresh, header);
		const prevSec = sectionOf(prev, header);
		return mergeHeaderSection(header, prevSec, freshSec);
	}).filter(Boolean);
	const prevBrief = briefOf(prev);
	const freshBrief = briefOf(fresh);
	const mergedBrief = mergeBriefTranscript(prevBrief, freshBrief);
	const parts = [];
	if (headers.length > 0) parts.push(headers.join("\n\n"));
	if (mergedBrief) parts.push(capBrief(mergedBrief));
	return parts.join(SEPARATOR);
};
const compileFresh = (input) => {
	const blocks = filterNoise(normalize(input.messages, input.sourceIndices));
	const data = buildSections({
		blocks,
		messages: input.touchMessages ?? input.messages,
		fileOps: input.fileOps,
		cwd: input.cwd,
		gitTags: input.gitTags
	});
	return formatSummary(data);
};
const compile = (input) => {
	const fresh = compileFresh(input);
	let prev = input.previousSummary ? stripOMContent(input.previousSummary) : void 0;
	prev = prev ? stripRecallNotes(prev) : void 0;
	const merged = prev ? mergePrevious(prev, fresh) : fresh;
	if (!merged) return "";
	const cleaned = stripRecallNotes(merged);
	return wrapLongLines(cleaned + "\n\n---\n\nThe conversation before this point has been compacted into the summary above. Details not captured here — exact code, error messages, file paths — are only recoverable via `recall`. Use `recall` to search the session history. Do not redo work already completed.");
};
/**
* Strip ALL recall-note paragraphs from text using paragraph-level matching.
*
* The recall note is identified by the sentence:
*   "The conversation before this point has been compacted"
*
* After wrapLongLines runs, the recall note may be split across multiple lines,
* so exact string matching against RECALL_NOTE fails. Instead, split the text
* into paragraphs (double-newline boundaries) and drop any paragraph that
* contains the identifying sentence.
*/
const RECALL_NOTE_MARKER = "The conversation before this point has been compacted";
const stripRecallNotes = (text) => {
	return text.split(/\n\n+/).filter((p) => !p.includes(RECALL_NOTE_MARKER)).join("\n\n");
};
const stripOMContent = (text) => {
	const reflMatch = text.match(/^## Reflections/m);
	const reflIdx = reflMatch ? reflMatch.index : -1;
	const obsMatch = text.match(/^## Observations/m);
	const obsIdx = obsMatch ? obsMatch.index : -1;
	const basicFooterIdx = text.indexOf("Use `recall` with an id to retrieve original context, or `#N:path` drill-down");
	let stripFrom = -1;
	if (reflIdx >= 0 || obsIdx >= 0) {
		const preambleIdx = text.indexOf("These are condensed memories from earlier in this session.");
		const minSectionIdx = Math.min(reflIdx >= 0 ? reflIdx : Infinity, obsIdx >= 0 ? obsIdx : Infinity);
		if (preambleIdx >= 0 && preambleIdx < minSectionIdx) stripFrom = preambleIdx;
		else if (minSectionIdx < Infinity) stripFrom = minSectionIdx;
	} else if (basicFooterIdx >= 0) stripFrom = basicFooterIdx;
	if (stripFrom < 0) return text;
	let end = stripFrom;
	while (end > 0 && /\s/.test(text[end - 1])) end--;
	const beforeEnd = text.slice(0, end).trimEnd();
	if (beforeEnd.endsWith("---")) return beforeEnd.slice(0, beforeEnd.length - 3).trimEnd();
	return beforeEnd;
};
// extensions/blackhole-reopened/index.ts
/** Truthy opt-in values for PI_BLACKHOLE_REOPENED. */
const OPT_IN = /* @__PURE__ */ new Set([
	"1",
	"true",
	"yes"
]);
function blackhole_reopened_default(pi) {
	if (!OPT_IN.has((process.env.PI_BLACKHOLE_REOPENED ?? "").trim().toLowerCase())) return;
	pi.on("session_before_compact", (event) => {
		if (event.customInstructions !== void 0) return void 0;
		try {
			const { preparation } = event;
			const summary = compile({
				messages: preparation.messagesToSummarize,
				previousSummary: preparation.previousSummary
			});
			if (!summary || summary.trim().length === 0) return void 0;
			return { compaction: {
				summary,
				firstKeptEntryId: preparation.firstKeptEntryId,
				tokensBefore: preparation.tokensBefore
			} };
		} catch {
			return;
		}
	});
}
export { blackhole_reopened_default as default };
