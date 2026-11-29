/**
 * Content-addressable memory ids.
 *
 * Ported from pi-blackhole@0.5.19 (src/om/ids.ts) — workerd-safe. The upstream
 * uses `node:crypto`'s `createHash`; the port takes a SYNC hash function by
 * injection so workerd (WebCrypto is async) and Node (createHash) both fit
 * without leaking async into the id API (per review: precompute a sync wrapper).
 */
/** A synchronous sha256-hex digest (full hex; this module slices to 12). */
export type SyncSha256Hex = (content: string) => string;
/** Install the hash implementation. Call once at extension boot, before any
 *  hashId call. Node passes `createHash`-backed sha256; the worker passes a
 *  sync wrapper over a precomputed/WebCrypto digest. */
export declare function configureHashId(impl: SyncSha256Hex): void;
/** 12-hex-char content id. Throws when no hash implementation is configured —
 *  a memory id without a real hash would collide across memories, so this
 *  fails closed rather than degrade to a weak id. */
export declare function hashId(content: string): string;
