/**
 * Wire protocol for the env relay: framed JSON messages between a
 * `RelayedExecutionEnv` (client, e.g. in a Cloudflare Worker) and
 * `serveEnvRelay` (server, e.g. a development box wrapping a local
 * ExecutionEnv). One frame per message; transport-agnostic.
 */
export const RELAY_PROTOCOL_VERSION = 1;
