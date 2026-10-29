/**
 * Thinking Compression — pi-durable entrypoint.
 *
 * Durable entries are immutable, so instead of rewriting stored messages at
 * message_end (the pi-coding-agent extension's approach), this extension
 * rewrites the *request*: a GenerationTask `beforeRequest` hook replaces
 * compressible thinking blocks in the outgoing messages only. Compressions
 * are cached by content hash for the process lifetime, so each unique block
 * is compressed at most once per process; a restart simply recompresses.
 *
 * The compressor model is reached through the harness's own `Models`
 * (`api.models`), so provider auth, identity, and retry policy match the
 * host's generation path.
 */
import { type ThinkingCompressionConfig } from "./src/config-core.ts";
export declare function createThinkingCompressionDurableExtension(config: ThinkingCompressionConfig): import("@earendil-works/pi-durable").Extension<import("@earendil-works/pi-durable").ToolRegistration>;
export default createThinkingCompressionDurableExtension;
