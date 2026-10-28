// env-relay/src/protocol.ts
var RELAY_PROTOCOL_VERSION = 1;

// env-relay/src/relay-env.ts
import {
  err as err2,
  FileError as FileError2,
  ok as ok2
} from "@earendil-works/pi-durable/env";

// env-relay/src/serialize.ts
import { err, ok, ExecutionError, FileError } from "@earendil-works/pi-durable/env";
var BINARY_TAG = "$relay.binary";
function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function fromBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
function encodeValue(value) {
  if (value instanceof Uint8Array) return { [BINARY_TAG]: toBase64(value) };
  if (Array.isArray(value)) return value.map(encodeValue);
  if (value !== null && typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = encodeValue(item);
    return out;
  }
  return value;
}
function decodeValue(value) {
  return decodeUnknown(value);
}
function decodeUnknown(value) {
  if (Array.isArray(value)) return value.map(decodeUnknown);
  if (value !== null && typeof value === "object") {
    const record = value;
    if (typeof record[BINARY_TAG] === "string" && Object.keys(record).length === 1) return fromBase64(record[BINARY_TAG]);
    const out = {};
    for (const [key, item] of Object.entries(record)) out[key] = decodeUnknown(item);
    return out;
  }
  return value;
}
function serializeError(error) {
  if (error instanceof FileError) {
    return { kind: "file", code: error.code, message: error.message, ...error.path === void 0 ? {} : { path: error.path } };
  }
  if (error instanceof ExecutionError) {
    return {
      kind: "exec",
      code: error.code,
      message: error.message,
      ...error.spillPath === void 0 ? {} : { spillPath: error.spillPath }
    };
  }
  return { kind: "other", code: "unknown", message: error instanceof Error ? error.message : String(error) };
}
function deserializeError(serialized) {
  if (serialized.kind === "file") return new FileError(serialized.code, serialized.message, serialized.path);
  if (serialized.kind === "exec") {
    const error = new ExecutionError(serialized.code, serialized.message);
    if (serialized.spillPath !== void 0) error.spillPath = serialized.spillPath;
    return error;
  }
  return new Error(serialized.message);
}
function encodeResult(result) {
  if (result.ok) return { ok: true, value: encodeValue(result.value) };
  return { ok: false, error: serializeError(result.error) };
}
function decodeResult(response) {
  if (response.ok) return ok(decodeValue(response.value));
  return err(deserializeError(response.error ?? { kind: "other", code: "unknown", message: "missing error" }));
}

// env-relay/src/transport.ts
function createLinkedTransports() {
  const ends = [
    { onMessage: void 0, onClose: void 0, closed: false },
    { onMessage: void 0, onClose: void 0, closed: false }
  ];
  const make = (self, peer) => {
    const mine = ends[self];
    const theirs = ends[peer];
    return {
      get onMessage() {
        return mine.onMessage;
      },
      set onMessage(listener) {
        mine.onMessage = listener;
      },
      get onClose() {
        return mine.onClose;
      },
      set onClose(listener) {
        mine.onClose = listener;
      },
      send(frame) {
        if (mine.closed || theirs.closed) throw new RelayConnectionError("transport is closed");
        const copy = JSON.parse(JSON.stringify(frame));
        queueMicrotask(() => theirs.onMessage?.(copy));
      },
      close() {
        if (mine.closed) return;
        mine.closed = true;
        queueMicrotask(() => theirs.onClose?.("peer closed"));
      }
    };
  };
  return [make(0, 1), make(1, 0)];
}
var RelayConnectionError = class extends Error {
  /** False for handshake rejections (auth, protocol, env-id mismatch): reconnecting will not help. */
  retryable;
  constructor(message, options) {
    super(message, options);
    this.name = "RelayConnectionError";
    this.retryable = options?.retryable ?? true;
  }
};

// env-relay/src/relay-env.ts
var NOT_WATCHING = err2(
  new FileError2("not_supported", "env relay v1 does not carry file watching; watch through the server's environment directly")
);
var RelayedExecutionEnv = class {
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
    if (this.connection) return this.connection;
    this.connecting ??= this.handshake().finally(() => {
      this.connecting = void 0;
    });
    return this.connecting;
  }
  async handshake() {
    const transport = await this.options.connect();
    const connection = { transport, nextRequestId: 1, pending: /* @__PURE__ */ new Map(), handles: /* @__PURE__ */ new Map(), nextHandleId: 1 };
    const hello = await new Promise((resolve, reject) => {
      transport.onMessage = (frame) => resolve(frame);
      transport.onClose = (reason) => reject(new RelayConnectionError(`relay closed during handshake: ${reason}`));
      transport.send({
        type: "hello",
        protocol: RELAY_PROTOCOL_VERSION,
        ...this.options.token === void 0 ? {} : { token: this.options.token }
      });
    });
    if (hello.type !== "hello" || hello.protocol !== RELAY_PROTOCOL_VERSION) {
      transport.close();
      throw new RelayConnectionError("relay handshake failed: unexpected reply", { retryable: false });
    }
    if (hello.error !== void 0) {
      transport.close();
      throw new RelayConnectionError(`relay handshake rejected: ${hello.error}`, { retryable: false });
    }
    if (hello.envId !== void 0 && hello.envId !== this.id) {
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
      if (!pending) return;
      connection.pending.delete(frame.id);
      pending.resolve(frame);
    } else if (frame.type === "exec-output") {
      const pending = connection.pending.get(frame.id);
      if (!pending) return;
      pending.touched = true;
      pending.onExecOutput?.(frame.stream, frame.text);
    }
  }
  drop(connection, error) {
    if (this.connection === connection) this.connection = void 0;
    for (const pending of connection.pending.values()) pending.reject(error);
    connection.pending.clear();
  }
  /** One RPC. `pure` calls are retried once over a fresh connection after a pre-answer drop. */
  async call(op, args, context, options) {
    let retried = false;
    for (; ; ) {
      let connection;
      try {
        connection = await this.ensureConnected();
      } catch (error) {
        if (options.pure && !retried && error instanceof RelayConnectionError && error.retryable) {
          retried = true;
          continue;
        }
        throw error;
      }
      const id = connection.nextRequestId++;
      const response = await new Promise((resolve, reject) => {
        const pending = { resolve, reject, touched: false, ...options.onExecOutput ? { onExecOutput: options.onExecOutput } : {} };
        connection.pending.set(id, pending);
        const onAbort = () => {
          connection.pending.delete(id);
          try {
            connection.transport.send({ type: "cancel", id });
          } catch {
          }
          const errorKind = options.errorKind ?? "file";
          resolve({
            type: "res",
            id,
            ok: false,
            error: { kind: errorKind, code: "aborted", message: "operation aborted" }
          });
        };
        if (context.abortSignal?.aborted) {
          onAbort();
          return;
        }
        context.abortSignal?.addEventListener("abort", onAbort, { once: true });
        try {
          connection.transport.send({ type: "req", id, op, args: args.map(encodeValue) });
        } catch (error) {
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
        if (options.pure && !retried && error instanceof RelayConnectionError) return void 0;
        throw error;
      });
      if (response === void 0) {
        retried = true;
        continue;
      }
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
    if (!handleResult.ok) return handleResult;
    const handle = handleResult.value.handle;
    const api = methods(handle);
    return ok2({
      ...api,
      close: async (closeContext) => {
        await this.call(closeOp, [handle], closeContext ?? context, { pure: true });
      }
    });
  }
  async openBinaryReader(path, options, context) {
    const handle = await this.openHandle("openBinaryReader", [path, options], context);
    return this.remoteReader(
      handle,
      (h) => ({
        info: (ctx) => this.call("binaryReader.info", [h], ctx, { pure: true }),
        read: (offset, length, ctx) => this.call("binaryReader.read", [h, offset, length], ctx, { pure: true }),
        scanLines: (scanOptions, ctx) => this.call("binaryReader.scanLines", [h, scanOptions], ctx, { pure: true })
      }),
      "binaryReader.close",
      context
    );
  }
  async openTextLineReader(path, context) {
    const handle = await this.openHandle("openTextLineReader", [path], context);
    return this.remoteReader(
      handle,
      (h) => ({
        readLine: (ctx) => this.call("textLineReader.readLine", [h], ctx, { pure: true })
      }),
      "textLineReader.close",
      context
    );
  }
  async openDirReader(path, context) {
    const handle = await this.openHandle("openDirReader", [path], context);
    return this.remoteReader(
      handle,
      (h) => ({
        next: (maxEntries, ctx) => this.call("dirReader.next", [h, maxEntries], ctx, { pure: true })
      }),
      "dirReader.close",
      context
    );
  }
  // ── Shell ────────────────────────────────────────────────────────────────
  async exec(command, options, context) {
    const wireOptions = options === void 0 ? void 0 : { ...options, onOutput: void 0 };
    const result = await this.call(
      "exec",
      [typeof command === "string" ? command : [...command], wireOptions],
      context,
      {
        pure: false,
        errorKind: "exec",
        ...options?.onOutput ? {
          onExecOutput: (stream, text) => {
            options.onOutput?.(text, context, { stream });
          }
        } : {}
      }
    );
    return result;
  }
  async cleanup(context) {
    const connection = this.connection;
    if (!connection) return;
    this.connection = void 0;
    try {
      await this.call("cleanup", [], context, { pure: false });
    } catch {
    }
    connection.transport.close();
  }
};

// env-relay/src/fallback.ts
import {
  FileError as FileError3
} from "@earendil-works/pi-durable/env";
function isConnectionFailure(error) {
  return error instanceof RelayConnectionError;
}
var FallbackExecutionEnv = class {
  options;
  backend = "primary";
  failures = 0;
  openedAt = 0;
  constructor(options) {
    this.options = options;
  }
  get id() {
    return this.active().id;
  }
  get cwd() {
    return this.active().cwd;
  }
  /** Which backend currently serves operations. */
  get activeBackend() {
    return this.backend;
  }
  active() {
    return this.backend === "primary" ? this.options.primary : this.options.fallback;
  }
  noteFailure(error) {
    if (!isConnectionFailure(error)) return;
    this.failures += 1;
    const threshold = this.options.failureThreshold ?? 1;
    if (this.backend === "primary" && this.failures >= threshold) {
      this.backend = "fallback";
      this.openedAt = Date.now();
      this.options.onSwitch?.("fallback", error);
    }
  }
  noteSuccess() {
    this.failures = 0;
    if (this.backend === "fallback") {
      this.backend = "primary";
      this.options.onSwitch?.("primary", void 0);
    }
  }
  /** Half-open: after the probe interval, try the primary for one operation. */
  pick() {
    if (this.backend === "fallback" && Date.now() - this.openedAt >= (this.options.probeIntervalMs ?? 3e4)) {
      return this.options.primary;
    }
    return this.active();
  }
  /** Run a pure read, retrying once on the fallback after a connection failure. */
  async read(op) {
    const first = this.pick();
    let result;
    try {
      result = await op(first);
    } catch (error) {
      this.noteFailure(error);
      if (!isConnectionFailure(error) || first !== this.options.primary) throw error;
      const second = await op(this.options.fallback);
      return second;
    }
    if (first === this.options.primary && result.ok) this.noteSuccess();
    if (!result.ok && first === this.options.primary && result.error.message.includes("relay")) {
      return op(this.options.fallback);
    }
    return result;
  }
  /** Run a mutating op or exec: fail over the circuit, never replay. */
  async write(op) {
    const target = this.pick();
    try {
      const result = await op(target);
      if (target === this.options.primary && result.ok) this.noteSuccess();
      return result;
    } catch (error) {
      this.noteFailure(error);
      throw error;
    }
  }
  // ── FileSystem ───────────────────────────────────────────────────────────
  absolutePath(path, context) {
    return this.read((env) => env.absolutePath(path, context));
  }
  joinPath(parts, context) {
    return this.read((env) => env.joinPath(parts, context));
  }
  canonicalPath(path, context) {
    return this.read((env) => env.canonicalPath(path, context));
  }
  readTextFile(path, context) {
    return this.read((env) => env.readTextFile(path, context));
  }
  readTextLines(path, options, context) {
    return this.read((env) => env.readTextLines(path, options, context));
  }
  readBinaryFile(path, context) {
    return this.read((env) => env.readBinaryFile(path, context));
  }
  fileInfo(path, context) {
    return this.read((env) => env.fileInfo(path, context));
  }
  listDir(path, context) {
    return this.read((env) => env.listDir(path, context));
  }
  listFiles(path, options, context) {
    return this.read((env) => {
      if (typeof env.listFiles !== "function") {
        return Promise.resolve({ ok: false, error: new FileError3("not_supported", "environment does not implement listFiles") });
      }
      return env.listFiles(path, options, context);
    });
  }
  exists(path, context) {
    return this.read((env) => env.exists(path, context));
  }
  openBinaryReader(path, options, context) {
    return this.read((env) => env.openBinaryReader(path, options, context));
  }
  openTextLineReader(path, context) {
    return this.read((env) => env.openTextLineReader(path, context));
  }
  openDirReader(path, context) {
    return this.read((env) => env.openDirReader(path, context));
  }
  watch(targets, onChange, context) {
    return this.read((env) => env.watch(targets, onChange, context));
  }
  writeFile(path, content, context) {
    return this.write((env) => env.writeFile(path, content, context));
  }
  appendFile(path, content, context) {
    return this.write((env) => env.appendFile(path, content, context));
  }
  truncateFile(path, size, context) {
    return this.write((env) => env.truncateFile(path, size, context));
  }
  flushFile(path, context) {
    return this.write((env) => env.flushFile(path, context));
  }
  renameFile(sourcePath, destinationPath, context) {
    return this.write((env) => env.renameFile(sourcePath, destinationPath, context));
  }
  createDir(path, options, context) {
    return this.write((env) => env.createDir(path, options, context));
  }
  remove(path, options, context) {
    return this.write((env) => env.remove(path, options, context));
  }
  createTempDir(prefix, context) {
    return this.write((env) => env.createTempDir(prefix, context));
  }
  createTempFile(options, context) {
    return this.write((env) => env.createTempFile(options, context));
  }
  exec(command, options, context) {
    return this.write((env) => env.exec(command, options, context));
  }
  async cleanup(context) {
    await this.options.primary.cleanup(context).catch(() => {
    });
    await this.options.fallback.cleanup(context).catch(() => {
    });
  }
};

// env-relay/src/websocket.ts
function webSocketTransport(socket) {
  const transport = {
    onMessage: void 0,
    onClose: void 0,
    send(frame) {
      if (socket.readyState !== 1) throw new RelayConnectionError("websocket is not open");
      socket.send(JSON.stringify(frame));
    },
    close() {
      socket.close(1e3, "env relay done");
    }
  };
  socket.addEventListener("message", (event) => {
    if (typeof event.data !== "string") return;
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
function connectWebSocketRelay(url, options = {}) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const timer = setTimeout(() => {
      socket.close();
      reject(new RelayConnectionError(`websocket connect to ${url} timed out`));
    }, options.timeoutMs ?? 1e4);
    socket.addEventListener("open", () => {
      clearTimeout(timer);
      resolve(webSocketTransport(socket));
    });
    socket.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new RelayConnectionError(`websocket connect to ${url} failed`));
    });
  });
}

// env-relay/src/testing.ts
import {
  err as err4,
  ok as ok4,
  ExecutionError as ExecutionError4,
  FileError as FileError5
} from "@earendil-works/pi-durable/env";

// env-relay/src/serve.ts
import { BACKGROUND_CONTEXT, withCancel } from "@earendil-works/chord/context";
import {
  err as err3,
  ok as ok3,
  FileError as FileError4
} from "@earendil-works/pi-durable/env";
var WRITE_OPS = /* @__PURE__ */ new Set(["writeFile", "appendFile", "truncateFile", "renameFile", "createDir", "remove", "createTempDir", "createTempFile"]);
var PATH_OPS = /* @__PURE__ */ new Set([
  "absolutePath",
  "canonicalPath",
  "readTextFile",
  "readTextLines",
  "readBinaryFile",
  "writeFile",
  "appendFile",
  "truncateFile",
  "flushFile",
  "renameFile",
  "fileInfo",
  "listDir",
  "listFiles",
  "exists",
  "createDir",
  "remove",
  "openBinaryReader",
  "openTextLineReader",
  "openDirReader"
]);
function serveEnvRelay(env, transport, options = {}) {
  let handshaken = false;
  const readers = /* @__PURE__ */ new Map();
  let nextHandle = 1;
  const inFlight = /* @__PURE__ */ new Map();
  const send = (frame) => transport.send(frame);
  const respond = (id, result) => {
    const encoded = encodeResult(result);
    send({ type: "res", id, ok: encoded.ok, value: encoded.value, error: encoded.error });
  };
  const fail = (id, error) => {
    send({ type: "res", id, ok: false, error: serializeError(error) });
  };
  const jailCheck = async (path, context) => {
    if (options.root === void 0 || typeof path !== "string") return void 0;
    const resolved = await env.absolutePath(path, context);
    if (!resolved.ok) return resolved.error;
    const root = options.root.replace(/\/+$/, "");
    if (resolved.value !== root && !resolved.value.startsWith(`${root}/`)) {
      return new FileError4("permission_denied", `path escapes the relay root ${root}`, path);
    }
    return void 0;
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
        fail(id, new FileError4("permission_denied", `relay is read-only: ${op}`));
        return;
      }
      if (PATH_OPS.has(op)) {
        const violation = await jailCheck(args[0], BACKGROUND_CONTEXT);
        if (violation) {
          respond(id, err3(violation));
          return;
        }
      }
      const context = callContext(request);
      try {
        await run(request, context);
      } finally {
        inFlight.delete(id);
      }
    } catch (error) {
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
          }
        }, context);
        respond(id, result);
        return;
      }
      case "openBinaryReader":
      case "openTextLineReader":
      case "openDirReader": {
        const opened = await env[op](...args, context);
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
        for (const reader of readers.values()) await reader.close(context).catch(() => {
        });
        readers.clear();
        respond(id, { ok: true, value: void 0 });
        return;
      }
      default:
        break;
    }
    const readerMatch = /^(binaryReader|textLineReader|dirReader)\.(\w+)$/.exec(op);
    if (readerMatch) {
      const reader = readers.get(args[0]);
      if (!reader) {
        fail(id, new FileError4("invalid", `unknown reader handle ${String(args[0])}`));
        return;
      }
      if (readerMatch[2] === "close") {
        readers.delete(args[0]);
        await reader.close(context);
        respond(id, ok3(void 0));
        return;
      }
      let result;
      if (readerMatch[1] === "binaryReader" && "read" in reader) {
        const binary = reader;
        if (readerMatch[2] === "info") result = await binary.info(context);
        else if (readerMatch[2] === "read") result = await binary.read(args[1], args[2], context);
        else result = await binary.scanLines(args[1], context);
      } else if (readerMatch[1] === "textLineReader" && "readLine" in reader) {
        result = await reader.readLine(context);
      } else if (readerMatch[1] === "dirReader" && "next" in reader) {
        result = await reader.next(args[1], context);
      } else {
        fail(id, new Error(`unknown reader op: ${op}`));
        return;
      }
      respond(id, result);
      return;
    }
    const method = OPS[op];
    if (method === void 0) {
      fail(id, new Error(`unknown relay op: ${op}`));
      return;
    }
    respond(id, await method(env, args, context));
  };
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
      if (typeof e.listFiles !== "function") return err3(new FileError4("not_supported", "the server environment does not implement listFiles"));
      return e.listFiles(p, o, c);
    }
  };
  transport.onMessage = (raw) => {
    const frame = raw;
    if (frame.type === "hello") {
      if (frame.protocol !== RELAY_PROTOCOL_VERSION) {
        send({ type: "hello", protocol: RELAY_PROTOCOL_VERSION, error: `unsupported protocol ${String(frame.protocol)}` });
        return;
      }
      if (options.token !== void 0 && frame.token !== options.token) {
        send({ type: "hello", protocol: RELAY_PROTOCOL_VERSION, error: "unauthorized" });
        return;
      }
      handshaken = true;
      send({
        type: "hello",
        protocol: RELAY_PROTOCOL_VERSION,
        envId: env.id,
        features: { listFiles: typeof env.listFiles === "function", watch: false }
      });
      return;
    }
    if (!handshaken) return;
    if (frame.type === "cancel") {
      inFlight.get(frame.id)?.cancel(new FileError4("aborted", "cancelled by the relay client"));
      return;
    }
    if (frame.type === "req") void dispatch(frame);
  };
  transport.onClose = () => {
    handshaken = false;
    for (const pending of inFlight.values()) pending.cancel(new FileError4("aborted", "relay connection closed"));
    inFlight.clear();
    readers.clear();
  };
}

// env-relay/fixtures/hello-auth.json
var hello_auth_default = {
  name: "hello: token required, wrong token rejected, right token accepted",
  files: {},
  serveOptions: {
    token: "fixture-secret"
  },
  steps: [
    {
      client: {
        type: "hello",
        protocol: 1
      },
      server: {
        type: "hello",
        protocol: 1,
        error: "unauthorized"
      }
    }
  ],
  restart: true,
  stepsAfterRestart: [
    {
      client: {
        type: "hello",
        protocol: 1,
        token: "fixture-secret"
      },
      server: {
        type: "hello",
        protocol: 1
      }
    }
  ]
};

// env-relay/fixtures/read-text-file.json
var read_text_file_default = {
  name: "readTextFile: existing file reads, missing file is not_found",
  files: {
    "hello.txt": "hello\nworld\n"
  },
  steps: [
    {
      client: {
        type: "hello",
        protocol: 1
      },
      server: {
        type: "hello",
        protocol: 1
      }
    },
    {
      client: {
        type: "req",
        id: 1,
        op: "readTextFile",
        args: [
          "hello.txt"
        ]
      },
      server: {
        type: "res",
        id: 1,
        ok: true,
        value: "hello\nworld\n"
      }
    },
    {
      client: {
        type: "req",
        id: 2,
        op: "readTextFile",
        args: [
          "missing.txt"
        ]
      },
      server: {
        type: "res",
        id: 2,
        ok: false,
        error: {
          kind: "file",
          code: "not_found"
        }
      }
    }
  ]
};

// env-relay/fixtures/readonly-write.json
var readonly_write_default = {
  name: "readOnly serve: write and exec are permission_denied",
  files: {},
  serveOptions: {
    readOnly: true
  },
  steps: [
    {
      client: {
        type: "hello",
        protocol: 1
      },
      server: {
        type: "hello",
        protocol: 1
      }
    },
    {
      client: {
        type: "req",
        id: 1,
        op: "writeFile",
        args: [
          "new.txt",
          "data"
        ]
      },
      server: {
        type: "res",
        id: 1,
        ok: false,
        error: {
          kind: "file",
          code: "permission_denied"
        }
      }
    },
    {
      client: {
        type: "req",
        id: 2,
        op: "exec",
        args: [
          [
            "sh",
            "-c",
            "printf hi"
          ],
          {}
        ]
      },
      server: {
        type: "res",
        id: 2,
        ok: false,
        error: {
          kind: "file",
          code: "permission_denied"
        }
      }
    }
  ]
};

// env-relay/fixtures/exec-stream.json
var exec_stream_default = {
  name: "exec: stdout streams as exec-output before the exit result",
  files: {},
  steps: [
    {
      client: {
        type: "hello",
        protocol: 1
      },
      server: {
        type: "hello",
        protocol: 1
      }
    },
    {
      client: {
        type: "req",
        id: 1,
        op: "exec",
        args: [
          [
            "sh",
            "-c",
            "printf hello"
          ],
          {}
        ]
      },
      server: [
        {
          type: "exec-output",
          id: 1,
          stream: "stdout",
          text: "hello"
        },
        {
          type: "res",
          id: 1,
          ok: true,
          value: {
            exitCode: 0
          }
        }
      ]
    }
  ]
};

// env-relay/fixtures/exec-cancel.json
var exec_cancel_default = {
  name: "cancel: an in-flight exec resolves aborted",
  files: {},
  steps: [
    {
      client: {
        type: "hello",
        protocol: 1
      },
      server: {
        type: "hello",
        protocol: 1
      }
    },
    {
      client: {
        type: "req",
        id: 1,
        op: "exec",
        args: [
          [
            "sh",
            "-c",
            "sleep 30"
          ],
          {}
        ]
      },
      server: "async"
    },
    {
      client: {
        type: "cancel",
        id: 1
      },
      server: {
        type: "res",
        id: 1,
        ok: false,
        error: {
          kind: "exec",
          code: "aborted"
        }
      }
    }
  ]
};

// env-relay/fixtures/jail-escape.json
var jail_escape_default = {
  name: "jail: a path outside the root is permission_denied",
  files: {
    "inside.txt": "safe\n"
  },
  steps: [
    {
      client: {
        type: "hello",
        protocol: 1
      },
      server: {
        type: "hello",
        protocol: 1
      }
    },
    {
      client: {
        type: "req",
        id: 1,
        op: "readTextFile",
        args: [
          "../escape.txt"
        ]
      },
      server: {
        type: "res",
        id: 1,
        ok: false,
        error: {
          kind: "file",
          code: "permission_denied"
        }
      }
    },
    {
      client: {
        type: "req",
        id: 2,
        op: "readTextFile",
        args: [
          "inside.txt"
        ]
      },
      server: {
        type: "res",
        id: 2,
        ok: true,
        value: "safe\n"
      }
    }
  ]
};

// env-relay/src/testing.ts
var ENV_RELAY_FIXTURES = [
  hello_auth_default,
  read_text_file_default,
  readonly_write_default,
  exec_stream_default,
  exec_cancel_default,
  jail_escape_default
];
function subsetEqual(actual, expected) {
  if (Array.isArray(expected)) return Array.isArray(actual) && expected.length === actual.length && expected.every((e, i) => subsetEqual(actual[i], e));
  if (expected !== null && typeof expected === "object") {
    if (actual === null || typeof actual !== "object") return false;
    return Object.entries(expected).every(
      ([key, value]) => subsetEqual(actual[key], value)
    );
  }
  return actual === expected;
}
function expectFrame(actual, expected, context) {
  if (!subsetEqual(actual, expected)) {
    throw new Error(`${context}: frame mismatch
  actual:   ${JSON.stringify(actual)}
  expected: ${JSON.stringify(expected)}`);
  }
}
async function runEnvRelayFixture(fixture, makeEnv, options) {
  const run = async (steps, label) => {
    const [clientTransport, serverTransport] = createLinkedTransports();
    const received = [];
    serverTransport.onMessage = void 0;
    serveEnvRelay(makeEnv(), serverTransport, {
      root: options?.cwd ?? "/",
      ...fixture.serveOptions?.token !== void 0 ? { token: fixture.serveOptions.token } : {},
      ...fixture.serveOptions?.readOnly !== void 0 ? { readOnly: fixture.serveOptions.readOnly } : {}
    });
    let cursor = 0;
    const nextFrame = () => new Promise((resolve) => {
      const poll = () => {
        if (cursor < received.length) return resolve(received[cursor++]);
        setTimeout(poll, 1);
      };
      clientTransport.onMessage = (frame) => received.push(frame);
      poll();
    });
    for (const [index, step] of steps.entries()) {
      if (step.client !== void 0) clientTransport.send(step.client);
      const expected = step.server;
      if (expected === void 0) continue;
      if (expected === "async") continue;
      const frames = Array.isArray(expected) ? expected : [expected];
      for (const [sub, frame] of frames.entries()) {
        const actual = await nextFrame();
        expectFrame(actual, frame, `${fixture.name} ${label} step ${index}.${sub}`);
      }
    }
    clientTransport.close();
  };
  await run(fixture.steps, "first-connection");
  if (fixture.restart && fixture.stepsAfterRestart) await run(fixture.stepsAfterRestart, "after-restart");
}
var MemoryExecutionEnv = class {
  id = "fixture-env";
  cwd;
  #files = /* @__PURE__ */ new Map();
  constructor(options) {
    this.cwd = options.cwd.replace(/\/+$/, "") || "/";
    for (const [path, content] of Object.entries(options.files ?? {})) {
      this.#files.set(this.#abs(path), { content, mtimeMs: 0 });
    }
  }
  #abs(path) {
    const joined = path.startsWith("/") ? path : `${this.cwd === "/" ? "" : this.cwd}/${path}`;
    const parts = [];
    for (const segment of joined.split("/")) {
      if (segment === "" || segment === ".") continue;
      if (segment === "..") parts.pop();
      else parts.push(segment);
    }
    return "/" + parts.join("/");
  }
  #file(path) {
    const file = this.#files.get(this.#abs(path));
    if (!file) return err4(new FileError5("not_found", `no such file: ${path}`, path));
    return ok4(file);
  }
  absolutePath(path, _context) {
    return Promise.resolve(ok4(this.#abs(path)));
  }
  joinPath(parts, _context) {
    return Promise.resolve(ok4(this.#abs(parts.join("/"))));
  }
  canonicalPath(path, context) {
    return this.absolutePath(path, context);
  }
  readTextFile(path, _context) {
    const file = this.#file(path);
    return Promise.resolve(file.ok ? ok4(file.value.content) : err4(file.error));
  }
  readTextLines(path, _options, context) {
    return this.readTextFile(path, context).then((result) => {
      if (!result.ok) return err4(result.error);
      let lines = result.value.split("\n");
      if (lines.length > 0 && lines[lines.length - 1] === "") lines = lines.slice(0, -1);
      return ok4(_options?.maxLines !== void 0 ? lines.slice(0, _options.maxLines) : lines);
    });
  }
  readBinaryFile(path, context) {
    return this.readTextFile(path, context).then(
      (result) => result.ok ? ok4(new TextEncoder().encode(result.value)) : err4(result.error)
    );
  }
  writeFile(path, content, _context) {
    const text = typeof content === "string" ? content : new TextDecoder().decode(content);
    this.#files.set(this.#abs(path), { content: text, mtimeMs: 0 });
    return Promise.resolve(ok4(void 0));
  }
  appendFile(path, content, context) {
    const existing = this.#file(path);
    const base = existing.ok ? existing.value.content : "";
    return this.writeFile(path, base + content, context);
  }
  truncateFile(_path, _size, _context) {
    return Promise.resolve(err4(new FileError5("not_supported", "truncateFile unsupported in the memory env", _path)));
  }
  flushFile(_path, _context) {
    return Promise.resolve(ok4(void 0));
  }
  renameFile(from, to, _context) {
    const file = this.#file(from);
    if (!file.ok) return Promise.resolve(err4(file.error));
    this.#files.set(this.#abs(to), file.value);
    this.#files.delete(this.#abs(from));
    return Promise.resolve(ok4(void 0));
  }
  fileInfo(path, _context) {
    const file = this.#file(path);
    if (!file.ok) return Promise.resolve(err4(file.error));
    const abs = this.#abs(path);
    return Promise.resolve(ok4({ name: abs.split("/").pop() ?? abs, path: abs, kind: "file", size: file.value.content.length, mtimeMs: file.value.mtimeMs }));
  }
  listDir(_path, _context) {
    return Promise.resolve(err4(new FileError5("not_supported", "listDir unsupported in the memory env", _path)));
  }
  listFiles(_path, _options, _context) {
    return Promise.resolve(err4(new FileError5("not_supported", "listFiles unsupported in the memory env", _path)));
  }
  exists(path, _context) {
    return Promise.resolve(ok4(this.#files.has(this.#abs(path))));
  }
  createDir(_path, _options, _context) {
    return Promise.resolve(ok4(void 0));
  }
  remove(path, _options, _context) {
    this.#files.delete(this.#abs(path));
    return Promise.resolve(ok4(void 0));
  }
  createTempDir(_prefix, _context) {
    return Promise.resolve(err4(new FileError5("not_supported", "temp dirs unsupported in the memory env")));
  }
  createTempFile(_options, _context) {
    return Promise.resolve(err4(new FileError5("not_supported", "temp files unsupported in the memory env")));
  }
  watch(_targets, _onChange, _context) {
    return Promise.resolve(err4(new FileError5("not_supported", "watch unsupported in the memory env")));
  }
  cleanup(_context) {
    return Promise.resolve();
  }
  openBinaryReader(path) {
    return Promise.resolve(err4(new FileError5("not_supported", "readers unsupported in the memory env", path)));
  }
  openTextLineReader(path) {
    return Promise.resolve(err4(new FileError5("not_supported", "readers unsupported in the memory env", path)));
  }
  openDirReader(path) {
    return Promise.resolve(err4(new FileError5("not_supported", "readers unsupported in the memory env", path)));
  }
  exec(command, options, context) {
    const text = Array.isArray(command) ? command.join(" ") : String(command);
    if (/sleep/.test(text)) {
      return new Promise((resolve) => {
        const signal = context.abortSignal;
        const aborted = () => resolve(err4(new ExecutionError4("aborted", "aborted")));
        if (signal?.aborted) return aborted();
        signal?.addEventListener("abort", aborted, { once: true });
      });
    }
    const printf = /^sh -c "?printf ([^"]*?)"?$/.exec(text) ?? /^printf (.*)$/.exec(text);
    const out = printf ? printf[1] : "";
    options?.onOutput?.(out, context, { stream: "stdout" });
    return Promise.resolve(ok4({ exitCode: 0 }));
  }
};
export {
  ENV_RELAY_FIXTURES,
  FallbackExecutionEnv,
  MemoryExecutionEnv,
  RELAY_PROTOCOL_VERSION,
  RelayConnectionError,
  RelayedExecutionEnv,
  connectWebSocketRelay,
  createLinkedTransports,
  runEnvRelayFixture,
  serveEnvRelay,
  webSocketTransport
};
