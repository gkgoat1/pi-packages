/**
 * Server side of the env relay: expose one `ExecutionEnv` (NodeExecutionEnv,
 * pi-env's LocalExecutionEnv, GondolinExecutionEnv, …) over a RelayTransport.
 * The dev box typically dials OUT to a Cloudflare Worker's WebSocket endpoint,
 * so no inbound connectivity is needed.
 *
 * Security: optional bearer token, optional root jail (paths must resolve
 * under `root`), optional read-only mode (no writes, no exec).
 */
import { type ExecutionEnv } from "@earendil-works/pi-durable/env";
import type { RelayTransport } from "./transport.js";
export interface ServeEnvRelayOptions {
    /** When set, the client hello must carry this token. */
    token?: string;
    /** Jail: every path an op touches must resolve to `root` or below it. */
    root?: string;
    /** Reject write/exec ops. Default false. */
    readOnly?: boolean;
}
export declare function serveEnvRelay(env: ExecutionEnv, transport: RelayTransport, options?: ServeEnvRelayOptions): void;
