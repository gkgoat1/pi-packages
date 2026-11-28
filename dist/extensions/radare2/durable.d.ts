/**
 * radare2 — pi-durable entrypoint.
 *
 * Unlike the pi-coding-agent extension (long-lived r2pipe sessions over a
 * sandboxed process), the durable tools are *one-shot*: every call runs
 * `r2 -q -c <cmd>... -- <path>` through the conversation's execution
 * environment (`api.env`). That makes analysis work against any durable
 * environment — local Node, a Gondolin VM, or a relayed dev box — and leaves
 * sandboxing to the environment, which is the durable way. Sessions and the
 * Seatbelt/bwrap backends stay host-side (index.ts).
 *
 * Replay policy: the curated read-only tools are `replay: "safe"` (a rerun
 * after a restart just runs r2 again); `r2_cmd` is not, since raw commands
 * may patch the binary.
 */
import { Type } from "typebox";
export interface Radare2DurableOptions {
    /** r2 binary name/path resolved inside the environment. Default "r2". */
    r2Path?: string;
    /** Per-call exec timeout in seconds. Default 120. */
    timeoutSeconds?: number;
    /** Run `aaa` before query commands (functions/disassemble/strings/xrefs). Default true. */
    autoAnalyze?: boolean;
    /** Cap on returned output characters. Default 12_000. */
    maxOutputChars?: number;
}
/** One-shot r2 argv; analysis depth is expressed as -c commands, never aaj/aaaj (they hang some builds). */
export declare function r2OneshotArgv(location: string, commands: readonly string[], r2Path?: string, evals?: readonly string[]): string[];
export declare function createRadare2DurableExtension(options?: Radare2DurableOptions): import("@earendil-works/pi-durable").Extension<import("@earendil-works/pi-durable").ToolRegistration<Type.TObject<{
    path: Type.TString;
    level: Type.TOptional<Type.TUnion<[Type.TLiteral<"aa">, Type.TLiteral<"aaa">, Type.TLiteral<"aaaa">]>>;
}>, import("@earendil-works/chord/json").JsonValue, import("@earendil-works/chord/json").JsonValue> | import("@earendil-works/pi-durable").ToolRegistration<Type.TObject<{
    path: Type.TString;
    filter: Type.TOptional<Type.TString>;
    limit: Type.TOptional<Type.TNumber>;
    analyze: Type.TOptional<Type.TBoolean>;
}>, import("@earendil-works/chord/json").JsonValue, import("@earendil-works/chord/json").JsonValue> | import("@earendil-works/pi-durable").ToolRegistration<Type.TObject<{
    path: Type.TString;
    target: Type.TString;
    length: Type.TOptional<Type.TNumber>;
    analyze: Type.TOptional<Type.TBoolean>;
}>, import("@earendil-works/chord/json").JsonValue, import("@earendil-works/chord/json").JsonValue> | import("@earendil-works/pi-durable").ToolRegistration<Type.TObject<{
    path: Type.TString;
    wholeBin: Type.TOptional<Type.TBoolean>;
    minLength: Type.TOptional<Type.TNumber>;
    limit: Type.TOptional<Type.TNumber>;
}>, import("@earendil-works/chord/json").JsonValue, import("@earendil-works/chord/json").JsonValue> | import("@earendil-works/pi-durable").ToolRegistration<Type.TObject<{
    path: Type.TString;
    target: Type.TString;
    direction: Type.TUnion<[Type.TLiteral<"to">, Type.TLiteral<"from">]>;
    analyze: Type.TOptional<Type.TBoolean>;
}>, import("@earendil-works/chord/json").JsonValue, import("@earendil-works/chord/json").JsonValue> | import("@earendil-works/pi-durable").ToolRegistration<Type.TObject<{
    path: Type.TString;
    command: Type.TString;
    analyze: Type.TOptional<Type.TBoolean>;
}>, import("@earendil-works/chord/json").JsonValue, import("@earendil-works/chord/json").JsonValue>>;
export default createRadare2DurableExtension;
