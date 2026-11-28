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

let gitRunner: GitRunner | undefined;

/** Install the git runner (Node: execFileSync wrapper; workerd: none). */
export function configureGitRunner(runner: GitRunner | undefined): void {
	gitRunner = runner;
}

/** Normalize separators for stable map keys. */
const normalizeKey = (p: string): string => p.replace(/\\/g, "/");

/** Strip trailing read-slice suffixes so lookups survive "path:10-40" forms. */
const stripReadSliceSuffix = (p: string): string => p.replace(/:(\d+)-(\d+)$/, "");

const CONFLICT_CODES = new Set(["DD", "AU", "UD", "UA", "DU", "AA", "UU"]);

/**
 * Map a raw XY porcelain status to a display tag.
 * X = staged column, Y = unstaged column (see `git status --porcelain` docs).
 */
export const tagFromPorcelain = (xy: string): string | null => {
	const x = xy[0] ?? " ";
	const y = xy[1] ?? " ";

	if (xy === "??") return "new";
	if (x === "!" || y === "!") return null; // ignored files — never annotate
	if (CONFLICT_CODES.has(`${x}${y}`)) return "conflicted";
	if (x === "R" || x === "C") return "renamed";
	if (x === "D" || y === "D") return "deleted";

	const tags: string[] = [];
	if (x !== " ") tags.push("staged");
	if (y !== " ") tags.push("unstaged");
	return tags.length > 0 ? tags.join(",") : null;
};

const splitNullSeparated = (value: string): string[] => value.split("\0").filter(Boolean);

/**
 * Collect git working-tree status tags for `cwd`'s repo, or an empty map when
 * no git runner is configured / git fails. Keys are absolute normalized paths.
 */
export const loadGitFileTags = (cwd: string): Map<string, string> => {
	const tags = new Map<string, string>();
	if (!gitRunner) return tags;

	let gitRoot: string;
	try {
		const root = gitRunner(["rev-parse", "--show-toplevel"], cwd).trim();
		if (!root) return tags;
		gitRoot = root;
	} catch {
		return tags; // not a repo, no git binary, or git refused — no annotations
	}

	let stdout: string;
	try {
		stdout = gitRunner(["status", "--porcelain=1", "-z"], gitRoot);
	} catch {
		return tags;
	}
	if (!stdout) return tags;

	const entries = splitNullSeparated(stdout);
	for (let i = 0; i < entries.length; i += 1) {
		const entry = entries[i];
		if (!entry || entry.length < 4) continue;
		const status = entry.slice(0, 2);
		if (!status.trim()) continue;
		// Porcelain v1 -z rename/copy format: XY new_path \0 old_path \0 —
		// entry.slice(3) is already the new path; skip the old-path entry.
		let filePath = entry.slice(3);
		if ((status.startsWith("R") || status.startsWith("C")) && entries[i + 1]) {
			i += 1;
		}
		if (!filePath) continue;

		const absolute = `${gitRoot.replace(/\/$/, "")}/${filePath}`;
		const tag = tagFromPorcelain(status);
		if (tag) tags.set(normalizeKey(stripReadSliceSuffix(absolute)), tag);
	}

	return tags;
};
