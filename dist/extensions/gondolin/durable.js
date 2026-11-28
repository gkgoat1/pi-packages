/**
 * Gondolin Sandbox — pi-durable entrypoint.
 *
 * The durable host runs tools against an `ExecutionEnv`; this module provides
 * `GondolinExecutionEnv`, which implements that interface against a running
 * Gondolin micro-VM (`vm.fs` + `vm.exec`). Wire it per conversation through
 * `HarnessOptions.env` (see the durable README's per-conversation environment
 * example), and install `createGondolinDurableExtension()` for the sandbox
 * prompt section.
 *
 * VM/QEMU lifecycle is the host's concern: pass an already-created `VM`.
 * The pi-coding-agent extension (index.ts) remains the interactive entrypoint.
 */
import { posix } from "node:path";
import { defineExtension, section } from "@earendil-works/pi-durable";
import { err, ExecutionError, FileError, LineScanner, ok, } from "@earendil-works/pi-durable/env";
import { buildSandboxPromptAddendum } from "./src/ops.js";
function messageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
/** Map a guest failure to the closest FileError code. */
function toFileError(error, path) {
    const errno = error?.code ?? error?.errno;
    const message = messageOf(error);
    const text = `${errno ?? ""} ${message}`;
    let code = "unknown";
    if (/ENOENT|not found|no such file/i.test(text))
        code = "not_found";
    else if (/EACCES|EPERM|EROFS|permission|read-only/i.test(text))
        code = "permission_denied";
    else if (/ENOTDIR/i.test(text))
        code = "not_directory";
    else if (/EISDIR/i.test(text))
        code = "is_directory";
    else if (/ENOTSUP|ENOSYS|not supported/i.test(text))
        code = "not_supported";
    else if (/EINVAL/i.test(text))
        code = "invalid";
    else if (/aborted|AbortError/i.test(text))
        code = "aborted";
    return new FileError(code, message, path);
}
async function attempt(fn, path) {
    try {
        return ok(await fn());
    }
    catch (error) {
        return err(toFileError(error, path));
    }
}
function abortedError() {
    return new FileError("aborted", "operation aborted");
}
export class GondolinExecutionEnv {
    vm;
    cwd;
    id;
    constructor(vm, cwd, options = {}) {
        this.vm = vm;
        this.cwd = cwd;
        this.id = options.id ?? `gondolin:${vm.id}`;
    }
    resolve(path) {
        return posix.isAbsolute(path) ? posix.normalize(path) : posix.normalize(posix.join(this.cwd, path));
    }
    signalOf(context) {
        return context.abortSignal;
    }
    async absolutePath(path, _context) {
        return ok(this.resolve(path));
    }
    async joinPath(parts, _context) {
        return ok(posix.join(...parts));
    }
    async canonicalPath(path, _context) {
        return ok(this.resolve(path));
    }
    async readTextFile(path, context) {
        return attempt(() => this.vm.fs.readFile(this.resolve(path), { encoding: "utf8", signal: this.signalOf(context) }), path);
    }
    async readBinaryFile(path, context) {
        const result = await attempt(() => this.vm.fs.readFile(this.resolve(path), { encoding: null, signal: this.signalOf(context) }), path);
        if (!result.ok)
            return result;
        return ok(new Uint8Array(result.value.buffer, result.value.byteOffset, result.value.byteLength));
    }
    async readTextLines(path, options, context) {
        const result = await this.readTextFile(path, context);
        if (!result.ok)
            return result;
        const lines = result.value.split("\n");
        if (lines.length > 0 && lines[lines.length - 1] === "")
            lines.pop();
        return ok(options?.maxLines === undefined ? lines : lines.slice(0, options.maxLines));
    }
    async openTextLineReader(path, context) {
        const result = await this.readTextFile(path, context);
        if (!result.ok)
            return result;
        const rawLines = result.value.split(/(?<=\n)/);
        let index = 0;
        return ok({
            readLine: async () => {
                if (index >= rawLines.length)
                    return ok(undefined);
                const raw = rawLines[index++];
                const terminated = raw.endsWith("\n");
                return ok({ text: terminated ? raw.slice(0, -1) : raw, terminated });
            },
            close: async () => { },
        });
    }
    async openBinaryReader(path, _options, context) {
        const resolved = this.resolve(path);
        const statResult = await attempt(() => this.vm.fs.stat(resolved, { signal: this.signalOf(context) }), path);
        if (!statResult.ok)
            return statResult;
        if (statResult.value.isDirectory())
            return err(new FileError("is_directory", `${path} is a directory`, path));
        if (!statResult.value.isFile())
            return err(new FileError("invalid", `${path} is not a regular file`, path));
        const bytes = await this.readBinaryFile(path, context);
        if (!bytes.ok)
            return bytes;
        const info = {
            name: posix.basename(resolved),
            path: resolved,
            kind: "file",
            size: statResult.value.size,
            mtimeMs: statResult.value.mtimeMs,
        };
        const data = bytes.value;
        return ok({
            info: async () => ok(info),
            read: async (offset, length, readContext) => {
                if (readContext.abortSignal?.aborted)
                    return err(abortedError());
                return ok(data.subarray(offset, offset + length));
            },
            scanLines: async (scanOptions, scanContext) => {
                if (scanContext.abortSignal?.aborted)
                    return err(abortedError());
                const scanner = new LineScanner(scanOptions.startLine, scanOptions.endLine);
                scanner.push(data);
                return ok(scanner.finish());
            },
            close: async () => { },
        });
    }
    async writeFile(path, content, context) {
        return attempt(() => this.vm.fs.writeFile(this.resolve(path), typeof content === "string" ? content : Buffer.from(content), { signal: this.signalOf(context) }), path);
    }
    async appendFile(path, content, context) {
        const existing = await this.readBinaryFile(path, context);
        let prior;
        if (existing.ok) {
            prior = existing.value;
        }
        else if (existing.error.code === "not_found") {
            prior = new Uint8Array(0);
        }
        else {
            return existing;
        }
        const addition = typeof content === "string" ? new TextEncoder().encode(content) : content;
        const combined = new Uint8Array(prior.length + addition.length);
        combined.set(prior, 0);
        combined.set(addition, prior.length);
        return this.writeFile(path, combined, context);
    }
    async truncateFile(path, size, context) {
        const existing = await this.readBinaryFile(path, context);
        if (!existing.ok)
            return existing;
        const resized = new Uint8Array(size);
        resized.set(existing.value.subarray(0, size));
        return this.writeFile(path, resized, context);
    }
    async flushFile(_path, _context) {
        // Guest writes are synchronous through the sandbox server.
        return ok(undefined);
    }
    async renameFile(sourcePath, destinationPath, context) {
        return attempt(() => this.vm.fs.rename(this.resolve(sourcePath), this.resolve(destinationPath), { signal: this.signalOf(context) }), sourcePath);
    }
    fileInfoOf(resolved, stat) {
        let kind = "file";
        if (stat.isDirectory())
            kind = "directory";
        else if (stat.isSymbolicLink())
            kind = "symlink";
        else if (!stat.isFile())
            kind = "file";
        return {
            name: posix.basename(resolved),
            path: resolved,
            kind,
            size: stat.size,
            mtimeMs: stat.mtimeMs,
        };
    }
    async fileInfo(path, context) {
        const resolved = this.resolve(path);
        const result = await attempt(() => this.vm.fs.stat(resolved, { signal: this.signalOf(context) }), path);
        if (!result.ok)
            return result;
        return ok(this.fileInfoOf(resolved, result.value));
    }
    async listDir(path, context) {
        const resolved = this.resolve(path);
        const names = await attempt(() => this.vm.fs.listDir(resolved, { signal: this.signalOf(context) }), path);
        if (!names.ok)
            return names;
        const entries = [];
        for (const name of names.value) {
            const childPath = posix.join(resolved, name);
            const stat = await attempt(() => this.vm.fs.stat(childPath, { signal: this.signalOf(context) }), childPath);
            // Entries that disappear before their metadata is read are skipped.
            if (!stat.ok)
                continue;
            entries.push(this.fileInfoOf(childPath, stat.value));
        }
        return ok(entries);
    }
    async openDirReader(path, context) {
        const listing = await this.listDir(path, context);
        if (!listing.ok)
            return listing;
        const entries = listing.value;
        let offset = 0;
        return ok({
            next: async (maxEntries, nextContext) => {
                if (nextContext.abortSignal?.aborted)
                    return err(abortedError());
                const page = entries.slice(offset, offset + maxEntries);
                offset += page.length;
                return ok({ entries: page, done: offset >= entries.length });
            },
            close: async () => { },
        });
    }
    async watch(_targets, _onChange, _context) {
        return err(new FileError("not_supported", "GondolinExecutionEnv does not watch files; watch the host mounts instead"));
    }
    async exists(path, context) {
        try {
            await this.vm.fs.access(this.resolve(path), { signal: this.signalOf(context) });
            return ok(true);
        }
        catch (error) {
            const fileError = toFileError(error, path);
            if (fileError.code === "not_found" || fileError.code === "permission_denied")
                return ok(false);
            return err(fileError);
        }
    }
    async createDir(path, options, context) {
        return attempt(() => this.vm.fs.mkdir(this.resolve(path), { recursive: options?.recursive ?? false, signal: this.signalOf(context) }), path);
    }
    async remove(path, options, context) {
        return attempt(() => this.vm.fs.deleteFile(this.resolve(path), { recursive: options?.recursive ?? false, force: options?.force ?? false, signal: this.signalOf(context) }), path);
    }
    async createTempDir(prefix, context) {
        const path = posix.join("/tmp", `${prefix ?? "pi-gondolin-"}${crypto.randomUUID()}`);
        const result = await this.createDir(path, { recursive: true }, context);
        return result.ok ? ok(path) : result;
    }
    async createTempFile(options, context) {
        const path = posix.join("/tmp", `${options?.prefix ?? "pi-gondolin-"}${crypto.randomUUID()}${options?.suffix ?? ""}`);
        const result = await this.writeFile(path, new Uint8Array(0), context);
        return result.ok ? ok(path) : result;
    }
    async exec(command, options, context) {
        const timeout = options?.timeout;
        const controller = new AbortController();
        const onAbort = () => controller.abort();
        context.abortSignal?.addEventListener("abort", onAbort, { once: true });
        const timer = timeout === undefined ? undefined : setTimeout(() => controller.abort(), timeout);
        // Spill bookkeeping: the full combined output is buffered only until the
        // thresholds are crossed, then streamed to a guest temp file at the end.
        const spill = options?.spill;
        let buffered = "";
        let bufferedBytes = 0;
        let bufferedLines = 0;
        try {
            const proc = this.vm.exec(command, {
                cwd: options?.cwd ?? this.cwd,
                env: options?.env,
                stdout: "pipe",
                stderr: "pipe",
                signal: controller.signal,
            });
            const reader = (async () => {
                for await (const chunk of proc.output()) {
                    options?.onOutput?.(chunk.text, context, { stream: chunk.stream });
                    if (spill) {
                        buffered += chunk.text;
                        bufferedBytes += chunk.text.length;
                        bufferedLines += (chunk.text.match(/\n/g) ?? []).length;
                    }
                }
            })();
            const [result] = await Promise.all([proc.result, reader]);
            let spillPath;
            if (spill && (bufferedBytes > spill.afterBytes || bufferedLines > spill.afterLines)) {
                const temp = await this.createTempFile({ prefix: "pi-gondolin-spill-" }, context);
                if (temp.ok) {
                    const written = await this.writeFile(temp.value, buffered, context);
                    if (written.ok)
                        spillPath = temp.value;
                }
            }
            return ok({ exitCode: result.exitCode, ...(spillPath === undefined ? {} : { spillPath }) });
        }
        catch (error) {
            let code = "unknown";
            if (controller.signal.aborted) {
                code = timer !== undefined && !context.abortSignal?.aborted ? "timeout" : "aborted";
            }
            return err(new ExecutionError(code, messageOf(error), error instanceof Error ? error : undefined));
        }
        finally {
            if (timer)
                clearTimeout(timer);
            context.abortSignal?.removeEventListener("abort", onAbort);
        }
    }
    async cleanup(_context) {
        // The host owns the VM lifecycle.
    }
}
/** The durable extension: prompt section only. The host wires `GondolinExecutionEnv` through `HarnessOptions.env`. */
export function createGondolinDurableExtension(config, localCwd) {
    return defineExtension({
        name: "gondolin",
        sections: [
            section("gondolin", () => {
                if (!config.enabled)
                    return undefined;
                return buildSandboxPromptAddendum(config, localCwd).trim();
            }),
        ],
    });
}
export default createGondolinDurableExtension;
