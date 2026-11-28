/**
 * RelayedExecutionEnv: an ExecutionEnv whose operations are RPCs over a
 * RelayTransport to a dev box running `serveEnvRelay`. Runtime-agnostic (no
 * Node imports), so it runs in Cloudflare Workers and browsers as well as
 * Node.
 *
 * Semantics:
 * - Pure reads that fail because the connection dropped before any answer are
 *   retried once over a fresh connection. Exec and mutating operations are
 *   never retried (they may have started server-side); they reject with a
 *   RelayConnectionError, which the durable harness turns into the call's
 *   error result and FallbackExecutionEnv uses for its circuit breaker.
 * - Context cancellation sends a `cancel` frame; the local call resolves
 *   `aborted` regardless of the server's reply.
 * - File watching is not relayed (v1): `watch()` reports `not_supported`.
 */
import { err, FileError, ok, } from "@earendil-works/pi-durable/env";
import { RELAY_PROTOCOL_VERSION } from "./protocol.js";
import { decodeResult, decodeValue, encodeValue } from "./serialize.js";
import { RelayConnectionError } from "./transport.js";
const NOT_WATCHING = err(new FileError("not_supported", "env relay v1 does not carry file watching; watch through the server's environment directly"));
export class RelayedExecutionEnv {
    id;
    cwd;
    options;
    connection;
    connecting;
    constructor(options) {
        this.options = options;
        this.id = options.id;
        this.cwd = options.cwd;
    }
    // ── Connection management ────────────────────────────────────────────────
    async ensureConnected() {
        if (this.connection)
            return this.connection;
        this.connecting ??= this.handshake().finally(() => {
            this.connecting = undefined;
        });
        return this.connecting;
    }
    async handshake() {
        const transport = await this.options.connect();
        const connection = { transport, nextRequestId: 1, pending: new Map(), handles: new Map(), nextHandleId: 1 };
        const hello = await new Promise((resolve, reject) => {
            transport.onMessage = (frame) => resolve(frame);
            transport.onClose = (reason) => reject(new RelayConnectionError(`relay closed during handshake: ${reason}`));
            transport.send({
                type: "hello",
                protocol: RELAY_PROTOCOL_VERSION,
                ...(this.options.token === undefined ? {} : { token: this.options.token }),
            });
        });
        if (hello.type !== "hello" || hello.protocol !== RELAY_PROTOCOL_VERSION) {
            transport.close();
            throw new RelayConnectionError("relay handshake failed: unexpected reply", { retryable: false });
        }
        if (hello.error !== undefined) {
            transport.close();
            throw new RelayConnectionError(`relay handshake rejected: ${hello.error}`, { retryable: false });
        }
        if (hello.envId !== undefined && hello.envId !== this.id) {
            transport.close();
            throw new RelayConnectionError(`relay env id mismatch: expected ${this.id}, server reported ${hello.envId}`, { retryable: false });
        }
        transport.onMessage = (frame) => this.dispatch(connection, frame);
        transport.onClose = (reason) => this.drop(connection, new RelayConnectionError(`relay connection closed: ${reason}`));
        this.connection = connection;
        return connection;
    }
    dispatch(connection, frame) {
        if (frame.type === "res") {
            const pending = connection.pending.get(frame.id);
            if (!pending)
                return;
            connection.pending.delete(frame.id);
            pending.resolve(frame);
        }
        else if (frame.type === "exec-output") {
            const pending = connection.pending.get(frame.id);
            if (!pending)
                return;
            pending.touched = true;
            pending.onExecOutput?.(frame.stream, frame.text);
        }
    }
    drop(connection, error) {
        if (this.connection === connection)
            this.connection = undefined;
        for (const pending of connection.pending.values())
            pending.reject(error);
        connection.pending.clear();
    }
    /** One RPC. `pure` calls are retried once over a fresh connection after a pre-answer drop. */
    async call(op, args, context, options) {
        let retried = false;
        for (;;) {
            let connection;
            try {
                connection = await this.ensureConnected();
            }
            catch (error) {
                if (options.pure && !retried && error instanceof RelayConnectionError && error.retryable) {
                    retried = true;
                    continue;
                }
                throw error;
            }
            const id = connection.nextRequestId++;
            const response = await new Promise((resolve, reject) => {
                const pending = { resolve, reject, touched: false, ...(options.onExecOutput ? { onExecOutput: options.onExecOutput } : {}) };
                connection.pending.set(id, pending);
                const onAbort = () => {
                    connection.pending.delete(id);
                    try {
                        connection.transport.send({ type: "cancel", id });
                    }
                    catch {
                        // The cancel is best-effort; the local call is already done.
                    }
                    // Aborts resolve an `aborted` Result on the op's error channel, per the ExecutionEnv contract.
                    const errorKind = options.errorKind ?? "file";
                    resolve({
                        type: "res",
                        id,
                        ok: false,
                        error: { kind: errorKind, code: "aborted", message: "operation aborted" },
                    });
                };
                if (context.abortSignal?.aborted) {
                    onAbort();
                    return;
                }
                context.abortSignal?.addEventListener("abort", onAbort, { once: true });
                try {
                    connection.transport.send({ type: "req", id, op, args: args.map(encodeValue) });
                }
                catch (error) {
                    connection.pending.delete(id);
                    reject(error instanceof Error ? error : new RelayConnectionError(String(error)));
                }
                const cleanup = () => context.abortSignal?.removeEventListener("abort", onAbort);
                const wrappedResolve = pending.resolve;
                pending.resolve = (value) => {
                    cleanup();
                    wrappedResolve(value);
                };
                const wrappedReject = pending.reject;
                pending.reject = (error) => {
                    cleanup();
                    wrappedReject(error);
                };
            }).catch((error) => {
                if (options.pure && !retried && error instanceof RelayConnectionError)
                    return undefined;
                throw error;
            });
            if (response === undefined) {
                retried = true;
                continue;
            }
            // SAFETY: the server tags errors by kind and each op only produces its
            // declared channel (FileError for fs ops, ExecutionError for exec).
            return decodeResult(response);
        }
    }
    // ── FileSystem ───────────────────────────────────────────────────────────
    absolutePath(path, context) {
        return this.call("absolutePath", [path], context, { pure: true });
    }
    joinPath(parts, context) {
        return this.call("joinPath", [parts], context, { pure: true });
    }
    canonicalPath(path, context) {
        return this.call("canonicalPath", [path], context, { pure: true });
    }
    readTextFile(path, context) {
        return this.call("readTextFile", [path], context, { pure: true });
    }
    readTextLines(path, options, context) {
        return this.call("readTextLines", [path, options], context, { pure: true });
    }
    readBinaryFile(path, context) {
        return this.call("readBinaryFile", [path], context, { pure: true });
    }
    writeFile(path, content, context) {
        return this.call("writeFile", [path, content], context, { pure: false });
    }
    appendFile(path, content, context) {
        return this.call("appendFile", [path, content], context, { pure: false });
    }
    truncateFile(path, size, context) {
        return this.call("truncateFile", [path, size], context, { pure: false });
    }
    flushFile(path, context) {
        return this.call("flushFile", [path], context, { pure: false });
    }
    renameFile(sourcePath, destinationPath, context) {
        return this.call("renameFile", [sourcePath, destinationPath], context, { pure: false });
    }
    fileInfo(path, context) {
        return this.call("fileInfo", [path], context, { pure: true });
    }
    listDir(path, context) {
        return this.call("listDir", [path], context, { pure: true });
    }
    async listFiles(path, options, context) {
        return this.call("listFiles", [path, options], context, { pure: true });
    }
    exists(path, context) {
        return this.call("exists", [path], context, { pure: true });
    }
    createDir(path, options, context) {
        return this.call("createDir", [path, options], context, { pure: false });
    }
    remove(path, options, context) {
        return this.call("remove", [path, options], context, { pure: false });
    }
    createTempDir(prefix, context) {
        return this.call("createTempDir", [prefix], context, { pure: false });
    }
    createTempFile(options, context) {
        return this.call("createTempFile", [options], context, { pure: false });
    }
    watch(_targets, _onChange, _context) {
        return Promise.resolve(NOT_WATCHING);
    }
    // ── Handle-based readers ─────────────────────────────────────────────────
    async openHandle(op, args, context) {
        return this.call(op, args, context, { pure: false });
    }
    remoteReader(handleResult, methods, closeOp, context) {
        if (!handleResult.ok)
            return handleResult;
        const handle = handleResult.value.handle;
        const api = methods(handle);
        return ok({
            ...api,
            close: async (closeContext) => {
                await this.call(closeOp, [handle], closeContext ?? context, { pure: true });
            },
        });
    }
    async openBinaryReader(path, options, context) {
        const handle = await this.openHandle("openBinaryReader", [path, options], context);
        return this.remoteReader(handle, (h) => ({
            info: (ctx) => this.call("binaryReader.info", [h], ctx, { pure: true }),
            read: (offset, length, ctx) => this.call("binaryReader.read", [h, offset, length], ctx, { pure: true }),
            scanLines: (scanOptions, ctx) => this.call("binaryReader.scanLines", [h, scanOptions], ctx, { pure: true }),
        }), "binaryReader.close", context);
    }
    async openTextLineReader(path, context) {
        const handle = await this.openHandle("openTextLineReader", [path], context);
        return this.remoteReader(handle, (h) => ({
            readLine: (ctx) => this.call("textLineReader.readLine", [h], ctx, { pure: true }),
        }), "textLineReader.close", context);
    }
    async openDirReader(path, context) {
        const handle = await this.openHandle("openDirReader", [path], context);
        return this.remoteReader(handle, (h) => ({
            next: (maxEntries, ctx) => this.call("dirReader.next", [h, maxEntries], ctx, { pure: true }),
        }), "dirReader.close", context);
    }
    // ── Shell ────────────────────────────────────────────────────────────────
    async exec(command, options, context) {
        const wireOptions = options === undefined ? undefined : { ...options, onOutput: undefined };
        const result = await this.call("exec", [typeof command === "string" ? command : [...command], wireOptions], context, {
            pure: false,
            errorKind: "exec",
            ...(options?.onOutput
                ? {
                    onExecOutput: (stream, text) => {
                        options.onOutput?.(text, context, { stream });
                    },
                }
                : {}),
        });
        return result;
    }
    async cleanup(context) {
        const connection = this.connection;
        if (!connection)
            return;
        this.connection = undefined;
        try {
            await this.call("cleanup", [], context, { pure: false });
        }
        catch {
            // Closing anyway.
        }
        connection.transport.close();
    }
}
export { RelayConnectionError, decodeValue };
