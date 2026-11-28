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
import { ExecutionError, FileError, type BinaryReader, type DirReader, type ExecutionEnv, type FileInfo, type Result, type ShellExecOptions, type ShellExecResult, type TextLineReader, type WatchTarget, type FileWatcher, type FileChange } from "@earendil-works/pi-durable/env";
import type { Context } from "@earendil-works/chord/context";
import type { VM } from "@earendil-works/gondolin";
import type { GondolinConfig } from "./src/config.js";
export interface GondolinExecutionEnvOptions {
    /** Environment id; defaults to `gondolin:<vm.id>`. Equal ids must see the same files. */
    id?: string;
}
export declare class GondolinExecutionEnv implements ExecutionEnv {
    private readonly vm;
    cwd: string;
    readonly id: string;
    constructor(vm: VM, cwd: string, options?: GondolinExecutionEnvOptions);
    private resolve;
    private signalOf;
    absolutePath(path: string, _context: Context): Promise<Result<string, FileError>>;
    joinPath(parts: string[], _context: Context): Promise<Result<string, FileError>>;
    canonicalPath(path: string, _context: Context): Promise<Result<string, FileError>>;
    readTextFile(path: string, context: Context): Promise<Result<string, FileError>>;
    readBinaryFile(path: string, context: Context): Promise<Result<Uint8Array, FileError>>;
    readTextLines(path: string, options: {
        maxLines?: number;
    } | undefined, context: Context): Promise<Result<string[], FileError>>;
    openTextLineReader(path: string, context: Context): Promise<Result<TextLineReader, FileError>>;
    openBinaryReader(path: string, _options: {
        noFollow?: boolean;
    } | undefined, context: Context): Promise<Result<BinaryReader, FileError>>;
    writeFile(path: string, content: string | Uint8Array, context: Context): Promise<Result<void, FileError>>;
    appendFile(path: string, content: string | Uint8Array, context: Context): Promise<Result<void, FileError>>;
    truncateFile(path: string, size: number, context: Context): Promise<Result<void, FileError>>;
    flushFile(_path: string, _context: Context): Promise<Result<void, FileError>>;
    renameFile(sourcePath: string, destinationPath: string, context: Context): Promise<Result<void, FileError>>;
    private fileInfoOf;
    fileInfo(path: string, context: Context): Promise<Result<FileInfo, FileError>>;
    listDir(path: string, context: Context): Promise<Result<FileInfo[], FileError>>;
    openDirReader(path: string, context: Context): Promise<Result<DirReader, FileError>>;
    watch(_targets: readonly WatchTarget[], _onChange: (change: FileChange) => void, _context: Context): Promise<Result<FileWatcher, FileError>>;
    exists(path: string, context: Context): Promise<Result<boolean, FileError>>;
    createDir(path: string, options: {
        recursive?: boolean;
    } | undefined, context: Context): Promise<Result<void, FileError>>;
    remove(path: string, options: {
        recursive?: boolean;
        force?: boolean;
    } | undefined, context: Context): Promise<Result<void, FileError>>;
    createTempDir(prefix: string | undefined, context: Context): Promise<Result<string, FileError>>;
    createTempFile(options: {
        prefix?: string;
        suffix?: string;
    } | undefined, context: Context): Promise<Result<string, FileError>>;
    exec(command: string | readonly string[], options: ShellExecOptions | undefined, context: Context): Promise<Result<ShellExecResult, ExecutionError>>;
    cleanup(_context: Context): Promise<void>;
}
/** The durable extension: prompt section only. The host wires `GondolinExecutionEnv` through `HarnessOptions.env`. */
export declare function createGondolinDurableExtension(config: GondolinConfig, localCwd: string): import("@earendil-works/pi-durable").Extension<import("@earendil-works/pi-durable").ToolRegistration>;
export default createGondolinDurableExtension;
