import type { Message } from "@earendil-works/pi-ai";
export type FileTouchOperation = "read" | "write" | "edit" | "move" | "delete";
export interface FilesTouchedEntry {
    path: string;
    operations: Set<FileTouchOperation>;
    /** Operation applied most recently — used to drop files deleted later in the session. */
    lastOperation: FileTouchOperation;
    lastTimestamp: number;
}
/**
 * Collect the files touched (read/written/edited/moved/deleted) across the
 * given session messages. Pure — no filesystem access.
 *
 * `cwd` enables merging of relative and absolute references to the same file.
 */
export declare function collectFilesTouched(messages: Message[], cwd?: string | null): FilesTouchedEntry[];
