import type { FileOps, NormalizedBlock } from "../types.js";
import type { FilesTouchedEntry } from "./file-touch.js";
interface FileActivity {
    read: Set<string>;
    modified: Set<string>;
    created: Set<string>;
    /** Display path → git word tag ("staged", "new", …); only when git status was provided. */
    gitTags?: Map<string, string>;
}
export declare const extractFiles: (blocks: NormalizedBlock[], fileOps?: FileOps, touched?: FilesTouchedEntry[], gitTags?: Map<string, string>, cwd?: string) => FileActivity;
/**
 * Render one file category as a single section item: a `Name (n):` header
 * followed by one path per line (indented so merge parser recognizes them
 * as continuation lines). One entry per line (instead of a wrapped
 * comma-joined bullet) keeps long paths scannable and never splits a path
 * mid-word at the wrap width. Entries carry trailing commas so the list
 * still parses after `sectionOf` rejoins continuation lines during
 * cross-compaction merge.
 */
export declare const formatFileList: (category: string, paths: string[], limit: number, 
/** Preserved historical total — merge output may exceed the parsed entry count. */
total?: number) => string;
export {};
