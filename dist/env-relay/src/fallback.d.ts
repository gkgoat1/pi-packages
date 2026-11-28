/**
 * FallbackExecutionEnv: run against a primary environment (usually a
 * RelayedExecutionEnv) and fail over to a secondary one when the primary is
 * unreachable, with a circuit breaker and half-open probing back.
 *
 * Namespace honesty: `id` and `cwd` are those of the ACTIVE backend, and they
 * change at failover — equal ids always see the same files, which the durable
 * edit/write serialization relies on. Hosts should surface `onSwitch` (a
 * relayed dev box and a local fallback do not share filesystem state).
 *
 * Retry policy: pure reads that fail with a RelayConnectionError are retried
 * once on the fallback. Mutating ops and exec are never replayed on the other
 * backend (they may have run remotely already); they fail over the circuit
 * for subsequent ops but return their own error.
 */
import { FileError, ExecutionError, type BinaryReader, type DirReader, type ExecutionEnv, type FileInfo, type FileListing, type FileWatcher, type ListFilesOptions, type Result, type ShellExecOptions, type ShellExecResult, type TextLineReader, type FileChange, type WatchTarget } from "@earendil-works/pi-durable/env";
import type { Context } from "@earendil-works/chord/context";
export interface FallbackExecutionEnvOptions {
    primary: ExecutionEnv;
    fallback: ExecutionEnv;
    /** Consecutive connection failures before the circuit opens. Default 1. */
    failureThreshold?: number;
    /** Milliseconds before a failed primary is probed again. Default 30_000. */
    probeIntervalMs?: number;
    /** Called whenever the active backend changes. */
    onSwitch?: (active: "primary" | "fallback", reason: unknown) => void;
}
export declare class FallbackExecutionEnv implements ExecutionEnv {
    private readonly options;
    private backend;
    private failures;
    private openedAt;
    constructor(options: FallbackExecutionEnvOptions);
    get id(): string;
    get cwd(): string;
    /** Which backend currently serves operations. */
    get activeBackend(): "primary" | "fallback";
    private active;
    private noteFailure;
    private noteSuccess;
    /** Half-open: after the probe interval, try the primary for one operation. */
    private pick;
    /** Run a pure read, retrying once on the fallback after a connection failure. */
    private read;
    /** Run a mutating op or exec: fail over the circuit, never replay. */
    private write;
    absolutePath(path: string, context: Context): Promise<Result<string, FileError>>;
    joinPath(parts: string[], context: Context): Promise<Result<string, FileError>>;
    canonicalPath(path: string, context: Context): Promise<Result<string, FileError>>;
    readTextFile(path: string, context: Context): Promise<Result<string, FileError>>;
    readTextLines(path: string, options: {
        maxLines?: number;
    } | undefined, context: Context): Promise<Result<string[], FileError>>;
    readBinaryFile(path: string, context: Context): Promise<Result<Uint8Array<ArrayBufferLike>, FileError>>;
    fileInfo(path: string, context: Context): Promise<Result<FileInfo, FileError>>;
    listDir(path: string, context: Context): Promise<Result<FileInfo[], FileError>>;
    listFiles(path: string, options: ListFilesOptions | undefined, context: Context): Promise<Result<FileListing, FileError>>;
    exists(path: string, context: Context): Promise<Result<boolean, FileError>>;
    openBinaryReader(path: string, options: {
        noFollow?: boolean;
    } | undefined, context: Context): Promise<Result<BinaryReader, FileError>>;
    openTextLineReader(path: string, context: Context): Promise<Result<TextLineReader, FileError>>;
    openDirReader(path: string, context: Context): Promise<Result<DirReader, FileError>>;
    watch(targets: readonly WatchTarget[], onChange: (change: FileChange) => void, context: Context): Promise<Result<FileWatcher, FileError>>;
    writeFile(path: string, content: string | Uint8Array, context: Context): Promise<Result<void, FileError>>;
    appendFile(path: string, content: string | Uint8Array, context: Context): Promise<Result<void, FileError>>;
    truncateFile(path: string, size: number, context: Context): Promise<Result<void, FileError>>;
    flushFile(path: string, context: Context): Promise<Result<void, FileError>>;
    renameFile(sourcePath: string, destinationPath: string, context: Context): Promise<Result<void, FileError>>;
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
    cleanup(context: Context): Promise<void>;
}
