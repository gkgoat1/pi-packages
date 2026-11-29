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
export const sep = "/";
/** Normalize Windows separators to `/` and collapse redundant slashes. */
export function normalizeSep(p) {
    return p.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
}
/** Last path component (basename). */
export function basename(p) {
    const norm = normalizeSep(p);
    const idx = norm.lastIndexOf("/");
    return idx === -1 ? norm : norm.slice(idx + 1);
}
/** True when the path is absolute (POSIX `/x` or Windows drive `C:/x`). */
export function isAbsolute(p) {
    const norm = normalizeSep(p);
    return norm.startsWith("/") || /^[A-Za-z]:\//.test(norm);
}
/**
 * Resolve `target` against `base` (a directory). Relative targets join onto
 * base; absolute targets win. Handles `.` and `..` segments.
 */
export function resolve(base, target) {
    const t = normalizeSep(target);
    if (isAbsolute(t))
        return normalizePath(t);
    const joined = normalizeSep(`${normalizeSep(base)}/${t}`);
    return normalizePath(joined);
}
/** Collapse `.` and `..` segments (no symlink resolution — pure string math). */
function normalizePath(p) {
    const norm = normalizeSep(p);
    const isAbs = norm.startsWith("/") || /^[A-Za-z]:\//.test(norm);
    const prefix = /^[A-Za-z]:\//.test(norm) ? norm.slice(0, 2) : isAbs ? "/" : "";
    const body = prefix === "/" ? norm.slice(1) : /^[A-Za-z]:\//.test(norm) ? norm.slice(3) : norm;
    const parts = [];
    for (const seg of body.split("/")) {
        if (seg === "" || seg === ".")
            continue;
        if (seg === "..") {
            if (parts.length > 0 && parts[parts.length - 1] !== "..")
                parts.pop();
            else if (!isAbs)
                parts.push("..");
            continue;
        }
        parts.push(seg);
    }
    const joinedBody = parts.join("/");
    if (prefix === "/")
        return `/${joinedBody}`;
    if (prefix)
        return `${prefix}/${joinedBody}`;
    return joinedBody || ".";
}
/**
 * Relative path from `from` (a directory) to `to`, or `to` unchanged when it
 * escapes above `from`. Mirrors node:path.relative for the compaction use
 * (relativizing tool file paths against cwd).
 */
export function relative(from, to) {
    const fromNorm = normalizePath(normalizeSep(from));
    const toNorm = normalizePath(normalizeSep(to));
    const fromParts = fromNorm === "/" ? [] : fromNorm.split("/").filter(Boolean);
    const toParts = toNorm === "/" ? [] : toNorm.split("/").filter(Boolean);
    let i = 0;
    while (i < fromParts.length && i < toParts.length && fromParts[i] === toParts[i])
        i++;
    const ups = fromParts.length - i;
    const rel = [...Array(ups).fill(".."), ...toParts.slice(i)].join("/");
    return rel;
}
