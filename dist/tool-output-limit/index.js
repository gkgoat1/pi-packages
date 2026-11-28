import { createRequire as __createRequire } from "node:module";
__createRequire(import.meta.url);
import { createWriteStream, existsSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { chmod, mkdtemp, readFile, rm } from "node:fs/promises";
import { createReadToolDefinition } from "@earendil-works/pi-coding-agent";
// extensions/tool-output-limit/src/config.ts
const TOOL_NAMES = [
	"bash",
	"read",
	"grep",
	"find",
	"ls"
];
const DEFAULT_CONFIG = {
	enabled: false,
	maxBytes: 4194304,
	maxLines: 5e4,
	hardMaxBytes: 67108864,
	tools: {},
	tempOutput: {
		retain: true,
		directory: null
	}
};
var ConfigError = class extends Error {};
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseLimit(value, name) {
	if (value === void 0) return void 0;
	if (value === "unlimited" || value === null) return null;
	if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) throw new ConfigError(`${name} must be a positive safe integer or "unlimited"`);
	return value;
}
function parseBoolean(value, name) {
	if (value === void 0) return void 0;
	if (typeof value !== "boolean") throw new ConfigError(`${name} must be a boolean`);
	return value;
}
function parseObject(value, source) {
	if (!isRecord(value)) throw new ConfigError(`${source} must contain a JSON object`);
	return value;
}
function readJson(path) {
	if (!existsSync(path)) return void 0;
	try {
		return parseObject(JSON.parse(readFileSync(path, "utf8")), path);
	} catch (error) {
		throw error instanceof ConfigError ? error : new ConfigError(`Cannot parse ${path}: ${error instanceof Error ? error.message : String(error)}`);
	}
}
function merge(...sources) {
	return Object.assign({}, ...sources.filter((source) => source !== void 0));
}
function valueOrDefault(value, fallback) {
	return value === void 0 ? fallback : value;
}
function parseConfig(raw) {
	const toolsRaw = raw.tools === void 0 ? {} : parseObject(raw.tools, "tools");
	const tools = {};
	for (const name of TOOL_NAMES) {
		if (toolsRaw[name] === void 0) continue;
		const tool = parseObject(toolsRaw[name], `tools.${name}`);
		const maxBytes = parseLimit(tool.maxBytes, `tools.${name}.maxBytes`);
		const maxLines = parseLimit(tool.maxLines, `tools.${name}.maxLines`);
		tools[name] = {
			...maxBytes === void 0 ? {} : { maxBytes },
			...maxLines === void 0 ? {} : { maxLines }
		};
	}
	const tempRaw = raw.tempOutput === void 0 ? {} : parseObject(raw.tempOutput, "tempOutput");
	const directory = tempRaw.directory;
	if (directory !== void 0 && directory !== null && typeof directory !== "string") throw new ConfigError("tempOutput.directory must be a string or null");
	return {
		enabled: valueOrDefault(parseBoolean(raw.enabled, "enabled"), DEFAULT_CONFIG.enabled),
		maxBytes: valueOrDefault(parseLimit(raw.maxBytes, "maxBytes"), DEFAULT_CONFIG.maxBytes),
		maxLines: valueOrDefault(parseLimit(raw.maxLines, "maxLines"), DEFAULT_CONFIG.maxLines),
		hardMaxBytes: valueOrDefault(parseLimit(raw.hardMaxBytes, "hardMaxBytes"), DEFAULT_CONFIG.hardMaxBytes),
		tools,
		tempOutput: {
			retain: valueOrDefault(parseBoolean(tempRaw.retain, "tempOutput.retain"), DEFAULT_CONFIG.tempOutput.retain),
			directory: directory === void 0 ? DEFAULT_CONFIG.tempOutput.directory : directory
		}
	};
}
function envOverrides(env) {
	const result = {};
	if (env.PI_TOOL_OUTPUT_LIMIT_ENABLED !== void 0) {
		if (env.PI_TOOL_OUTPUT_LIMIT_ENABLED !== "true" && env.PI_TOOL_OUTPUT_LIMIT_ENABLED !== "false") throw new ConfigError("PI_TOOL_OUTPUT_LIMIT_ENABLED must be true or false");
		result.enabled = env.PI_TOOL_OUTPUT_LIMIT_ENABLED === "true";
	}
	for (const [envName, field] of [["PI_TOOL_OUTPUT_LIMIT_MAX_BYTES", "maxBytes"], ["PI_TOOL_OUTPUT_LIMIT_MAX_LINES", "maxLines"]]) {
		const value = env[envName];
		if (value === void 0) continue;
		result[field] = value === "unlimited" ? "unlimited" : Number(value);
	}
	return result;
}
function loadConfig(options) {
	const env = options.env ?? process.env;
	const home = options.home ?? homedir();
	return parseConfig(merge(readJson(join(home, ".pi", "agent", "tool-output-limit.json")), options.trusted ? readJson(join(options.cwd, ".pi", "tool-output-limit.json")) : void 0, env.PI_TOOL_OUTPUT_LIMIT_CONFIG === void 0 ? void 0 : parseObject(JSON.parse(env.PI_TOOL_OUTPUT_LIMIT_CONFIG), "PI_TOOL_OUTPUT_LIMIT_CONFIG"), envOverrides(env)));
}
function limitsFor(config, tool) {
	const override = config.tools[tool] ?? {};
	return {
		maxBytes: override.maxBytes === void 0 ? config.maxBytes : override.maxBytes,
		maxLines: override.maxLines === void 0 ? config.maxLines : override.maxLines,
		hardMaxBytes: config.hardMaxBytes
	};
}
// node_modules/typebox/build/system/memory/metrics.mjs
/** TypeBox instantiation metrics */
const Metrics = {
	assign: 0,
	create: 0,
	clone: 0,
	discard: 0,
	update: 0
};
// node_modules/typebox/build/guard/guard.mjs
/** Returns true if this value is an array */
function IsArray(value) {
	return Array.isArray(value);
}
/** Returns true if this value is null */
function IsNull(value) {
	return IsEqual(value, null);
}
/** Returns true if this value is an object */
function IsObject(value) {
	return IsEqual(typeof value, "object") && !IsNull(value);
}
function IsEqual(left, right) {
	return left === right;
}
/** Returns true if the value appears to be an instance of a class. */
function IsClassInstance(value) {
	if (!IsObject(value)) return false;
	const proto = globalThis.Object.getPrototypeOf(value);
	if (IsNull(proto)) return false;
	return IsEqual(typeof proto.constructor, "function") && !(IsEqual(proto.constructor, globalThis.Object) || IsEqual(proto.constructor.name, "Object"));
}
/** Returns true if the PropertyKey is Unsafe (ref: prototype-pollution). */
function IsUnsafePropertyKey(key) {
	return IsEqual(key, "__proto__") || IsEqual(key, "constructor") || IsEqual(key, "prototype");
}
/** Returns true if this value has this property key */
function HasPropertyKey(value, key) {
	return IsUnsafePropertyKey(key) ? Object.prototype.hasOwnProperty.call(value, key) : key in value;
}
/** Returns property keys for this object via `Object.getOwnPropertyNames({ ... })` */
function Keys(value) {
	return Object.getOwnPropertyNames(value);
}
/** Returns the property keys for this object via `Object.getOwnPropertySymbols({ ... })` */
function Symbols(value) {
	return Object.getOwnPropertySymbols(value);
}
// node_modules/typebox/build/guard/globals.mjs
function IsTypeArray(value) {
	return globalThis.ArrayBuffer.isView(value);
}
/** Returns true if the value is a RegExp */
function IsRegExp(value) {
	return value instanceof globalThis.RegExp;
}
/** Returns true if the value is a Set */
function IsSet(value) {
	return value instanceof globalThis.Set;
}
/** Returns true if the value is a Map */
function IsMap(value) {
	return value instanceof globalThis.Map;
}
// node_modules/typebox/build/system/settings/settings.mjs
const settings = {
	immutableTypes: false,
	maxErrors: 8,
	maxInstantiationCount: 128,
	useAcceleration: true,
	exactOptionalPropertyTypes: false,
	enumerableKind: false,
	correctiveParse: false,
	unionPrioritySort: true
};
/** Gets current system settings */
function Get() {
	return settings;
}
// node_modules/typebox/build/system/memory/freeze.mjs
/** Conditionally freezes the value if `immutableTypes` is true, otherwise no action. */
function Freeze(value) {
	return Get().immutableTypes ? Object.freeze(value) : value;
}
// node_modules/typebox/build/system/memory/clone.mjs
function FromClassInstance(value) {
	return value;
}
function IsSchemaObject(value) {
	return HasPropertyKey(value, "~kind") || HasPropertyKey(value, "~unsafe");
}
function FromSchemaObject(value) {
	const result = {};
	for (const key of Keys(value)) {
		if (IsUnsafePropertyKey(key)) continue;
		const descriptor = Object.getOwnPropertyDescriptor(value, key);
		descriptor.value = FromValue(descriptor.value);
		if (IsEqual(descriptor.enumerable, true)) result[key] = descriptor.value;
		else Object.defineProperty(result, key, descriptor);
	}
	return result;
}
function FromPlainObject(value) {
	const result = {};
	for (const key of Keys(value)) {
		if (IsUnsafePropertyKey(key)) continue;
		result[key] = FromValue(value[key]);
	}
	for (const key of Symbols(value)) result[key] = FromValue(value[key]);
	return result;
}
function FromObject(value) {
	return IsClassInstance(value) ? FromClassInstance(value) : IsSchemaObject(value) ? FromSchemaObject(value) : FromPlainObject(value);
}
function FromArray(value) {
	return value.map((element) => FromValue(element));
}
function FromTypedArray(value) {
	return value.slice();
}
function FromRegExp(value) {
	return new RegExp(value.source, value.flags);
}
function FromMap(value) {
	return new Map(FromValue([...value.entries()]));
}
function FromSet(value) {
	return new Set(FromValue([...value.values()]));
}
function FromValue(value) {
	return IsTypeArray(value) ? FromTypedArray(value) : IsRegExp(value) ? FromRegExp(value) : IsMap(value) ? FromMap(value) : IsSet(value) ? FromSet(value) : IsArray(value) ? FromArray(value) : IsObject(value) ? FromObject(value) : value;
}
/**
* Returns a Clone of the given value. This function is similar to structuredClone()
* but also supports deep cloning instances of Map, Set and TypeArray.
*/
function Clone(value) {
	Metrics.clone += 1;
	return FromValue(value);
}
// node_modules/typebox/build/system/memory/create.mjs
function MergeHidden(left, right) {
	for (const key of Object.keys(right)) Object.defineProperty(left, key, {
		configurable: true,
		writable: true,
		enumerable: false,
		value: right[key]
	});
	return left;
}
function Merge(left, right) {
	return {
		...left,
		...right
	};
}
/**
* Creates an object with hidden, enumerable, and optional property sets. This function
* ensures types are instantiated according to configuration rules for enumerable and
* non-enumerable properties.
*/
function Create(hidden, enumerable, options = {}) {
	Metrics.create += 1;
	const withOptions = Merge(enumerable, options);
	return Freeze(Get().enumerableKind ? Merge(withOptions, hidden) : MergeHidden(withOptions, hidden));
}
// node_modules/typebox/build/system/memory/update.mjs
/**
* Updates a value with new properties while preserving property enumerability. Use this function to modify
* existing types without altering their configuration.
*/
function Update(current, hidden, enumerable) {
	Metrics.update += 1;
	const settings = Get();
	const result = Clone(current);
	for (const key of Object.keys(hidden)) Object.defineProperty(result, key, {
		configurable: true,
		writable: true,
		enumerable: settings.enumerableKind,
		value: hidden[key]
	});
	for (const key of Object.keys(enumerable)) Object.defineProperty(result, key, {
		configurable: true,
		enumerable: true,
		writable: true,
		value: enumerable[key]
	});
	return Freeze(result);
}
// node_modules/typebox/build/type/types/schema.mjs
function IsSchema(value) {
	return IsObject(value);
}
// node_modules/typebox/build/type/engine/optional/instantiate_add.mjs
function AddOptionalOperation(type) {
	return Update(type, { "~optional": true }, {});
}
function AddOptionalAction(type, options) {
	return Update(AddOptionalOperation(type), {}, options);
}
// node_modules/typebox/build/type/action/_add_optional.mjs
/** Applies an AddOptional action to a type. */
function AddOptional(type, options = {}) {
	return AddOptionalAction(type, options);
}
// node_modules/typebox/build/type/types/_optional.mjs
/** Applies an Optional modifier to the given type. */
function Optional(type) {
	return AddOptional(type);
}
/** Returns true if the given value is TOptional */
function IsOptional(value) {
	return IsSchema(value) && HasPropertyKey(value, "~optional");
}
// node_modules/typebox/build/type/types/properties.mjs
/** Creates a RequiredArray derived from the given TProperties value. */
function RequiredArray(properties) {
	return Keys(properties).filter((key) => !IsOptional(properties[key]));
}
// node_modules/typebox/build/type/types/object.mjs
/** Creates an Object type. */
function _Object_(properties, options = {}) {
	const requiredKeys = RequiredArray(properties);
	return Create({ "~kind": "Object" }, {
		type: "object",
		...requiredKeys.length > 0 ? { required: requiredKeys } : {},
		properties
	}, options);
}
// node_modules/typebox/build/system/hashing/hash.mjs
var ByteMarker;
(function(ByteMarker) {
	ByteMarker[ByteMarker["Array"] = 0] = "Array";
	ByteMarker[ByteMarker["BigInt"] = 1] = "BigInt";
	ByteMarker[ByteMarker["Boolean"] = 2] = "Boolean";
	ByteMarker[ByteMarker["Date"] = 3] = "Date";
	ByteMarker[ByteMarker["Constructor"] = 4] = "Constructor";
	ByteMarker[ByteMarker["Function"] = 5] = "Function";
	ByteMarker[ByteMarker["Null"] = 6] = "Null";
	ByteMarker[ByteMarker["Number"] = 7] = "Number";
	ByteMarker[ByteMarker["Object"] = 8] = "Object";
	ByteMarker[ByteMarker["RegExp"] = 9] = "RegExp";
	ByteMarker[ByteMarker["String"] = 10] = "String";
	ByteMarker[ByteMarker["Symbol"] = 11] = "Symbol";
	ByteMarker[ByteMarker["TypeArray"] = 12] = "TypeArray";
	ByteMarker[ByteMarker["Undefined"] = 13] = "Undefined";
})(ByteMarker || (ByteMarker = {}));
Array.from({ length: 256 }).map((_, i) => BigInt(i));
const F64 = /* @__PURE__ */ new Float64Array(1);
new DataView(F64.buffer);
new Uint8Array(F64.buffer);
new TextEncoder();
// node_modules/typebox/build/type/types/integer.mjs
const IntegerPattern = "-?(?:0|[1-9][0-9]*)";
// node_modules/typebox/build/type/types/number.mjs
/** Creates a Number type. */
function Number$1(options) {
	return Create({ "~kind": "Number" }, { type: "number" }, options);
}
// node_modules/typebox/build/type/types/string.mjs
/** Creates a String type. */
function String$1(options) {
	return Create({ "~kind": "String" }, { type: "string" }, options);
}
// node_modules/typebox/build/type/types/record.mjs
const IntegerKey = `^${IntegerPattern}$`;
// node_modules/typebox/build/type/script/token/internal/char.mjs
function Range(start, end) {
	return Array.from({ length: end - start + 1 }, (_, i) => String.fromCharCode(start + i));
}
const Alpha = [...Range(97, 122), ...Range(65, 90)];
const Digit = ["0", ...Range(49, 57)];
[...Digit];
[...[
	...Alpha,
	"_",
	"$"
], ...Digit];
[...Digit];
new RegExp(IntegerKey);
// extensions/tool-output-limit/src/streaming-output.ts
function byteLength(text) {
	return Buffer.byteLength(text, "utf8");
}
function effectiveByteLimit(limits) {
	if (limits.maxBytes === null) return limits.hardMaxBytes;
	if (limits.hardMaxBytes === null) return limits.maxBytes;
	return Math.min(limits.maxBytes, limits.hardMaxBytes);
}
function takeTail(text, maxBytes) {
	const data = Buffer.from(text, "utf8");
	if (data.length <= maxBytes) return text;
	let start = data.length - maxBytes;
	while (start < data.length && (data[start] & 192) === 128) start++;
	return data.subarray(start).toString("utf8");
}
/** Streams raw bytes to a private file while retaining only a bounded decoded tail. */
var StreamingOutput = class StreamingOutput {
	directory;
	limits;
	decoder = new TextDecoder();
	stream;
	tail = "";
	totalBytes = 0;
	totalLines = 0;
	hasOpenLine = false;
	closed = false;
	constructor(directory, limits) {
		this.directory = directory;
		this.limits = limits;
		this.stream = createWriteStream(join(directory, "output.log"), { mode: 384 });
	}
	static async create(limits, parent) {
		const directory = await mkdtemp(join(parent ?? tmpdir(), "pi-tool-output-"));
		await chmod(directory, 448);
		return new StreamingOutput(directory, limits);
	}
	get fullOutputPath() {
		return join(this.directory, "output.log");
	}
	append(chunk) {
		if (this.closed) throw new Error("Cannot append after output is closed");
		const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
		this.stream.write(bytes);
		const text = this.decoder.decode(bytes, { stream: true });
		this.consume(text);
	}
	consume(text) {
		if (!text) return;
		this.totalBytes += byteLength(text);
		let start = 0;
		for (;;) {
			const newline = text.indexOf("\n", start);
			if (newline === -1) break;
			this.totalLines++;
			this.hasOpenLine = false;
			start = newline + 1;
		}
		if (start < text.length) this.hasOpenLine = true;
		this.tail += text;
		const byteLimit = effectiveByteLimit(this.limits) ?? 67108864;
		this.tail = takeTail(this.tail, Math.max(byteLimit * 2, 1024));
	}
	async close() {
		if (this.closed) return;
		this.closed = true;
		this.consume(this.decoder.decode());
		await new Promise((resolve, reject) => {
			this.stream.once("error", reject);
			this.stream.once("finish", resolve);
			this.stream.end();
		});
	}
	snapshot() {
		const maxBytes = effectiveByteLimit(this.limits);
		const maxLines = this.limits.maxLines;
		const lines = this.tail.endsWith("\n") ? this.tail.slice(0, -1).split("\n") : this.tail.split("\n");
		let selected = [];
		let bytes = 0;
		let truncatedBy = null;
		for (let index = lines.length - 1; index >= 0; index--) {
			if (maxLines !== null && selected.length >= maxLines) {
				truncatedBy ??= "lines";
				break;
			}
			const candidate = lines[index];
			const candidateBytes = byteLength(candidate) + (selected.length ? 1 : 0);
			if (maxBytes !== null && bytes + candidateBytes > maxBytes) {
				truncatedBy ??= "bytes";
				if (selected.length === 0) selected = [takeTail(candidate, maxBytes)];
				break;
			}
			selected.unshift(candidate);
			bytes += candidateBytes;
		}
		const content = selected.join("\n");
		const totalLines = this.totalLines + (this.hasOpenLine ? 1 : 0);
		const truncated = maxBytes !== null && this.totalBytes > maxBytes || maxLines !== null && totalLines > maxLines;
		if (truncated && truncatedBy === null) truncatedBy = maxBytes !== null && this.totalBytes > maxBytes ? "bytes" : "lines";
		return {
			content,
			truncation: {
				truncated,
				truncatedBy,
				totalBytes: this.totalBytes,
				totalLines,
				outputBytes: byteLength(content),
				outputLines: content === "" ? 0 : content.split("\n").length,
				maxBytes,
				maxLines
			},
			fullOutputPath: this.fullOutputPath
		};
	}
	async remove() {
		await rm(this.directory, {
			recursive: true,
			force: true
		});
	}
};
// extensions/tool-output-limit/src/bash.ts
const schema$1 = _Object_({
	command: String$1({ description: "Shell command to execute" }),
	timeout: Optional(Number$1({ description: "Timeout in seconds (optional, no default timeout)" }))
});
function resultText(snapshot) {
	let text = snapshot.content || "(no output)";
	if (snapshot.truncation.truncated) text += `\n\n[Output truncated: showing ${snapshot.truncation.outputLines} of ${snapshot.truncation.totalLines} lines; full output: ${snapshot.fullOutputPath}]`;
	return text;
}
function registerBashOverride(pi, config) {
	const limits = limitsFor(config, "bash");
	pi.registerTool({
		name: "bash",
		label: "bash",
		description: "Execute bash commands. Output limits are configured by tool-output-limit; full output is retained in a private temporary file.",
		parameters: schema$1,
		async execute(_id, { command, timeout }, signal, onUpdate, ctx) {
			const output = await StreamingOutput.create(limits, config.tempOutput.directory);
			const child = spawn(process.env.SHELL || "/bin/bash", ["-lc", command], {
				cwd: ctx.cwd,
				stdio: [
					"ignore",
					"pipe",
					"pipe"
				],
				detached: process.platform !== "win32"
			});
			let timedOut = false;
			const kill = () => {
				if (!child.pid) return;
				if (process.platform !== "win32") process.kill(-child.pid, "SIGKILL");
				else child.kill("SIGKILL");
			};
			const timer = timeout === void 0 ? void 0 : setTimeout(() => {
				timedOut = true;
				kill();
			}, timeout * 1e3);
			const onAbort = () => kill();
			signal?.addEventListener("abort", onAbort, { once: true });
			child.stdout?.on("data", (data) => {
				output.append(data);
				onUpdate?.({
					content: [{
						type: "text",
						text: output.snapshot().content
					}],
					details: {}
				});
			});
			child.stderr?.on("data", (data) => {
				output.append(data);
				onUpdate?.({
					content: [{
						type: "text",
						text: output.snapshot().content
					}],
					details: {}
				});
			});
			const exitCode = await new Promise((resolve, reject) => {
				child.once("error", reject);
				child.once("close", resolve);
			});
			if (timer) clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
			await output.close();
			if (signal?.aborted) throw new Error("aborted");
			if (timedOut) throw new Error(`timeout:${timeout}`);
			const snapshot = output.snapshot();
			return {
				content: [{
					type: "text",
					text: resultText(snapshot)
				}],
				details: {
					exitCode,
					truncation: snapshot.truncation,
					fullOutputPath: snapshot.fullOutputPath
				}
			};
		}
	});
}
// extensions/tool-output-limit/src/read.ts
const schema = _Object_({
	path: String$1({ description: "Path to the file to read (relative or absolute)" }),
	offset: Optional(Number$1({ description: "Line number to start reading from (1-indexed)" })),
	limit: Optional(Number$1({ description: "Maximum number of lines to read" }))
});
function isImage(buffer) {
	return buffer[0] === 137 && buffer.subarray(1, 4).toString() === "PNG" || buffer.subarray(0, 3).toString() === "GIF" || buffer[0] === 255 && buffer[1] === 216 || buffer.subarray(0, 4).toString() === "RIFF";
}
function registerReadOverride(pi, config) {
	const limits = limitsFor(config, "read");
	const native = createReadToolDefinition(process.cwd());
	pi.registerTool({
		name: "read",
		label: "read",
		description: "Read text files with configurable tool-output-limit byte and line caps; images retain Pi's native behavior.",
		parameters: schema,
		async execute(id, params, signal, update, ctx) {
			const path = params.path.startsWith("/") ? params.path : `${ctx.cwd}/${params.path}`;
			const buffer = await readFile(path);
			if (isImage(buffer)) return native.execute(id, params, signal, update, ctx);
			const lines = buffer.toString("utf8").split("\n");
			const start = Math.max(0, (params.offset ?? 1) - 1);
			const selected = lines.slice(start, params.limit === void 0 ? void 0 : start + params.limit);
			const maxBytes = limits.maxBytes === null ? limits.hardMaxBytes : limits.hardMaxBytes === null ? limits.maxBytes : Math.min(limits.maxBytes, limits.hardMaxBytes);
			const output = [];
			let bytes = 0;
			for (const line of selected) {
				if (limits.maxLines !== null && output.length >= limits.maxLines) break;
				const next = Buffer.byteLength(line) + (output.length ? 1 : 0);
				if (maxBytes !== null && bytes + next > maxBytes) break;
				output.push(line);
				bytes += next;
			}
			const truncated = output.length < selected.length;
			let text = output.join("\n");
			if (truncated) text += `\n\n[Showing lines ${start + 1}-${start + output.length} of ${lines.length}; use offset=${start + output.length + 1} to continue.]`;
			return {
				content: [{
					type: "text",
					text
				}],
				details: truncated ? { truncation: {
					truncated,
					totalLines: selected.length,
					totalBytes: Buffer.byteLength(selected.join("\n")),
					outputLines: output.length,
					outputBytes: bytes,
					maxLines: limits.maxLines,
					maxBytes
				} } : void 0
			};
		}
	});
}
// extensions/tool-output-limit/index.ts
function status(config) {
	const format = (value) => value === null ? "unlimited" : `${value.toLocaleString()}`;
	const lines = [`tool-output-limit: ${config.enabled ? "enabled" : "disabled"}`, `default: ${format(config.maxBytes)} bytes, ${format(config.maxLines)} lines; hard cap: ${format(config.hardMaxBytes)} bytes`];
	for (const tool of TOOL_NAMES) {
		const limits = limitsFor(config, tool);
		lines.push(`${tool}: ${format(limits.maxBytes)} bytes, ${format(limits.maxLines)} lines`);
	}
	return lines.join("\n");
}
function toolOutputLimit(pi) {
	let config = {
		enabled: false,
		maxBytes: 0,
		maxLines: 0,
		hardMaxBytes: 0,
		tools: {},
		tempOutput: {
			retain: true,
			directory: null
		}
	};
	let error;
	const refresh = (cwd, trusted) => {
		try {
			config = loadConfig({
				cwd,
				trusted
			});
			error = void 0;
		} catch (cause) {
			config = {
				enabled: false,
				maxBytes: 0,
				maxLines: 0,
				hardMaxBytes: 0,
				tools: {},
				tempOutput: {
					retain: true,
					directory: null
				}
			};
			error = cause instanceof Error ? cause.message : String(cause);
		}
	};
	let toolsRegistered = false;
	pi.on("session_start", (_event, ctx) => {
		refresh(ctx.cwd, ctx.isProjectTrusted());
		if (!error && config.enabled && !toolsRegistered) {
			registerBashOverride(pi, config);
			registerReadOverride(pi, config);
			toolsRegistered = true;
		}
		if (ctx.hasUI && error) ctx.ui.notify(`tool-output-limit disabled: ${error}`, "error");
	});
	pi.registerCommand("tool-output-limit", {
		description: "Show or reload tool-output-limit configuration",
		handler: async (args, ctx) => {
			if (args.trim() === "reload") {
				refresh(ctx.cwd, ctx.isProjectTrusted());
				if (error) {
					if (ctx.hasUI) ctx.ui.notify(`tool-output-limit disabled: ${error}`, "error");
					return;
				}
				await ctx.reload();
				return;
			}
			refresh(ctx.cwd, ctx.isProjectTrusted());
			const message = error ? `tool-output-limit disabled: ${error}` : status(config);
			if (ctx.hasUI) ctx.ui.notify(message, error ? "error" : "info");
		}
	});
}
export { ConfigError, toolOutputLimit as default, limitsFor, loadConfig };
