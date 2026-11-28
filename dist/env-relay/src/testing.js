/**
 * Conformance fixtures for the env-relay wire ABI (gkgoat plan §5 P-3).
 *
 * `fixtures/*.json` describe a frame exchange against a canned filesystem;
 * every implementation of the protocol runs them:
 *
 * - TypeScript (reference): this module's `runEnvRelayFixture` over
 *   `serveEnvRelay` + a real or in-memory env (pi-packages' own tests, and
 *   gkgoat-worker's vitest suite).
 * - Rust: gkqa's `gkqa cloud` serve side (cargo test).
 *
 * A fixture is `{ name, files, serveOptions?, restart?, steps,
 * stepsAfterRestart? }`. Each step is `{ client, server }`: send the client
 * frame, then expect the server frame (an array for a multi-frame reply, or
 * the string "async" when no immediate answer is expected). `restart` drops
 * the first connection after `steps` and reruns the hello on a fresh one —
 * the hello-auth fixture uses it to retry with a token.
 */
import { err, ok, ExecutionError, FileError, } from "@earendil-works/pi-durable/env";
import { serveEnvRelay } from "./serve.js";
import { createLinkedTransports } from "./transport.js";
import helloAuth from "../fixtures/hello-auth.json" with { type: "json" };
import readTextFile from "../fixtures/read-text-file.json" with { type: "json" };
import readonlyWrite from "../fixtures/readonly-write.json" with { type: "json" };
import execStream from "../fixtures/exec-stream.json" with { type: "json" };
import execCancel from "../fixtures/exec-cancel.json" with { type: "json" };
import jailEscape from "../fixtures/jail-escape.json" with { type: "json" };
/** The conformance corpus, bundled: every implementation runs the same
 *  fixtures (TS here, the gkqa Rust serve reads the same JSON from disk). */
export const ENV_RELAY_FIXTURES = [
    helloAuth,
    readTextFile,
    readonlyWrite,
    execStream,
    execCancel,
    jailEscape,
];
/**
 * The fixture pins only the fields it lists: implementation-specific surface
 * (the env's own id, its feature advertisement) stays out of the corpus. For
 * objects, every key in `expected` must deep-equal; extras in `actual` pass.
 */
function subsetEqual(actual, expected) {
    if (Array.isArray(expected))
        return Array.isArray(actual) && expected.length === actual.length && expected.every((e, i) => subsetEqual(actual[i], e));
    if (expected !== null && typeof expected === "object") {
        if (actual === null || typeof actual !== "object")
            return false;
        return Object.entries(expected).every(([key, value]) => subsetEqual(actual[key], value));
    }
    return actual === expected;
}
function expectFrame(actual, expected, context) {
    if (!subsetEqual(actual, expected)) {
        throw new Error(`${context}: frame mismatch\n  actual:   ${JSON.stringify(actual)}\n  expected: ${JSON.stringify(expected)}`);
    }
}
/**
 * Run one fixture against a serve implementation over a fresh linked
 * transport pair. `makeEnv` supplies the env rooted at a directory holding
 * the fixture's files (the caller creates them); `cwd` is the jail root.
 */
export async function runEnvRelayFixture(fixture, makeEnv, options) {
    const run = async (steps, label) => {
        const [clientTransport, serverTransport] = createLinkedTransports();
        const received = [];
        serverTransport.onMessage = undefined; // serveEnvRelay owns the server end
        serveEnvRelay(makeEnv(), serverTransport, {
            root: options?.cwd ?? "/",
            ...(fixture.serveOptions?.token !== undefined ? { token: fixture.serveOptions.token } : {}),
            ...(fixture.serveOptions?.readOnly !== undefined ? { readOnly: fixture.serveOptions.readOnly } : {}),
        });
        let cursor = 0;
        const nextFrame = () => new Promise((resolve) => {
            const poll = () => {
                if (cursor < received.length)
                    return resolve(received[cursor++]);
                setTimeout(poll, 1);
            };
            clientTransport.onMessage = (frame) => received.push(frame);
            poll();
        });
        for (const [index, step] of steps.entries()) {
            if (step.client !== undefined)
                clientTransport.send(step.client);
            const expected = step.server;
            if (expected === undefined)
                continue;
            if (expected === "async")
                continue;
            const frames = Array.isArray(expected) ? expected : [expected];
            for (const [sub, frame] of frames.entries()) {
                const actual = await nextFrame();
                expectFrame(actual, frame, `${fixture.name} ${label} step ${index}.${sub}`);
            }
        }
        clientTransport.close();
    };
    await run(fixture.steps, "first-connection");
    if (fixture.restart && fixture.stepsAfterRestart)
        await run(fixture.stepsAfterRestart, "after-restart");
}
/**
 * A minimal in-memory ExecutionEnv covering the ops the fixture corpus (and
 * the coding tools' common path) exercises. `exec` scripts two commands:
 * `printf <text>` answers at once; `sleep <n>` pends until the context is
 * cancelled, then resolves aborted — matching NodeExecutionEnv's wire shape.
 */
export class MemoryExecutionEnv {
    id = "fixture-env";
    cwd;
    #files = new Map();
    constructor(options) {
        this.cwd = options.cwd.replace(/\/+$/, "") || "/";
        for (const [path, content] of Object.entries(options.files ?? {})) {
            this.#files.set(this.#abs(path), { content, mtimeMs: 0 });
        }
    }
    #abs(path) {
        const joined = path.startsWith("/") ? path : `${this.cwd === "/" ? "" : this.cwd}/${path}`;
        // Resolve . and .. so the relay jail check sees the true target.
        const parts = [];
        for (const segment of joined.split("/")) {
            if (segment === "" || segment === ".")
                continue;
            if (segment === "..")
                parts.pop();
            else
                parts.push(segment);
        }
        return "/" + parts.join("/");
    }
    #file(path) {
        const file = this.#files.get(this.#abs(path));
        if (!file)
            return err(new FileError("not_found", `no such file: ${path}`, path));
        return ok(file);
    }
    absolutePath(path, _context) {
        return Promise.resolve(ok(this.#abs(path)));
    }
    joinPath(parts, _context) {
        return Promise.resolve(ok(this.#abs(parts.join("/"))));
    }
    canonicalPath(path, context) {
        return this.absolutePath(path, context);
    }
    readTextFile(path, _context) {
        const file = this.#file(path);
        return Promise.resolve(file.ok ? ok(file.value.content) : err(file.error));
    }
    readTextLines(path, _options, context) {
        return this.readTextFile(path, context).then((result) => {
            if (!result.ok)
                return err(result.error);
            let lines = result.value.split("\n");
            if (lines.length > 0 && lines[lines.length - 1] === "")
                lines = lines.slice(0, -1);
            return ok(_options?.maxLines !== undefined ? lines.slice(0, _options.maxLines) : lines);
        });
    }
    readBinaryFile(path, context) {
        return this.readTextFile(path, context).then((result) => result.ok ? ok(new TextEncoder().encode(result.value)) : err(result.error));
    }
    writeFile(path, content, _context) {
        const text = typeof content === "string" ? content : new TextDecoder().decode(content);
        this.#files.set(this.#abs(path), { content: text, mtimeMs: 0 });
        return Promise.resolve(ok(undefined));
    }
    appendFile(path, content, context) {
        const existing = this.#file(path);
        const base = existing.ok ? existing.value.content : "";
        return this.writeFile(path, base + content, context);
    }
    truncateFile(_path, _size, _context) {
        return Promise.resolve(err(new FileError("not_supported", "truncateFile unsupported in the memory env", _path)));
    }
    flushFile(_path, _context) {
        return Promise.resolve(ok(undefined));
    }
    renameFile(from, to, _context) {
        const file = this.#file(from);
        if (!file.ok)
            return Promise.resolve(err(file.error));
        this.#files.set(this.#abs(to), file.value);
        this.#files.delete(this.#abs(from));
        return Promise.resolve(ok(undefined));
    }
    fileInfo(path, _context) {
        const file = this.#file(path);
        if (!file.ok)
            return Promise.resolve(err(file.error));
        const abs = this.#abs(path);
        return Promise.resolve(ok({ name: abs.split("/").pop() ?? abs, path: abs, kind: "file", size: file.value.content.length, mtimeMs: file.value.mtimeMs }));
    }
    listDir(_path, _context) {
        return Promise.resolve(err(new FileError("not_supported", "listDir unsupported in the memory env", _path)));
    }
    listFiles(_path, _options, _context) {
        return Promise.resolve(err(new FileError("not_supported", "listFiles unsupported in the memory env", _path)));
    }
    exists(path, _context) {
        return Promise.resolve(ok(this.#files.has(this.#abs(path))));
    }
    createDir(_path, _options, _context) {
        return Promise.resolve(ok(undefined));
    }
    remove(path, _options, _context) {
        this.#files.delete(this.#abs(path));
        return Promise.resolve(ok(undefined));
    }
    createTempDir(_prefix, _context) {
        return Promise.resolve(err(new FileError("not_supported", "temp dirs unsupported in the memory env")));
    }
    createTempFile(_options, _context) {
        return Promise.resolve(err(new FileError("not_supported", "temp files unsupported in the memory env")));
    }
    watch(_targets, _onChange, _context) {
        return Promise.resolve(err(new FileError("not_supported", "watch unsupported in the memory env")));
    }
    cleanup(_context) {
        return Promise.resolve();
    }
    openBinaryReader(path) {
        return Promise.resolve(err(new FileError("not_supported", "readers unsupported in the memory env", path)));
    }
    openTextLineReader(path) {
        return Promise.resolve(err(new FileError("not_supported", "readers unsupported in the memory env", path)));
    }
    openDirReader(path) {
        return Promise.resolve(err(new FileError("not_supported", "readers unsupported in the memory env", path)));
    }
    exec(command, options, context) {
        const text = Array.isArray(command) ? command.join(" ") : String(command);
        if (/sleep/.test(text)) {
            // Pends until the context is cancelled, then resolves aborted —
            // matching NodeExecutionEnv's wire shape for a killed exec.
            return new Promise((resolve) => {
                const signal = context.abortSignal;
                const aborted = () => resolve(err(new ExecutionError("aborted", "aborted")));
                if (signal?.aborted)
                    return aborted();
                signal?.addEventListener("abort", aborted, { once: true });
            });
        }
        const printf = /^sh -c "?printf ([^"]*?)"?$/.exec(text) ?? /^printf (.*)$/.exec(text);
        const out = printf ? printf[1] : "";
        options?.onOutput?.(out, context, { stream: "stdout" });
        return Promise.resolve(ok({ exitCode: 0 }));
    }
}
