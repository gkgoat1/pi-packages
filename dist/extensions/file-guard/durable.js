/**
 * File Guard — pi-durable entrypoint.
 *
 * Exposes the guard's core policy (path extraction + allowed-set matching) as
 * a durable extension: a `ToolTask` hook guards every tool call (model-issued
 * and nested), and a prompt section lists the allowed paths. Unlike the
 * pi-coding-agent extension, durable hooks cannot open interactive dialogs,
 * so guard decisions fail closed unless the host supplies an `approve` hook
 * (a UI, a policy service, a message queue). Approvals are remembered per
 * conversation for the process lifetime; a restart re-asks. This module is
 * runtime-agnostic (no Node imports), so it also works in Worker-hosted
 * harnesses.
 */
import { AgentDoc, defineExtension, hook, section, ToolTask } from "@earendil-works/pi-durable";
import { extractToolPaths } from "./src/extract-paths.js";
import { globMatch } from "./src/paths-pure.js";
const HAS_MAGIC = /[*?[\]{}]/;
function normalizeSlashes(p) {
    return p.replace(/\\/g, "/");
}
function isAbsolutePath(p) {
    return p.startsWith("/") || /^[A-Za-z]:\//.test(p);
}
/** Resolve `input` against `cwd` with POSIX semantics, folding `.`/`..`; no symlink resolution. */
export function resolveGuardPath(input, cwd) {
    const slashed = normalizeSlashes(input);
    const joined = isAbsolutePath(slashed) ? slashed : `${normalizeSlashes(cwd).replace(/\/+$/, "")}/${slashed}`;
    const drive = joined.match(/^[A-Za-z]:/)?.[0] ?? "";
    const rest = drive ? joined.slice(drive.length) : joined;
    const absolute = rest.startsWith("/");
    const out = [];
    for (const part of rest.split("/")) {
        if (part === "" || part === ".")
            continue;
        if (part === "..") {
            if (out.length > 0)
                out.pop();
            continue;
        }
        out.push(part);
    }
    return `${drive}${absolute ? "/" : ""}${out.join("/")}`;
}
function relativeTo(cwd, absPath) {
    const root = resolveGuardPath(cwd, "/");
    return absPath === root ? "." : absPath.startsWith(`${root}/`) ? absPath.slice(root.length + 1) : undefined;
}
function patternAllows(pattern, absPath, rawInput, cwd) {
    const p = normalizeSlashes(pattern);
    if (!HAS_MAGIC.test(p)) {
        const target = resolveGuardPath(p, cwd);
        return absPath === target || absPath.startsWith(`${target}/`);
    }
    if (globMatch(p, absPath) || globMatch(p, normalizeSlashes(rawInput)))
        return true;
    const rel = relativeTo(cwd, absPath);
    if (rel !== undefined && globMatch(p, rel))
        return true;
    const base = absPath.split("/").pop();
    return base !== undefined && globMatch(p, base);
}
export function createFileGuardDurableExtension(options = {}) {
    const enabled = options.enabled === true;
    const guardEnabled = options.guardEnabled !== false;
    const viewMode = options.viewMode === true;
    const allowedPaths = options.allowedPaths ?? [];
    /** Process-lifetime decisions, keyed by conversation id. */
    const sessions = new Map();
    const decisionsFor = (conversationId) => {
        let session = sessions.get(conversationId);
        if (!session) {
            session = { allowed: new Set(), denied: new Set() };
            sessions.set(conversationId, session);
        }
        return session;
    };
    const emitView = (entry, api, context) => {
        if (!viewMode)
            return;
        try {
            options.onView?.(entry, api.conversationId, context);
        }
        catch {
            // A view sink must never break tool execution.
        }
    };
    const cwdOf = async (api, context) => {
        const agent = await api.snapshot(AgentDoc, api.conversationId, context);
        return agent?.cwd ?? "/";
    };
    const extension = defineExtension({
        name: "file-guard",
        sections: [
            section("file-guard", () => {
                if (!enabled || !guardEnabled)
                    return undefined;
                const lines = [
                    "Filesystem access is guarded: tool calls may only touch paths matching the allowed patterns below; other paths are blocked or require host approval.",
                    "Allowed path patterns:",
                    ...(allowedPaths.length > 0 ? allowedPaths.map((p) => `- ${p}`) : ["(none)"]),
                    options.approve
                        ? "Access outside this set may be approved by the host per call or for the session."
                        : "Paths outside this set are blocked; do not retry them with alternate tools.",
                ];
                return lines.join("\n");
            }),
        ],
        hooks: [
            hook(ToolTask, {
                beforeTool: async (call, api, context) => {
                    if (!enabled)
                        return undefined;
                    const extracted = extractToolPaths(call.name, call.arguments, "");
                    const paths = extracted?.paths ?? [];
                    if (!guardEnabled || paths.length === 0) {
                        emitView({ phase: "decision", tool: call.name, timestamp: Date.now(), paths, decision: "allowed", nested: call.parent !== undefined }, api, context);
                        return undefined;
                    }
                    const cwd = await cwdOf(api, context);
                    const session = decisionsFor(api.conversationId);
                    const deniedEarlier = [];
                    const needsDecision = [];
                    for (const raw of paths) {
                        const abs = resolveGuardPath(raw, cwd);
                        if (session.denied.has(abs)) {
                            deniedEarlier.push(raw);
                            continue;
                        }
                        if (session.allowed.has(abs))
                            continue;
                        if (allowedPaths.some((p) => patternAllows(p, abs, raw, cwd)))
                            continue;
                        needsDecision.push(raw);
                    }
                    if (deniedEarlier.length > 0) {
                        emitView({ phase: "decision", tool: call.name, timestamp: Date.now(), paths: deniedEarlier, decision: "denied", nested: call.parent !== undefined }, api, context);
                        return { block: `File Guard: denied earlier this session: ${deniedEarlier.join(", ")}` };
                    }
                    if (needsDecision.length === 0) {
                        emitView({ phase: "decision", tool: call.name, timestamp: Date.now(), paths, decision: "allowed", nested: call.parent !== undefined }, api, context);
                        return undefined;
                    }
                    const approver = options.approve;
                    if (!approver) {
                        emitView({ phase: "decision", tool: call.name, timestamp: Date.now(), paths: needsDecision, decision: "blocked", nested: call.parent !== undefined }, api, context);
                        return {
                            block: `File Guard: ${call.name} touches paths outside the allowed set: ${needsDecision.join(", ")}. No host approval hook is configured, so the call is blocked.`,
                        };
                    }
                    const approval = await approver({
                        tool: call.name,
                        reason: extracted?.reason ?? `${call.name} tool`,
                        paths: needsDecision,
                        arguments: call.arguments,
                        nested: call.parent !== undefined,
                    }, api, context);
                    if (approval === true || approval === "session") {
                        if (approval === "session")
                            for (const raw of needsDecision)
                                session.allowed.add(resolveGuardPath(raw, cwd));
                        emitView({ phase: "decision", tool: call.name, timestamp: Date.now(), paths: needsDecision, decision: "approved", nested: call.parent !== undefined }, api, context);
                        return undefined;
                    }
                    for (const raw of needsDecision)
                        session.denied.add(resolveGuardPath(raw, cwd));
                    emitView({ phase: "decision", tool: call.name, timestamp: Date.now(), paths: needsDecision, decision: "blocked", nested: call.parent !== undefined }, api, context);
                    return { block: `File Guard: access denied by the host approval hook: ${needsDecision.join(", ")}` };
                },
                afterTool: (call, result, api, context) => {
                    if (!enabled)
                        return undefined;
                    const paths = extractToolPaths(call.name, call.arguments, "")?.paths ?? [];
                    emitView({ phase: "result", tool: call.name, timestamp: Date.now(), paths, isError: result.isError === true, nested: call.parent !== undefined }, api, context);
                    return undefined;
                },
            }),
        ],
    });
    return extension;
}
export default createFileGuardDurableExtension;
