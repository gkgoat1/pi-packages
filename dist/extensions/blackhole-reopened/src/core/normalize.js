import { textOf } from "./content.js";
import { sanitize } from "./sanitize.js";
import { ASK_TOOL_NAMES } from "../extract/user-decisions.js";
const normalizeOne = (msg, msgIndex) => {
    if (msg.role === "user") {
        const blocks = [];
        const text = sanitize(textOf(msg.content));
        if (text)
            blocks.push({ kind: "user", text, sourceIndex: msgIndex });
        if (msg.content && typeof msg.content !== "string") {
            for (const part of msg.content) {
                if (part.type === "image") {
                    blocks.push({
                        kind: "user",
                        text: `[image: ${part.mimeType}]`,
                        sourceIndex: msgIndex,
                    });
                }
            }
        }
        return blocks.length > 0 ? blocks : [{ kind: "user", text: "", sourceIndex: msgIndex }];
    }
    if (msg.role === "bashExecution") {
        const bashMsg = msg;
        return [
            {
                kind: "bash",
                command: bashMsg.command ?? "",
                output: bashMsg.output ?? "",
                exitCode: bashMsg.exitCode,
                sourceIndex: msgIndex,
            },
        ];
    }
    if (msg.role === "toolResult") {
        const details = msg.details;
        return [
            {
                kind: "tool_result",
                name: msg.toolName,
                text: sanitize(textOf(msg.content)),
                isError: msg.isError,
                ...(ASK_TOOL_NAMES.has(msg.toolName) && details !== undefined ? { details } : {}),
                sourceIndex: msgIndex,
            },
        ];
    }
    if (msg.role === "assistant") {
        if (!msg.content)
            return [];
        if (typeof msg.content === "string") {
            return [
                {
                    kind: "assistant",
                    text: sanitize(msg.content),
                    sourceIndex: msgIndex,
                },
            ];
        }
        const blocks = [];
        for (const part of msg.content) {
            if (part.type === "text") {
                blocks.push({
                    kind: "assistant",
                    text: sanitize(part.text),
                    sourceIndex: msgIndex,
                });
            }
            else if (part.type === "thinking") {
                blocks.push({
                    kind: "thinking",
                    text: sanitize(part.thinking),
                    redacted: part.redacted ?? false,
                    sourceIndex: msgIndex,
                });
            }
            else if (part.type === "toolCall") {
                blocks.push({
                    kind: "tool_call",
                    name: part.name,
                    args: part.arguments,
                    sourceIndex: msgIndex,
                });
            }
        }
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
export const normalize = (messages, sourceIndices) => messages.flatMap((msg, i) => normalizeOne(msg, sourceIndices ? sourceIndices[i] : i));
