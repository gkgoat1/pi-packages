/**
 * Section building — parses normalized blocks into structured sections.
 *
 * Upstream: https://github.com/sting8k/pi-vcc (src/core/build-sections.ts)
 * Modified by pi-blackhole:
 * - Files And Changes also attributes files from raw session messages via
 *   the file-touch collector (src/extract/file-touch.ts), covering anchor-
 *   based edit tools and bash mutations that PATH_KEYS matching cannot see.
 */
import type { Message } from "@earendil-works/pi-ai";
import type { FileOps, NormalizedBlock } from "../types.js";
import type { SectionData } from "../sections.js";
export interface BuildSectionsInput {
    blocks: NormalizedBlock[];
    /** Raw pre-conversion session messages — enables file-touch attribution. */
    messages?: Message[];
    /** Working directory for relative-path merging in file-touch attribution. */
    cwd?: string;
    /** Pi's own file-op seed lists (read/written/edited). */
    fileOps?: FileOps;
    /** Git working-tree tags (abs path → "staged"/"new"/…), see src/extract/git-status.ts. */
    gitTags?: Map<string, string>;
}
/** Path-like tokens (`src/a.ts`, `/repo/b.md`) used to match an error to its retry. */
export declare const pathTokens: (text: string) => Set<string>;
export declare const buildSections: (input: BuildSectionsInput) => SectionData;
