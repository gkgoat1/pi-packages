import { projectUserDecision } from "../extract/user-decisions.js";
function pad(n) {
    return n.toString().padStart(2, "0");
}
function fmtLocal(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function formatTimestamp(v) {
    if (v === undefined)
        return "????-??-?? ??:??";
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? "????-??-?? ??:??" : fmtLocal(d);
}
function formatRecallTimestamp(...values) {
    for (const v of values) {
        if (v === undefined)
            continue;
        const d = new Date(v);
        if (!Number.isNaN(d.getTime()))
            return fmtLocal(d);
    }
    return "Unknown time";
}
function textAndPlaceholders(content, options = {}) {
    if (typeof content === "string")
        return content;
    if (!Array.isArray(content))
        return "[non-text content omitted]";
    const parts = [];
    for (const block of content) {
        if (!block || typeof block !== "object") {
            parts.push("[non-text content omitted]");
            continue;
        }
        if (block.type === "text" && typeof block.text === "string") {
            parts.push(block.text);
            continue;
        }
        if (block.type === "thinking") {
            if (options.omitRedactedThinking && block.redacted === true)
                continue;
            if (options.includeThinking && typeof block.thinking === "string") {
                parts.push(`[thinking: ${block.thinking}]`);
                continue;
            }
            parts.push("[non-text content omitted]");
            continue;
        }
        if (block.type === "toolCall" && typeof block.name === "string") {
            parts.push(`[${block.name}(${JSON.stringify(block.arguments ?? {})})]`);
            continue;
        }
        parts.push("[non-text content omitted]");
    }
    return parts.join("\n");
}
function textOnly(content) {
    if (content == null)
        return "";
    if (typeof content === "string")
        return content;
    if (!Array.isArray(content))
        return "";
    return content
        .filter((b) => b?.type === "text" && typeof b.text === "string")
        .map((b) => b.text)
        .join("\n");
}
export function serializeConversation(messages) {
    return messages
        .map((msg) => {
        const time = formatTimestamp(msg.timestamp);
        if (msg.role === "user") {
            const text = textOnly(msg.content);
            return `[User @ ${time}]: ${text}`;
        }
        if (msg.role === "assistant") {
            const body = textAndPlaceholders(msg.content, {
                includeThinking: true,
                omitRedactedThinking: true,
            })
                .split("\n")
                .filter(Boolean)
                .join("\n");
            if (!body)
                return null;
            return `[Assistant @ ${time}]: ${body}`;
        }
        const text = textOnly(msg.content);
        const toolResult = msg;
        const name = toolResult.toolName;
        const projection = {
            kind: "tool_result",
            name,
            text,
            isError: toolResult.isError,
            ...(toolResult.details !== undefined ? { details: toolResult.details } : {}),
        };
        const decision = projectUserDecision(projection);
        const additions = [
            ...decision.lines.map((line) => `[Recognized decision projection: ${line}]`),
            ...(decision.status ? [`[Decision capture: ${decision.status}]`] : []),
        ];
        return `[Tool result for ${name} @ ${time}]: ${[text, ...additions].filter(Boolean).join("\n")}`;
    })
        .filter((line) => line !== null)
        .join("\n\n");
}
export function nowTimestamp() {
    return fmtLocal(new Date());
}
export const MAX_RECORD_CONTENT_CHARS = 10_000;
export function truncateRecordContent(content) {
    if (content.length <= MAX_RECORD_CONTENT_CHARS)
        return content;
    const head = content.slice(0, MAX_RECORD_CONTENT_CHARS);
    const dropped = content.length - MAX_RECORD_CONTENT_CHARS;
    return `${head} … [truncated ${dropped} chars]`;
}
function renderRecallCustomMessage(entry) {
    const time = formatRecallTimestamp(entry.timestamp);
    const text = textAndPlaceholders(entry.content);
    const origin = entry.customType ? `Custom message (${entry.customType})` : "Custom message";
    return `[${origin} @ ${time}]: ${text}`;
}
export function serializeBranchEntries(entries) {
    const blocks = [];
    for (const entry of entries) {
        if (entry.type === "message" && entry.message) {
            const part = serializeConversation([entry.message]);
            if (part)
                blocks.push(part);
            continue;
        }
        // custom_message is deliberately not rendered here: observer input excludes
        // extension injections (see SOURCE_ENTRY_TYPES in om/ledger/progress.ts).
        // Recall rendering still surfaces them via renderRecallSourceEntry below.
        if (entry.type === "branch_summary" && typeof entry.summary === "string") {
            const time = formatTimestamp(entry.timestamp);
            blocks.push(`[Branch summary @ ${time}]: ${entry.summary}`);
        }
    }
    return blocks.join("\n\n");
}
function isSourceRenderableEntry(entry) {
    return entry.type === "message" || entry.type === "branch_summary";
}
function sourceEntryTimestamp(entry) {
    const msg = entry.message;
    if (entry.type === "message" && msg && typeof msg === "object") {
        return formatTimestamp(msg.timestamp);
    }
    return formatTimestamp(entry.timestamp);
}
/** Rendered observer input for a source entry, or undefined when it is not delivered. */
function renderDeliveredSourceEntry(entry) {
    if (!entry.id || !isSourceRenderableEntry(entry))
        return undefined;
    const rendered = serializeBranchEntries([entry]);
    return rendered.trim() ? rendered : undefined;
}
export function isDeliveredSourceEntry(entry) {
    return renderDeliveredSourceEntry(entry) !== undefined;
}
export function serializeSourceAddressedBranchEntries(entries) {
    const blocks = [];
    const sourceEntryIds = [];
    const sourceEntryTimestamps = {};
    for (const entry of entries) {
        const rendered = renderDeliveredSourceEntry(entry);
        if (rendered === undefined || !entry.id)
            continue;
        sourceEntryIds.push(entry.id);
        sourceEntryTimestamps[entry.id] = sourceEntryTimestamp(entry);
        blocks.push(`[Source entry id: ${entry.id}]\n${rendered}`);
    }
    return { text: blocks.join("\n\n"), sourceEntryIds, sourceEntryTimestamps };
}
function renderRecallMessage(entry) {
    if (!entry.message || typeof entry.message !== "object")
        return null;
    const msg = entry.message;
    const time = formatRecallTimestamp(msg.timestamp, entry.timestamp);
    if (msg.role === "user") {
        return `[User @ ${time}]: ${textAndPlaceholders(msg.content)}`;
    }
    if (msg.role === "assistant") {
        const body = textAndPlaceholders(msg.content, {
            includeThinking: true,
            omitRedactedThinking: true,
        })
            .split("\n")
            .filter(Boolean)
            .join("\n");
        if (!body)
            return null;
        return `[Assistant @ ${time}]: ${body}`;
    }
    return `[Tool result: ${msg.toolName} @ ${time}]: ${textAndPlaceholders(msg.content)}`;
}
export function renderRecallSourceEntry(entry) {
    if (entry.type === "message")
        return renderRecallMessage(entry);
    if (entry.type === "custom_message")
        return renderRecallCustomMessage(entry);
    if (entry.type === "branch_summary" && typeof entry.summary === "string") {
        const time = formatRecallTimestamp(entry.timestamp);
        return `[Branch summary @ ${time}]: ${entry.summary}`;
    }
    return null;
}
export function renderRecallSourceEntries(entries) {
    return entries
        .map(renderRecallSourceEntry)
        .filter((block) => block !== null && block.trim().length > 0)
        .join("\n\n");
}
