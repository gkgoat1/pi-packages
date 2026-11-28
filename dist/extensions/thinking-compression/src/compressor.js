import { COMPRESSOR_INSTRUCTIONS } from "./config-core.js";
const INSTRUCTIONS = COMPRESSOR_INSTRUCTIONS;
export function visibleText(message) {
    if (!Array.isArray(message?.content))
        return undefined;
    const text = message.content.filter((block) => block?.type === "text" && typeof block.text === "string").map((block) => block.text).join("");
    return text || undefined;
}
export async function compress(ctx, config, message, thinking, signal) {
    const target = config.compressor && ctx.modelRegistry.find(config.compressor.provider, config.compressor.model);
    if (!target || !config.compressor || !ctx.modelRegistry.hasConfiguredAuth(target))
        return undefined;
    const runtime = ctx.modelRegistry.runtime;
    if (!runtime?.streamSimple)
        return undefined;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted)
        controller.abort();
    const timeout = setTimeout(abort, config.compressor.timeoutMs);
    const started = Date.now();
    try {
        const context = {
            messages: [
                { role: "system", content: INSTRUCTIONS },
                { role: "user", content: JSON.stringify({ thinking, visibleAssistantText: visibleText(message) }) },
            ],
        };
        const stream = runtime.streamSimple(target, context, {
            sessionId: `thinking-compression-${crypto.randomUUID()}`,
            signal: controller.signal,
            tools: [],
            reasoning: undefined,
            maxTokens: config.compressor.maxOutputTokens,
        });
        let result;
        for await (const event of stream)
            if (event.type === "done")
                result = event.message;
        const content = visibleText(result);
        if (!content)
            return undefined;
        const parsed = JSON.parse(content);
        const replacement = parsed && typeof parsed === "object" ? parsed.thinking : undefined;
        if (typeof replacement !== "string" || !replacement.trim() || /\b(tool_calls?|function_call)\b/i.test(replacement))
            return undefined;
        if (replacement.length >= thinking.length || 1 - replacement.length / thinking.length < config.minimumSavingsRatio)
            return undefined;
        return { thinking: replacement.trim(), model: `${target.provider}/${target.id}`, durationMs: Date.now() - started };
    }
    catch {
        return undefined;
    }
    finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", abort);
    }
}
