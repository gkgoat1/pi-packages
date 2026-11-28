/**
 * JSON codec for relay frames: Uint8Array as base64, FileError/ExecutionError
 * as tagged objects. Runtime-agnostic (atob/btoa are available in Node 22,
 * Workers, and browsers).
 */
import { err, ok, ExecutionError, FileError } from "@earendil-works/pi-durable/env";
const BINARY_TAG = "$relay.binary";
function toBase64(bytes) {
    let binary = "";
    for (const byte of bytes)
        binary += String.fromCharCode(byte);
    return btoa(binary);
}
function fromBase64(text) {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++)
        bytes[i] = binary.charCodeAt(i);
    return bytes;
}
/** Encode a value for a frame. Only plain JSON values and Uint8Array are supported. */
export function encodeValue(value) {
    if (value instanceof Uint8Array)
        return { [BINARY_TAG]: toBase64(value) };
    if (Array.isArray(value))
        return value.map(encodeValue);
    if (value !== null && typeof value === "object") {
        const out = {};
        for (const [key, item] of Object.entries(value))
            out[key] = encodeValue(item);
        return out;
    }
    return value;
}
/** Decode a wire value; the caller knows the shape it expects. */
export function decodeValue(value) {
    return decodeUnknown(value);
}
function decodeUnknown(value) {
    if (Array.isArray(value))
        return value.map(decodeUnknown);
    if (value !== null && typeof value === "object") {
        const record = value;
        if (typeof record[BINARY_TAG] === "string" && Object.keys(record).length === 1)
            return fromBase64(record[BINARY_TAG]);
        const out = {};
        for (const [key, item] of Object.entries(record))
            out[key] = decodeUnknown(item);
        return out;
    }
    return value;
}
export function serializeError(error) {
    if (error instanceof FileError) {
        return { kind: "file", code: error.code, message: error.message, ...(error.path === undefined ? {} : { path: error.path }) };
    }
    if (error instanceof ExecutionError) {
        return {
            kind: "exec",
            code: error.code,
            message: error.message,
            ...(error.spillPath === undefined ? {} : { spillPath: error.spillPath }),
        };
    }
    return { kind: "other", code: "unknown", message: error instanceof Error ? error.message : String(error) };
}
export function deserializeError(serialized) {
    if (serialized.kind === "file")
        return new FileError(serialized.code, serialized.message, serialized.path);
    if (serialized.kind === "exec") {
        const error = new ExecutionError(serialized.code, serialized.message);
        if (serialized.spillPath !== undefined)
            error.spillPath = serialized.spillPath;
        return error;
    }
    return new Error(serialized.message);
}
/** Wrap a server's Result return into a frame-safe value. */
export function encodeResult(result) {
    if (result.ok)
        return { ok: true, value: encodeValue(result.value) };
    return { ok: false, error: serializeError(result.error) };
}
/** Decode a frame response back into a Result. */
export function decodeResult(response) {
    if (response.ok)
        return ok(decodeValue(response.value));
    return err(deserializeError(response.error ?? { kind: "other", code: "unknown", message: "missing error" }));
}
