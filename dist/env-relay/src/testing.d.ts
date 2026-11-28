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
import { ExecutionError, FileError, type ExecutionEnv, type FileInfo, type Result, type ShellExecOptions, type ShellExecResult } from "@earendil-works/pi-durable/env";
import type { Context } from "@earendil-works/chord/context";
/** The conformance corpus, bundled: every implementation runs the same
 *  fixtures (TS here, the gkqa Rust serve reads the same JSON from disk). */
export declare const ENV_RELAY_FIXTURES: EnvRelayFixture[];
export interface EnvRelayFixture {
    name: string;
    files: Record<string, string>;
    serveOptions?: {
        token?: string;
        readOnly?: boolean;
    };
    restart?: boolean;
    steps: Array<{
        client?: unknown;
        server?: unknown;
    }>;
    stepsAfterRestart?: Array<{
        client?: unknown;
        server?: unknown;
    }>;
}
/**
 * Run one fixture against a serve implementation over a fresh linked
 * transport pair. `makeEnv` supplies the env rooted at a directory holding
 * the fixture's files (the caller creates them); `cwd` is the jail root.
 */
export declare function runEnvRelayFixture(fixture: EnvRelayFixture, makeEnv: () => ExecutionEnv, options?: {
    cwd?: string;
}): Promise<void>;
/**
 * A minimal in-memory ExecutionEnv covering the ops the fixture corpus (and
 * the coding tools' common path) exercises. `exec` scripts two commands:
 * `printf <text>` answers at once; `sleep <n>` pends until the context is
 * cancelled, then resolves aborted — matching NodeExecutionEnv's wire shape.
 */
export declare class MemoryExecutionEnv implements ExecutionEnv {
    #private;
    readonly id = "fixture-env";
    readonly cwd: string;
    constructor(options: {
        cwd: string;
        files?: Record<string, string>;
    });
    absolutePath(path: string, _context: Context): Promise<Result<string, FileError>>;
    joinPath(parts: string[], _context: Context): Promise<Result<string, FileError>>;
    canonicalPath(path: string, context: Context): Promise<Result<string, FileError>>;
    readTextFile(path: string, _context: Context): Promise<Result<string, FileError>>;
    readTextLines(path: string, _options: {
        maxLines?: number;
    } | undefined, context: Context): Promise<Result<string[], FileError>>;
    readBinaryFile(path: string, context: Context): Promise<Result<Uint8Array, FileError>>;
    writeFile(path: string, content: string | Uint8Array, _context: Context): Promise<Result<void, FileError>>;
    appendFile(path: string, content: string, context: Context): Promise<Result<void, FileError>>;
    truncateFile(_path: string, _size: number, _context: Context): Promise<Result<void, FileError>>;
    flushFile(_path: string, _context: Context): Promise<Result<void, FileError>>;
    renameFile(from: string, to: string, _context: Context): Promise<Result<void, FileError>>;
    fileInfo(path: string, _context: Context): Promise<Result<FileInfo, FileError>>;
    listDir(_path: string, _context: Context): Promise<Result<FileInfo[], FileError>>;
    listFiles(_path: string, _options: import("@earendil-works/pi-durable/env").ListFilesOptions | undefined, _context: Context): Promise<Result<import("@earendil-works/pi-durable/env").FileListing, FileError>>;
    exists(path: string, _context: Context): Promise<Result<boolean, FileError>>;
    createDir(_path: string, _options: unknown, _context: Context): Promise<Result<void, FileError>>;
    remove(path: string, _options: unknown, _context: Context): Promise<Result<void, FileError>>;
    createTempDir(_prefix: string | undefined, _context: Context): Promise<Result<string, FileError>>;
    createTempFile(_options: {
        prefix?: string;
        suffix?: string;
    } | undefined, _context: Context): Promise<Result<string, FileError>>;
    watch(_targets: readonly import("@earendil-works/pi-durable/env").WatchTarget[], _onChange: (change: import("@earendil-works/pi-durable/env").FileChange) => void, _context: Context): Promise<Result<import("@earendil-works/pi-durable/env").FileWatcher, FileError>>;
    cleanup(_context: Context): Promise<void>;
    openBinaryReader(path: string): Promise<Result<import("@earendil-works/pi-durable/env").BinaryReader, FileError>>;
    openTextLineReader(path: string): Promise<Result<import("@earendil-works/pi-durable/env").TextLineReader, FileError>>;
    openDirReader(path: string): Promise<Result<import("@earendil-works/pi-durable/env").DirReader, FileError>>;
    exec(command: string | readonly string[], options: ShellExecOptions | undefined, context: Context): Promise<Result<ShellExecResult, ExecutionError>>;
}
