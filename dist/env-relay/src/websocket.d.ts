/**
 * WebSocket transport adapters for the env relay. WHATWG WebSocket works in
 * Node 22+, browsers, and Cloudflare Workers (both the client side and, via
 * the Durable Object `WebSocketPair` accept side, the server side).
 */
import { type RelayTransport } from "./transport.js";
/** The subset of the WHATWG WebSocket used here (Cloudflare's accept side included). */
export interface WebSocketLike {
    send(data: string): void;
    close(code?: number, reason?: string): void;
    addEventListener(type: "message" | "close" | "error", listener: (event: {
        data?: unknown;
        reason?: string;
    }) => void): void;
    readyState: number;
}
/** Wrap an already-open WebSocket (or Cloudflare's accepted server socket) as a RelayTransport. */
export declare function webSocketTransport(socket: WebSocketLike): RelayTransport;
/** Dial out to a relay endpoint (the dev box calling the Worker, or a Node client). */
export declare function connectWebSocketRelay(url: string, options?: {
    timeoutMs?: number;
}): Promise<RelayTransport>;
