/**
 * Server side of the env relay: expose one `ExecutionEnv` (NodeExecutionEnv,
 * pi-env's LocalExecutionEnv, GondolinExecutionEnv, …) over a RelayTransport.
 * The dev box typically dials OUT to a Cloudflare Worker's WebSocket endpoint,
 * so no inbound connectivity is needed.
 *
 * Security: optional bearer token, optional root jail (paths must resolve
 * under `root`), optional read-only mode (no writes, no exec).
 */
import { BACKGROUND_CONTEXT, withCancel } from "@earendil-works/chord/context";
import { err, ok, FileError, } from "@earendil-works/pi-durable/env";
import { RELAY_PROTOCOL_VERSION } from "./protocol.js";
import { encodeResult, serializeError } from "./serialize.js";
const WRITE_OPS = new Set(["writeFile", "appendFile", "truncateFile", "renameFile", "createDir", "remove", "createTempDir", "createTempFile"]);
/** Ops whose first argument is a path (checked against the jail). */
const PATH_OPS = new Set([
    "absolutePath", "canonicalPath", "readTextFile", "readTextLines", "readBinaryFile", "writeFile", "appendFile",
    "truncateFile", "flushFile", "renameFile", "fileInfo", "listDir", "listFiles", "exists", "createDir", "remove",
    "openBinaryReader", "openTextLineReader", "openDirReader",
]);
export function serveEnvRelay(env, transport, options = {}) {
    let handshaken = false;
    const readers = new Map();
    let nextHandle = 1;
    const inFlight = new Map();
    const send = (frame) => transport.send(frame);
    const respond = (id, result) => {
        const encoded = encodeResult(result);
        send({ type: "res", id, ok: encoded.ok, value: encoded.value, error: encoded.error });
    };
    const fail = (id, error) => {
        send({ type: "res", id, ok: false, error: serializeError(error) });
    };
    const jailCheck = async (path, context) => {
        if (options.root === undefined || typeof path !== "string")
            return undefined;
        const resolved = await env.absolutePath(path, context);
        if (!resolved.ok)
            return resolved.error;
        const root = options.root.replace(/\/+$/, "");
        if (resolved.value !== root && !resolved.value.startsWith(`${root}/`)) {
            return new FileError("permission_denied", `path escapes the relay root ${root}`, path);
        }
        return undefined;
    };
    const callContext = (request) => {
        const { context, cancel } = withCancel(BACKGROUND_CONTEXT);
        inFlight.set(request.id, { cancel });
        return context;
    };
    const dispatch = async (request) => {
        const { id, op, args } = request;
        try {
            if (options.readOnly && (WRITE_OPS.has(op) || op === "exec")) {
                fail(id, new FileError("permission_denied", `relay is read-only: ${op}`));
                return;
            }
            if (PATH_OPS.has(op)) {
                const violation = await jailCheck(args[0], BACKGROUND_CONTEXT);
                if (violation) {
                    respond(id, err(violation));
                    return;
                }
            }
            const context = callContext(request);
            try {
                await run(request, context);
            }
            finally {
                inFlight.delete(id);
            }
        }
        catch (error) {
            fail(id, error);
        }
    };
    const run = async (request, context) => {
        const { id, op, args } = request;
        switch (op) {
            case "exec": {
                const [command, execOptions] = args;
                const result = await env.exec(command, {
                    ...execOptions,
                    onOutput: (text, _ctx, info) => {
                        send({ type: "exec-output", id, stream: info.stream, text });
                    },
                }, context);
                respond(id, result);
                return;
            }
            case "openBinaryReader":
            case "openTextLineReader":
            case "openDirReader": {
                const opened = (await env[op](...args, context));
                if (!opened.ok) {
                    respond(id, opened);
                    return;
                }
                const handle = nextHandle++;
                readers.set(handle, opened.value);
                respond(id, { ok: true, value: { handle } });
                return;
            }
            case "cleanup": {
                for (const reader of readers.values())
                    await reader.close(context).catch(() => { });
                readers.clear();
                respond(id, { ok: true, value: undefined });
                return;
            }
            default:
                break;
        }
        // Reader method ops: "binaryReader.read" etc., args[0] is the handle.
        const readerMatch = /^(binaryReader|textLineReader|dirReader)\.(\w+)$/.exec(op);
        if (readerMatch) {
            const reader = readers.get(args[0]);
            if (!reader) {
                fail(id, new FileError("invalid", `unknown reader handle ${String(args[0])}`));
                return;
            }
            if (readerMatch[2] === "close") {
                readers.delete(args[0]);
                await reader.close(context);
                respond(id, ok(undefined));
                return;
            }
            // Reader method tables; each method takes the wire args then the context.
            let result;
            if (readerMatch[1] === "binaryReader" && "read" in reader) {
                const binary = reader;
                if (readerMatch[2] === "info")
                    result = await binary.info(context);
                else if (readerMatch[2] === "read")
                    result = await binary.read(args[1], args[2], context);
                else
                    result = await binary.scanLines(args[1], context);
            }
            else if (readerMatch[1] === "textLineReader" && "readLine" in reader) {
                result = await reader.readLine(context);
            }
            else if (readerMatch[1] === "dirReader" && "next" in reader) {
                result = await reader.next(args[1], context);
            }
            else {
                fail(id, new Error(`unknown reader op: ${op}`));
                return;
            }
            respond(id, result);
            return;
        }
        // Plain pass-through ops on the env, with the context appended.
        const method = OPS[op];
        if (method === undefined) {
            fail(id, new Error(`unknown relay op: ${op}`));
            return;
        }
        respond(id, await method(env, args, context));
    };
    /** Explicit op table: every relayable ExecutionEnv method except exec and the handle openers. */
    const OPS = {
        absolutePath: (e, [p], c) => e.absolutePath(p, c),
        joinPath: (e, [parts], c) => e.joinPath(parts, c),
        canonicalPath: (e, [p], c) => e.canonicalPath(p, c),
        readTextFile: (e, [p], c) => e.readTextFile(p, c),
        readTextLines: (e, [p, o], c) => e.readTextLines(p, o, c),
        readBinaryFile: (e, [p], c) => e.readBinaryFile(p, c),
        writeFile: (e, [p, content], c) => e.writeFile(p, content, c),
        appendFile: (e, [p, content], c) => e.appendFile(p, content, c),
        truncateFile: (e, [p, size], c) => e.truncateFile(p, size, c),
        flushFile: (e, [p], c) => e.flushFile(p, c),
        renameFile: (e, [from, to], c) => e.renameFile(from, to, c),
        fileInfo: (e, [p], c) => e.fileInfo(p, c),
        listDir: (e, [p], c) => e.listDir(p, c),
        exists: (e, [p], c) => e.exists(p, c),
        createDir: (e, [p, o], c) => e.createDir(p, o, c),
        remove: (e, [p, o], c) => e.remove(p, o, c),
        createTempDir: (e, [prefix], c) => e.createTempDir(prefix, c),
        createTempFile: (e, [o], c) => e.createTempFile(o, c),
        listFiles: async (e, [p, o], c) => {
            if (typeof e.listFiles !== "function")
                return err(new FileError("not_supported", "the server environment does not implement listFiles"));
            return e.listFiles(p, o, c);
        },
    };
    transport.onMessage = (raw) => {
        const frame = raw;
        if (frame.type === "hello") {
            if (frame.protocol !== RELAY_PROTOCOL_VERSION) {
                send({ type: "hello", protocol: RELAY_PROTOCOL_VERSION, error: `unsupported protocol ${String(frame.protocol)}` });
                return;
            }
            if (options.token !== undefined && frame.token !== options.token) {
                send({ type: "hello", protocol: RELAY_PROTOCOL_VERSION, error: "unauthorized" });
                return;
            }
            handshaken = true;
            send({
                type: "hello",
                protocol: RELAY_PROTOCOL_VERSION,
                envId: env.id,
                features: { listFiles: typeof env.listFiles === "function", watch: false },
            });
            return;
        }
        if (!handshaken)
            return;
        if (frame.type === "cancel") {
            inFlight.get(frame.id)?.cancel(new FileError("aborted", "cancelled by the relay client"));
            return;
        }
        if (frame.type === "req")
            void dispatch(frame);
    };
    transport.onClose = () => {
        handshaken = false;
        for (const pending of inFlight.values())
            pending.cancel(new FileError("aborted", "relay connection closed"));
        inFlight.clear();
        readers.clear();
    };
}
