/**
 * JSON codec for relay frames: Uint8Array as base64, FileError/ExecutionError
 * as tagged objects. Runtime-agnostic (atob/btoa are available in Node 22,
 * Workers, and browsers).
 */
import { ExecutionError, FileError, type Result } from "@earendil-works/pi-durable/env";
/** JSON-shaped wire value; Uint8Array crosses as `{ $relay.binary: base64 }`. */
export type WireValue = string | number | boolean | null | WireValue[] | {
    [key: string]: WireValue;
};
/** Encode a value for a frame. Only plain JSON values and Uint8Array are supported. */
export declare function encodeValue(value: unknown): WireValue;
/** A decoded wire value: JSON plus Uint8Array where the encoder tagged binary data. */
export type DecodedValue = string | number | boolean | null | Uint8Array | DecodedValue[] | {
    [key: string]: DecodedValue;
};
/** Decode a wire value; the caller knows the shape it expects. */
export declare function decodeValue<T>(value: unknown): T;
export interface SerializedRelayError {
    code: string;
    message: string;
    path?: string;
    spillPath?: string;
    kind: "file" | "exec" | "other";
}
export declare function serializeError(error: unknown): SerializedRelayError;
export declare function deserializeError(serialized: SerializedRelayError): Error;
/** Wrap a server's Result return into a frame-safe value. */
export declare function encodeResult<T>(result: Result<T, FileError | ExecutionError>): {
    ok: boolean;
    value?: unknown;
    error?: SerializedRelayError;
};
/** Decode a frame response back into a Result. */
export declare function decodeResult<T>(response: {
    ok: boolean;
    value?: unknown;
    error?: SerializedRelayError;
}): Result<T, FileError | ExecutionError>;
