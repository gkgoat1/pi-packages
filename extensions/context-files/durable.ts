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

import { defineExtension, section } from "@earendil-works/pi-durable";
import type { Context } from "@earendil-works/chord/context";

/** The slice of an ExecutionEnv the context loader needs. */
export interface ContextEnv {
	cwd: string;
	joinPath(parts: string[], context: Context): Promise<{ ok: boolean; value?: string }>;
	readTextFile(path: string, context: Context): Promise<{ ok: boolean; value?: string }>;
	listFiles?(path: string, options: { maxEntries?: number } | undefined, context: Context): Promise<{ ok: boolean; value?: { entries: Array<{ path: string; kind: string }> } }>;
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

const DEFAULT_FILES = ["AGENTS.md", "SYSTEM.md"] as const;
const DEFAULT_SKILLS_DIR = ".pi/skills";

function clamp(text: string, maxBytes: number): string {
	// Cheap bound: the context files are small markdown; a char cut is a safe
	// over-approximation that never splits a read.
	if (text.length <= maxBytes) return text;
	return `${text.slice(0, maxBytes)}\n\n… (truncated)`;
}

/**
 * Read the context files (AGENTS.md / SYSTEM.md / skills) from an environment,
 * returning the combined markdown, or undefined when none have content. Never
 * throws: a read failure or missing file is skipped.
 */
export async function loadContextFiles(env: ContextEnv, options: LoadContextOptions = {}, context: Context): Promise<string | undefined> {
	const files = options.files ?? DEFAULT_FILES;
	const skillsDir = options.skillsDir ?? DEFAULT_SKILLS_DIR;
	const maxBytes = options.maxBytesPerFile ?? 32 * 1024;
	const parts: string[] = [];
	for (const file of files) {
		const pathResult = await env.joinPath([env.cwd, file], context);
		if (!pathResult.ok || pathResult.value === undefined) continue;
		const content = await env.readTextFile(pathResult.value, context);
		if (content.ok && content.value !== undefined && content.value.trim().length > 0) {
			parts.push(`# ${file}\n\n${clamp(content.value.trim(), maxBytes)}`);
		}
	}
	if (env.listFiles) {
		const skillsPath = await env.joinPath([env.cwd, skillsDir], context);
		if (skillsPath.ok && skillsPath.value !== undefined) {
			const listing = await env.listFiles(skillsPath.value, { maxEntries: 200 }, context);
			if (listing.ok && listing.value) {
				const skillFiles = listing.value.entries
					.filter((entry) => entry.kind === "file" && entry.path.endsWith(".md"))
					.map((entry) => entry.path)
					.sort();
				for (const rel of skillFiles) {
					const skillPath = await env.joinPath([skillsPath.value, rel], context);
					if (!skillPath.ok || skillPath.value === undefined) continue;
					const content = await env.readTextFile(skillPath.value, context);
					if (content.ok && content.value !== undefined && content.value.trim().length > 0) {
						parts.push(`# skill: ${rel}\n\n${clamp(content.value.trim(), maxBytes)}`);
					}
				}
			}
		}
	}
	if (parts.length === 0) return undefined;
	return `The following project context was loaded from the environment:\n\n${parts.join("\n\n")}`;
}

export function createContextFilesExtension(options: ContextFilesOptions) {
	const enabled = options.enabled === true;
	const extension = defineExtension({
		name: "context-files",
		sections: [
			section("agent-context", () => {
				if (!enabled) return undefined;
				return options.getContext();
			}),
		],
	});
	return extension;
}

export default createContextFilesExtension;
