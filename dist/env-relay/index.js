/**
 * @gkgo/pi-packages env relay — runtime-agnostic entrypoint (safe for
 * Cloudflare Workers and browsers; no Node imports).
 */
export { RELAY_PROTOCOL_VERSION } from "./src/protocol.js";
export { RelayedExecutionEnv } from "./src/relay-env.js";
export { FallbackExecutionEnv } from "./src/fallback.js";
export { RelayConnectionError, createLinkedTransports } from "./src/transport.js";
export { connectWebSocketRelay, webSocketTransport } from "./src/websocket.js";
export { runEnvRelayFixture, MemoryExecutionEnv, ENV_RELAY_FIXTURES } from "./src/testing.js";
