/**
 * Git working-tree status for file grounding in [Files And Changes].
 *
 * Ported from pi-blackhole@0.5.19 (src/extract/git-status.ts), workerd-safe:
 * the porcelain parsing (`tagFromPorcelain`) is pure; the subprocess that
 * produces it is INJECTED via `configureGitRunner` (workerd has no
 * child_process). With no runner configured, `loadGitFileTags` returns an
 * empty map (fail-closed — no annotations, matching upstream's failure path).
 */
/** Run a git command, returning trimmed stdout, or throwing on failure. */
export type GitRunner = (args: string[], cwd: string) => string;
/** Install the git runner (Node: execFileSync wrapper; workerd: none). */
export declare function configureGitRunner(runner: GitRunner | undefined): void;
/**
 * Map a raw XY porcelain status to a display tag.
 * X = staged column, Y = unstaged column (see `git status --porcelain` docs).
 */
export declare const tagFromPorcelain: (xy: string) => string | null;
/**
 * Collect git working-tree status tags for `cwd`'s repo, or an empty map when
 * no git runner is configured / git fails. Keys are absolute normalized paths.
 */
export declare const loadGitFileTags: (cwd: string) => Map<string, string>;
