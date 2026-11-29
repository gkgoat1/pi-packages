/**
 * Cross-version `AgentContext` builder for the OM agent loops.
 *
 * Pi 0.85/0.86 put the system prompt on `AgentContext.systemPrompt` and their
 * agent loop forwards it to the provider as `Context.systemPrompt`; a
 * `system`-role entry in `messages` is ignored there. Pi 0.87 removed the field
 * and carries the prompt as a leading transcript system message instead.
 * Emitting the wrong carrier silently drops the system prompt, so the observer,
 * reflector, and dropper must not hardcode either one. The host's carrier is
 * probed by capability (`createInitialSystemMessage`, added in 0.87), never by
 * version, so this keeps working without an allowlist.
 *
 * See https://github.com/k0valik/pi-blackhole/issues/118.
 */
import type { AgentContext, AgentTool } from "@earendil-works/pi-agent-core";
/**
 * True when the host carries the system prompt as a leading transcript system
 * message (Pi 0.87+) instead of `AgentContext.systemPrompt` (Pi <= 0.86).
 */
export declare function supportsTranscriptSystemMessages(): boolean;
/** Context for hosts that read `AgentContext.systemPrompt` (Pi <= 0.86). */
export declare function buildLegacyAgentContext(systemPrompt: string, tools: AgentTool<any>[]): AgentContext;
/** Context for hosts that read a leading transcript system message (Pi 0.87+). */
export declare function buildTranscriptAgentContext(systemPrompt: string, tools: AgentTool<any>[]): AgentContext;
/** Build the `AgentContext` the loaded host understands. */
export declare function buildAgentContext(systemPrompt: string, tools: AgentTool<any>[]): AgentContext;
