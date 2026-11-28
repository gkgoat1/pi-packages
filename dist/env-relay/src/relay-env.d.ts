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
import type { Context } from "@earendil-works/chord/context";
import { ExecutionError, FileError, type BinaryReader, type DirReader, type ExecutionEnv, type FileInfo, type FileListing, type FileWatcher, type ListFilesOptions, type Result, type ShellExecOptions, type ShellExecResult, type TextLineReader, type FileChange, type WatchTarget } from "@earendil-works/pi-durable/env";
import { decodeValue, type SerializedRelayError } from "./serialize.js";
import { RelayConnectionError, type RelayTransport } from "./transport.js";
export interface RelayedExecutionEnvOptions {
    /** Establish a fresh transport. Called for the first operation and every reconnect. */
    connect: () => Promise<RelayTransport>;
    /**
     * Environment id; must equal the id the server reports in its hello, so a
     * misdialed relay fails loudly instead of silently serving another filesystem.
     */
    id: string;
    /** Working directory as the remote environment sees it. */
    cwd: string;
    /** Bearer token for the server's hello check. */
    token?: string;
}
export declare class RelayedExecutionEnv implements ExecutionEnv {
    readonly id: string;
    readonly cwd: string;
    private readonly options;
    private connection;
    private connecting;
    constructor(options: RelayedExecutionEnvOptions);
    private ensureConnected;
    private handshake;
    private dispatch;
    private drop;
    /** One RPC. `pure` calls are retried once over a fresh connection after a pre-answer drop. */
    private call;
    absolutePath(path: string, context: Context): Promise<Result<string, FileError>>;
    joinPath(parts: string[], context: Context): Promise<Result<string, FileError>>;
    canonicalPath(path: string, context: Context): Promise<Result<string, FileError>>;
    readTextFile(path: string, context: Context): Promise<Result<string, FileError>>;
    readTextLines(path: string, options: {
        maxLines?: number;
    } | undefined, context: Context): Promise<Result<string[], FileError>>;
    readBinaryFile(path: string, context: Context): Promise<Result<Uint8Array, FileError>>;
    writeFile(path: string, content: string | Uint8Array, context: Context): Promise<Result<void, FileError>>;
    appendFile(path: string, content: string | Uint8Array, context: Context): Promise<Result<void, FileError>>;
    truncateFile(path: string, size: number, context: Context): Promise<Result<void, FileError>>;
    flushFile(path: string, context: Context): Promise<Result<void, FileError>>;
    renameFile(sourcePath: string, destinationPath: string, context: Context): Promise<Result<void, FileError>>;
    fileInfo(path: string, context: Context): Promise<Result<FileInfo, FileError>>;
    listDir(path: string, context: Context): Promise<Result<FileInfo[], FileError>>;
    listFiles(path: string, options: ListFilesOptions | undefined, context: Context): Promise<Result<FileListing, FileError>>;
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
    watch(_targets: readonly WatchTarget[], _onChange: (change: FileChange) => void, _context: Context): Promise<Result<FileWatcher, FileError>>;
    private openHandle;
    private remoteReader;
    openBinaryReader(path: string, options: {
        noFollow?: boolean;
    } | undefined, context: Context): Promise<Result<BinaryReader, FileError>>;
    openTextLineReader(path: string, context: Context): Promise<Result<TextLineReader, FileError>>;
    openDirReader(path: string, context: Context): Promise<Result<DirReader, FileError>>;
    exec(command: string | readonly string[], options: ShellExecOptions | undefined, context: Context): Promise<Result<ShellExecResult, ExecutionError>>;
    cleanup(context: Context): Promise<void>;
}
export { RelayConnectionError, type SerializedRelayError, decodeValue };
