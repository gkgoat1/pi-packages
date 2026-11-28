/**
 * WebSocket transport adapters for the env relay. WHATWG WebSocket works in
 * Node 22+, browsers, and Cloudflare Workers (both the client side and, via
 * the Durable Object `WebSocketPair` accept side, the server side).
 */
import { RelayConnectionError } from "./transport.js";
/** Wrap an already-open WebSocket (or Cloudflare's accepted server socket) as a RelayTransport. */
export function webSocketTransport(socket) {
    const transport = {
        onMessage: undefined,
        onClose: undefined,
        send(frame) {
            if (socket.readyState !== 1)
                throw new RelayConnectionError("websocket is not open");
            socket.send(JSON.stringify(frame));
        },
        close() {
            socket.close(1000, "env relay done");
        },
    };
    socket.addEventListener("message", (event) => {
        if (typeof event.data !== "string")
            return;
        transport.onMessage?.(JSON.parse(event.data));
    });
    socket.addEventListener("close", (event) => {
        transport.onClose?.(event.reason ?? "websocket closed");
    });
    socket.addEventListener("error", () => {
        transport.onClose?.("websocket error");
    });
    return transport;
}
/** Dial out to a relay endpoint (the dev box calling the Worker, or a Node client). */
export function connectWebSocketRelay(url, options = {}) {
    return new Promise((resolve, reject) => {
        // `WebSocket` is a global in Node 22+, browsers, and Workers.
        const socket = new WebSocket(url);
        const timer = setTimeout(() => {
            socket.close();
            reject(new RelayConnectionError(`websocket connect to ${url} timed out`));
        }, options.timeoutMs ?? 10_000);
        socket.addEventListener("open", () => {
            clearTimeout(timer);
            // SAFETY: the global WebSocket implements the full WHATWG interface, of
            // which WebSocketLike is a structural subset; the DOM lib type is not
            // visible under this tsconfig's Node-oriented libs.
            resolve(webSocketTransport(socket));
        });
        socket.addEventListener("error", () => {
            clearTimeout(timer);
            reject(new RelayConnectionError(`websocket connect to ${url} failed`));
        });
    });
}
