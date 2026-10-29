// extensions/context-files/durable.ts
import { defineExtension, section } from "@earendil-works/pi-durable";
var DEFAULT_FILES = ["AGENTS.md", "SYSTEM.md"];
var DEFAULT_SKILLS_DIR = ".pi/skills";
function clamp(text, maxBytes) {
  if (text.length <= maxBytes) return text;
  return `${text.slice(0, maxBytes)}

\u2026 (truncated)`;
}
async function loadContextFiles(env, options = {}, context) {
  const files = options.files ?? DEFAULT_FILES;
  const skillsDir = options.skillsDir ?? DEFAULT_SKILLS_DIR;
  const maxBytes = options.maxBytesPerFile ?? 32 * 1024;
  const parts = [];
  for (const file of files) {
    const pathResult = await env.joinPath([env.cwd, file], context);
    if (!pathResult.ok || pathResult.value === void 0) continue;
    const content = await env.readTextFile(pathResult.value, context);
    if (content.ok && content.value !== void 0 && content.value.trim().length > 0) {
      parts.push(`# ${file}

${clamp(content.value.trim(), maxBytes)}`);
    }
  }
  if (env.listFiles) {
    const skillsPath = await env.joinPath([env.cwd, skillsDir], context);
    if (skillsPath.ok && skillsPath.value !== void 0) {
      const listing = await env.listFiles(skillsPath.value, { maxEntries: 200 }, context);
      if (listing.ok && listing.value) {
        const skillFiles = listing.value.entries.filter((entry) => entry.kind === "file" && entry.path.endsWith(".md")).map((entry) => entry.path).sort();
        for (const rel of skillFiles) {
          const skillPath = await env.joinPath([skillsPath.value, rel], context);
          if (!skillPath.ok || skillPath.value === void 0) continue;
          const content = await env.readTextFile(skillPath.value, context);
          if (content.ok && content.value !== void 0 && content.value.trim().length > 0) {
            parts.push(`# skill: ${rel}

${clamp(content.value.trim(), maxBytes)}`);
          }
        }
      }
    }
  }
  if (parts.length === 0) return void 0;
  return `The following project context was loaded from the environment:

${parts.join("\n\n")}`;
}
function createContextFilesExtension(options) {
  const enabled = options.enabled === true;
  const extension = defineExtension({
    name: "context-files",
    sections: [
      section("agent-context", () => {
        if (!enabled) return void 0;
        return options.getContext();
      })
    ]
  });
  return extension;
}
var durable_default = createContextFilesExtension;
export {
  createContextFilesExtension,
  durable_default as default,
  loadContextFiles
};
