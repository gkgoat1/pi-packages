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
const DEFAULT_FILES = ["AGENTS.md", "SYSTEM.md"];
const DEFAULT_SKILLS_DIR = ".pi/skills";
function clamp(text, maxBytes) {
    // Cheap bound: the context files are small markdown; a char cut is a safe
    // over-approximation that never splits a read.
    if (text.length <= maxBytes)
        return text;
    return `${text.slice(0, maxBytes)}\n\n… (truncated)`;
}
/**
 * Read the context files (AGENTS.md / SYSTEM.md / skills) from an environment,
 * returning the combined markdown, or undefined when none have content. Never
 * throws: a read failure or missing file is skipped.
 */
export async function loadContextFiles(env, options = {}, context) {
    const files = options.files ?? DEFAULT_FILES;
    const skillsDir = options.skillsDir ?? DEFAULT_SKILLS_DIR;
    const maxBytes = options.maxBytesPerFile ?? 32 * 1024;
    const parts = [];
    for (const file of files) {
        const pathResult = await env.joinPath([env.cwd, file], context);
        if (!pathResult.ok || pathResult.value === undefined)
            continue;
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
                    if (!skillPath.ok || skillPath.value === undefined)
                        continue;
                    const content = await env.readTextFile(skillPath.value, context);
                    if (content.ok && content.value !== undefined && content.value.trim().length > 0) {
                        parts.push(`# skill: ${rel}\n\n${clamp(content.value.trim(), maxBytes)}`);
                    }
                }
            }
        }
    }
    if (parts.length === 0)
        return undefined;
    return `The following project context was loaded from the environment:\n\n${parts.join("\n\n")}`;
}
export function createContextFilesExtension(options) {
    const enabled = options.enabled === true;
    const extension = defineExtension({
        name: "context-files",
        sections: [
            section("agent-context", () => {
                if (!enabled)
                    return undefined;
                return options.getContext();
            }),
        ],
    });
    return extension;
}
export default createContextFilesExtension;
