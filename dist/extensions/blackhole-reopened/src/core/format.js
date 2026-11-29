const section = (title, items) => {
    if (items.length === 0)
        return "";
    const body = items.map((i) => `- ${i}`).join("\n");
    return `[${title}]\n${body}`;
};
const BRIEF_MAX_LINES = 120;
const TUI_SAFE_LINE_CHARS = 120;
/**
 * Plain-text word wrap. pi-blackhole's format.ts uses pi-tui's
 * wrapTextWithAnsi; the durable-worker summary carries no ANSI codes, so a
 * plain word wrap is equivalent and workerd-safe.
 */
function wrapText(text, maxChars) {
    if (text.length <= maxChars)
        return [text];
    const words = text.split(" ");
    const lines = [];
    let current = "";
    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (candidate.length <= maxChars) {
            current = candidate;
        }
        else {
            if (current)
                lines.push(current);
            // A single word longer than maxChars breaks hard.
            if (word.length > maxChars) {
                let rest = word;
                while (rest.length > maxChars) {
                    lines.push(rest.slice(0, maxChars));
                    rest = rest.slice(maxChars);
                }
                current = rest;
            }
            else {
                current = word;
            }
        }
    }
    if (current)
        lines.push(current);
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
    // Wrap at reduced width so prepending continuationIndent doesn't exceed maxChars
    const safeMaxChars = continuationIndent ? maxChars - continuationIndent.length : maxChars;
    const wrapped = wrapText(line, safeMaxChars);
    if (wrapped.length <= 1 || !continuationIndent)
        return wrapped;
    return [wrapped[0], ...wrapped.slice(1).map((l) => continuationIndent + l)];
}
export const wrapLongLines = (text, maxChars = TUI_SAFE_LINE_CHARS) => text
    .split("\n")
    .flatMap((line) => wrapLineWithContinuation(line, maxChars))
    .join("\n");
export const capBrief = (text) => {
    const lines = text.split("\n");
    if (lines.length <= BRIEF_MAX_LINES)
        return text;
    const kept = lines.slice(-BRIEF_MAX_LINES);
    // Find first section header to avoid cutting mid-section
    let firstHeader = kept.findIndex((l) => /^\[.+\]/.test(l));
    if (firstHeader < 0) {
        // No header in the kept window — scan for any bracket-delimited anchor
        // (e.g., tool name, inline reference) to avoid starting mid-paragraph.
        const anyAnchor = kept.findIndex((l) => /^\[[^\]]+\]/.test(l));
        if (anyAnchor > 0)
            firstHeader = anyAnchor;
    }
    const clean = firstHeader > 0 ? kept.slice(firstHeader) : kept;
    const omitted = lines.length - clean.length;
    return `...(${omitted} earlier lines omitted)\n\n${clean.join("\n")}`;
};
export const RECALL_NOTE = "The conversation before this point has been compacted into the summary above. " +
    "Details not captured here — exact code, error messages, file paths — are only recoverable via `recall`. " +
    "Use `recall` to search the session history. Do not redo work already completed.";
export const formatSummary = (data) => {
    const headerParts = [
        section("Session Goal", data.sessionGoal),
        section("Files And Changes", data.filesAndChanges),
        section("Commits", data.commits),
        section("Outstanding Context", data.outstandingContext),
        section("User Preferences", data.userPreferences),
        section("User Decisions", data.userDecisions),
    ].filter(Boolean);
    const parts = [];
    if (headerParts.length > 0) {
        parts.push(headerParts.join("\n\n"));
    }
    if (data.briefTranscript) {
        parts.push(capBrief(data.briefTranscript));
    }
    if (parts.length === 0)
        return "";
    // NOTE: RECALL_NOTE is appended by compile(), not here.
    return wrapLongLines(parts.join("\n\n---\n\n"));
};
