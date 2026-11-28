/**
 * Transport abstraction for the env relay: an ordered, bidirectional channel
 * of JSON frames. Implemented over WebSocket (production) or an in-memory
 * linked pair (tests).
 */
export interface RelayTransport {
    /** Send one frame; rejects when the channel is closed. */
    send(frame: unknown): void;
    /** Called once per incoming frame, in order. */
    onMessage: ((frame: unknown) => void) | undefined;
    /** Called once when the channel ends, cleanly or not. */
    onClose: ((reason: string) => void) | undefined;
    close(): void;
}
/** A connected pair of in-memory transports, for tests and in-process relays. */
export declare function createLinkedTransports(): [RelayTransport, RelayTransport];
/** Transport-level failure; FallbackExecutionEnv keys its circuit breaker on this class. */
export declare class RelayConnectionError extends Error {
    /** False for handshake rejections (auth, protocol, env-id mismatch): reconnecting will not help. */
    readonly retryable: boolean;
    constructor(message: string, options?: {
        cause?: unknown;
        retryable?: boolean;
    });
}
