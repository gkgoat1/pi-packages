import * as piAi from "@earendil-works/pi-ai";
const hostTranscript = piAi;
/**
 * True when the host carries the system prompt as a leading transcript system
 * message (Pi 0.87+) instead of `AgentContext.systemPrompt` (Pi <= 0.86).
 */
export function supportsTranscriptSystemMessages() {
    return (typeof piAi.createInitialSystemMessage ===
        "function");
}
/** Context for hosts that read `AgentContext.systemPrompt` (Pi <= 0.86). */
export function buildLegacyAgentContext(systemPrompt, tools) {
    // `systemPrompt` is absent from the 0.87 `AgentContext` type but required by
    // older hosts; the extra field is ignored by 0.87's agent loop.
    const context = { systemPrompt, messages: [], tools };
    return context;
}
/** Context for hosts that read a leading transcript system message (Pi 0.87+). */
export function buildTranscriptAgentContext(systemPrompt, tools) {
    const declarations = tools.map((tool) => hostTranscript.toToolDeclaration(tool));
    const initial = hostTranscript.createInitialSystemMessage(systemPrompt, declarations);
    return { messages: initial ? [initial] : [], tools };
}
/** Build the `AgentContext` the loaded host understands. */
export function buildAgentContext(systemPrompt, tools) {
    return supportsTranscriptSystemMessages()
        ? buildTranscriptAgentContext(systemPrompt, tools)
        : buildLegacyAgentContext(systemPrompt, tools);
}
