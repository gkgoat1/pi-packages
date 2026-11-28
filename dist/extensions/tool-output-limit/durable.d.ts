/**
 * Tool Output Limit — pi-durable entrypoint.
 *
 * Durable tools already declare `outputLimits` (`maxBytes`/`maxLines`/
 * `retain`), so this entrypoint is a pair of pure `wrapTool` decorators that
 * raise the caps of the durable `bash` and `read` tools to the configured
 * values. `null` ("unlimited") limits are omitted, leaving the tool's own
 * default. Unlike the pi-coding-agent extension (which replaces the tools to
 * keep full output in private temp files), durable's `bash` already spills
 * oversized output and reports `fullOutputPath`; this wrapper only widens
 * what the model sees.
 */
import { type Extension } from "@earendil-works/pi-durable";
import { type ToolOutputLimitConfig } from "./src/config.js";
export declare function createToolOutputLimitDurableExtension(config: ToolOutputLimitConfig): Extension;
export default createToolOutputLimitDurableExtension;
