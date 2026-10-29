/**
 * Minimal r2pipe session (verified against radare2 6.2.0 on macOS arm64).
 *
 * Wire protocol, as observed on this host:
 * - Spawn `r2 -q0 -N -e scr.color=0 -e scr.prompt=0 -e bin.relocs.apply=true
 *   <file>`; feed commands as newline-terminated lines on stdin.
 * - Each command's reply is terminated by `\n\x00` (empty replies are a bare
 *   `\x00`); r2 may prepend up to three stray NUL bytes to its first output
 *   and re-emit `\x1b[?1000;1002;1006;1015l` mode escapes — strip NULs and
 *   ANSI escapes defensively.
 * - `aaj`/`aaaj` hang in some builds: never send them; run analysis as plain
 *   `aa`/`aaa`/`aaaa` commands.
 * - `-n` (do not load bin info) makes `iij` return empty — do not use it.
 * - `WARN:`/`INFO:` progress lines go to stderr, never interleaved into stdout.
 *
 * The session does NOT spawn r2 itself: the sandbox layer decides how the
 * process is launched (sandbox-exec / bwrap / Gondolin execGuest) and hands
 * the already-spawned process to `attachProcess`. This makes it impossible to
 * accidentally run an unsandboxed r2.
 */
export declare function cleanReply(raw: string): string;
/** Build the argv the sandbox layer should launch (wrapped as it sees fit). */
export declare function r2Argv(location: string, evals?: string[]): string[];
/** Standard r2 env for the spawned process (TTY ergonomics off). */
export declare function r2Env(env?: NodeJS.ProcessEnv): Record<string, string>;
/** Minimal writable stdin surface (child.stdin or Gondolin's GuestProcess). */
export interface R2Stdin {
    write(data: string | Buffer): void;
    end(): void;
}
/** Handle on an already-spawned r2 process, however the sandbox launched it. */
export interface AttachedProcess {
    stdin: R2Stdin;
    stdout: AsyncIterable<Buffer> | null;
    /**
     * Invoke `handler` when the process exits (code/signal not needed).
     * Returns an unsubscribe function — per-command subscriptions must be
     * removed after the command settles to avoid listener buildup.
     */
    onExit(handler: () => void): () => void;
    /** Hard-kill the process (SIGKILL / guest kill). */
    kill(): void;
    /** stderr stream for diagnostics, when available. */
    stderr?: AsyncIterable<Buffer> | null;
}
export interface R2SessionOptions {
    timeoutMs: number;
    signal?: AbortSignal;
}
export declare class R2Session {
    private readonly options;
    private process;
    private exited;
    /** Serializes command/response round trips on the single stdin pipe. */
    private queue;
    private stderrTail;
    /** r2 emits one bare NUL at startup, before the first command's reply. */
    private startupNulSeen;
    /** Reply sink for the currently in-flight command (single reader design). */
    private pending;
    constructor(options: R2SessionOptions);
    /** Hand over a process the sandbox already spawned. */
    attachProcess(process: AttachedProcess): void;
    /**
     * Prove the protocol loop is alive before registering the session.
     * Uses a \0-terminated JSON command — bare help commands (`?`) do not
     * emit a reply terminator and the startup banner NUL would otherwise
     * resolve the round trip immediately.
     */
    handshake(): Promise<void>;
    get alive(): boolean;
    get stderrText(): string;
    /** Send one command and resolve its cleaned reply. */
    cmd(command: string): Promise<string>;
    /**
     * One serialized command/response round trip.
     *
     * A single persistent reader loop (started in `attachProcess`) owns the
     * stdout stream and feeds `onStdoutData`; this method only registers the
     * currently-pending reply sink, so no per-command stream listeners build
     * up across the session's lifetime.
     */
    private execOnce;
    /** Send a JSON-producing command and parse the reply. */
    cmdj<T = unknown>(command: string): Promise<T>;
    /** Quit r2 (force, no session save) and wait for exit. */
    quit(): Promise<void>;
    kill(): Promise<void>;
    private describeExit;
}
