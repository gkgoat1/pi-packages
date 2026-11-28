/**
 * @gkgo/pi-packages env relay — runtime-agnostic entrypoint (safe for
 * Cloudflare Workers and browsers; no Node imports).
 */
export { RELAY_PROTOCOL_VERSION } from "./src/protocol.js";
export type { ClientFrame, ClientHello, RelayCancel, RelayExecOutput, RelayFrame, RelayRequest, RelayResponse, ServerFrame, ServerHello, } from "./src/protocol.js";
export { RelayedExecutionEnv, type RelayedExecutionEnvOptions } from "./src/relay-env.js";
export { FallbackExecutionEnv, type FallbackExecutionEnvOptions } from "./src/fallback.js";
export { RelayConnectionError, createLinkedTransports, type RelayTransport } from "./src/transport.js";
export { connectWebSocketRelay, webSocketTransport, type WebSocketLike } from "./src/websocket.js";
export { runEnvRelayFixture, MemoryExecutionEnv, ENV_RELAY_FIXTURES, type EnvRelayFixture } from "./src/testing.js";
