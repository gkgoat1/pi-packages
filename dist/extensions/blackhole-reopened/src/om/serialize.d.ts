/**
 * Serialize branch entries and render source-addressed chunks.
 *
 * Upstream: https://github.com/elpapi42/pi-observational-memory (src/serialize.ts)
 * Amended: observer-side serialization (serializeBranchEntries /
 * serializeSourceAddressedBranchEntries / isDeliveredSourceEntry) no longer
 * renders `custom_message` entries — extension injections aimed at the main
 * session model must not enter observer chunks or coverage (see
 * SOURCE_ENTRY_TYPES in om/ledger/progress.ts). Recall rendering
 * (renderRecallSourceEntry) still surfaces them.
 */
import type { Message } from "@earendil-works/pi-ai";
export declare function serializeConversation(messages: Message[]): string;
export declare function nowTimestamp(): string;
export declare const MAX_RECORD_CONTENT_CHARS = 10000;
export declare function truncateRecordContent(content: string): string;
export type RenderableEntry = {
    type: string;
    id?: string;
    timestamp?: string;
    message?: unknown;
    customType?: string;
    content?: unknown;
    summary?: unknown;
};
export declare function serializeBranchEntries(entries: RenderableEntry[]): string;
export type SourceAddressedSerialization = {
    text: string;
    sourceEntryIds: string[];
    /** Entry id -> local "YYYY-MM-DD HH:MM" display timestamp, matching the inline time
     *  rendered for that entry in `text`. Lets callers timestamp derived records
     *  programmatically instead of trusting LLM-reported times. */
    sourceEntryTimestamps: Record<string, string>;
};
export declare function isDeliveredSourceEntry(entry: RenderableEntry): entry is RenderableEntry & {
    id: string;
};
export declare function serializeSourceAddressedBranchEntries(entries: RenderableEntry[]): SourceAddressedSerialization;
export declare function renderRecallSourceEntry(entry: RenderableEntry): string | null;
export declare function renderRecallSourceEntries(entries: RenderableEntry[]): string;
