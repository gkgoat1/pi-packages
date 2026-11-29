/**
 * Minimal portable path helpers for the compaction core.
 *
 * pi-blackhole's extract/files.ts and extract/file-touch.ts use `node:path`.
 * The durable worker (workerd) has no node:path. These cover exactly the
 * operations the ported code needs — POSIX-style with Windows separators
 * normalized to `/` — and nothing more. Absolute-path semantics are kept
 * simple: the compaction core only ever relativizes tool-call file paths
 * against a cwd, never resolves across filesystems.
 */
/** Path separator — always "/" after normalizeSep (the compaction core works in
 *  normalized POSIX form). Present for source-compat with node:path usage. */
export declare const sep = "/";
/** Normalize Windows separators to `/` and collapse redundant slashes. */
export declare function normalizeSep(p: string): string;
/** Last path component (basename). */
export declare function basename(p: string): string;
/** True when the path is absolute (POSIX `/x` or Windows drive `C:/x`). */
export declare function isAbsolute(p: string): boolean;
/**
 * Resolve `target` against `base` (a directory). Relative targets join onto
 * base; absolute targets win. Handles `.` and `..` segments.
 */
export declare function resolve(base: string, target: string): string;
/**
 * Relative path from `from` (a directory) to `to`, or `to` unchanged when it
 * escapes above `from`. Mirrors node:path.relative for the compaction use
 * (relativizing tool file paths against cwd).
 */
export declare function relative(from: string, to: string): string;
