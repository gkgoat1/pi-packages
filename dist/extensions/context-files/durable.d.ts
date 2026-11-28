/**
 * Context Files — pi-durable entrypoint.
 *
 * Primes an agent with project context the way Pi does: the host loads the
 * environment's `AGENTS.md`, `SYSTEM.md`, and skills (`.pi/skills/*.md`) once
 * (when a relayed env attaches) via `loadContextFiles`, caches the result, and
 * this extension renders the cache as a durable prompt section. The cache is
 * read synchronously at render, so the section never blocks request
 * preparation on an environment round-trip.
 *
 * `loadContextFiles` is the reusable env-reading half (also usable standalone);
 * `createContextFilesExtension` is the prompt-section half. The module is
 * runtime-agnostic (no Node imports); the host owns the cache and the
 * no-environment fallback.
 */
import type { Context } from "@earendil-works/chord/context";
/** The slice of an ExecutionEnv the context loader needs. */
export interface ContextEnv {
    cwd: string;
    joinPath(parts: string[], context: Context): Promise<{
        ok: boolean;
        value?: string;
    }>;
    readTextFile(path: string, context: Context): Promise<{
        ok: boolean;
        value?: string;
    }>;
    listFiles?(path: string, options: {
        maxEntries?: number;
    } | undefined, context: Context): Promise<{
        ok: boolean;
        value?: {
            entries: Array<{
                path: string;
                kind: string;
            }>;
        };
    }>;
}
export interface LoadContextOptions {
    /** Context files to read from the env's cwd, in order. Default ["AGENTS.md", "SYSTEM.md"]. */
    files?: readonly string[];
    /** Skills directory under the cwd; its `*.md` files load in path order. Default ".pi/skills". */
    skillsDir?: string;
    /** Most bytes kept per file (the tail is dropped). Default 32 KiB. */
    maxBytesPerFile?: number;
}
export interface ContextFilesOptions extends LoadContextOptions {
    /** Master switch; the extension renders nothing until true. Default false. */
    enabled?: boolean;
    /**
     * The current primed context, read synchronously at render. The host loads
     * it (via `loadContextFiles` when an env attaches, or config) and returns
     * undefined when there is none.
     */
    getContext: () => string | undefined;
}
/**
 * Read the context files (AGENTS.md / SYSTEM.md / skills) from an environment,
 * returning the combined markdown, or undefined when none have content. Never
 * throws: a read failure or missing file is skipped.
 */
export declare function loadContextFiles(env: ContextEnv, options: LoadContextOptions | undefined, context: Context): Promise<string | undefined>;
export declare function createContextFilesExtension(options: ContextFilesOptions): import("@earendil-works/pi-durable").Extension<import("@earendil-works/pi-durable").ToolRegistration>;
export default createContextFilesExtension;
