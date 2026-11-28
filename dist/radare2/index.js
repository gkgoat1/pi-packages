import { createRequire as __createRequire } from "node:module";
__createRequire(import.meta.url);
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
// extensions/radare2/src/config.ts
/**
* Layered configuration for the radare2 extension.
*
* Precedence (later wins):
*   1. ~/.pi/agent/radare2.json
*   2. .pi/radare2.json (trusted projects only — the caller gates this)
*   3. PI_R2_CONFIG (JSON object) plus PI_R2_* scalar env vars
*/
const DEFAULT_CONFIG = {
	enabled: "auto",
	r2Path: "radare2",
	timeoutMs: 3e4,
	maxOutputBytes: 262144,
	maxOpenSessions: 4,
	autoAnalyze: true,
	allowProjects: true,
	allowRemote: false,
	sandbox: {
		backend: "auto",
		extraSeatbeltDenies: []
	}
};
function asObject(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value) ? value : void 0;
}
function strings(value) {
	return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : void 0;
}
/** Coerce an unknown value into the config shape; unknown keys are ignored. */
function parseConfig(value) {
	const object = asObject(value);
	if (!object) return {};
	const config = {};
	if (object.enabled === "auto" || object.enabled === "on" || object.enabled === "off") config.enabled = object.enabled;
	if (typeof object.r2Path === "string" && object.r2Path.trim() !== "") config.r2Path = object.r2Path.trim();
	for (const key of [
		"timeoutMs",
		"maxOutputBytes",
		"maxOpenSessions"
	]) {
		const num = object[key];
		if (typeof num === "number" && Number.isFinite(num) && num > 0) config[key] = Math.floor(num);
	}
	if (typeof object.autoAnalyze === "boolean") config.autoAnalyze = object.autoAnalyze;
	if (typeof object.allowProjects === "boolean") config.allowProjects = object.allowProjects;
	if (typeof object.allowRemote === "boolean") config.allowRemote = object.allowRemote;
	const sandbox = asObject(object.sandbox);
	if (sandbox) {
		const parsed = {};
		if (sandbox.backend === "auto" || sandbox.backend === "bwrap" || sandbox.backend === "gondolin") parsed.backend = sandbox.backend;
		const denies = strings(sandbox.extraSeatbeltDenies);
		if (denies) parsed.extraSeatbeltDenies = denies;
		config.sandbox = parsed;
	}
	return config;
}
function readConfigFile(path) {
	if (!existsSync(path)) return {};
	try {
		return parseConfig(JSON.parse(readFileSync(path, "utf8")));
	} catch {
		return {};
	}
}
/** Environment overrides on top of the parsed file/env-JSON config. */
function applyEnv(config) {
	const env = process.env;
	const result = { ...config };
	const num = (name) => {
		const raw = env[name];
		if (!raw) return void 0;
		const value = Number(raw);
		return Number.isFinite(value) && value > 0 ? Math.floor(value) : void 0;
	};
	const bool = (name) => env[name] === void 0 ? void 0 : [
		"1",
		"true",
		"yes",
		"on"
	].includes(env[name].toLowerCase());
	const r2Path = env.PI_R2_PATH;
	if (r2Path && r2Path.trim() !== "") result.r2Path = r2Path.trim();
	const timeoutMs = num("PI_R2_TIMEOUT_MS");
	if (timeoutMs !== void 0) result.timeoutMs = timeoutMs;
	const maxOutputBytes = num("PI_R2_MAX_OUTPUT_BYTES");
	if (maxOutputBytes !== void 0) result.maxOutputBytes = maxOutputBytes;
	const autoAnalyze = bool("PI_R2_AUTO_ANALYZE");
	if (autoAnalyze !== void 0) result.autoAnalyze = autoAnalyze;
	const allowProjects = bool("PI_R2_ALLOW_PROJECTS");
	if (allowProjects !== void 0) result.allowProjects = allowProjects;
	const allowRemote = bool("PI_R2_ALLOW_REMOTE");
	if (allowRemote !== void 0) result.allowRemote = allowRemote;
	const backend = env.PI_R2_SANDBOX_BACKEND;
	if (backend === "auto" || backend === "bwrap" || backend === "gondolin") result.sandbox = {
		...DEFAULT_CONFIG.sandbox,
		...result.sandbox,
		backend
	};
	return result;
}
function mergeConfig(base, next) {
	return {
		...base,
		...next,
		sandbox: {
			...DEFAULT_CONFIG.sandbox,
			...base.sandbox,
			...next.sandbox
		}
	};
}
/**
* Layered load: global file → project file (callers only pass it for trusted
* projects) → PI_R2_CONFIG JSON → scalar PI_R2_* env vars.
*/
function loadRadare2Config(projectDir) {
	const global = readConfigFile(join(homedir(), ".pi", "agent", "radare2.json"));
	const project = projectDir ? readConfigFile(join(projectDir, ".pi", "radare2.json")) : {};
	const envJson = (() => {
		const raw = process.env.PI_R2_CONFIG;
		if (!raw) return {};
		try {
			return parseConfig(JSON.parse(raw));
		} catch {
			return {};
		}
	})();
	return {
		...DEFAULT_CONFIG,
		...mergeConfig(mergeConfig(global, project), applyEnv(envJson))
	};
}
/**
* Locate the r2 binary. An absolute `r2Path` is used as-is; otherwise each
* PATH directory is probed. Returns undefined when not found.
*/
function findR2Binary(r2Path, platform = process.platform) {
	if (r2Path.includes("/")) return existsSync(r2Path) ? r2Path : void 0;
	const pathDirs = (process.env.PATH ?? "").split(":").filter(Boolean);
	if (platform === "darwin") {
		for (const extra of ["/opt/homebrew/bin", "/usr/local/bin"]) if (!pathDirs.includes(extra)) pathDirs.push(extra);
	}
	for (const dir of pathDirs) {
		const candidate = join(dir, r2Path);
		if (existsSync(candidate)) return candidate;
	}
	return r2Path;
}
// extensions/radare2/src/r2client.ts
/**
* Minimal r2pipe session (verified against radare2 6.2.0 on macOS arm64).
*
* Wire protocol, as observed on this host:
* - Spawn `r2 -q0 -N -e scr.color=0 -e scr.prompt=0 -e bin.relocs.apply=true
*   <file>`; feed commands as newline-terminated lines on stdin.
* - Each command's reply is terminated by `\n\x00` (empty replies are a bare
*   `\x00`); r2 may prepend up to three stray NUL bytes to its first output
*   and re-emit `\x1b[?1000;1002;1006;1015l` mode escapes — strip NULs and
*   ANSI escapes defensively.
* - `aaj`/`aaaj` hang in some builds: never send them; run analysis as plain
*   `aa`/`aaa`/`aaaa` commands.
* - `-n` (do not load bin info) makes `iij` return empty — do not use it.
* - `WARN:`/`INFO:` progress lines go to stderr, never interleaved into stdout.
*
* The session does NOT spawn r2 itself: the sandbox layer decides how the
* process is launched (sandbox-exec / bwrap / Gondolin execGuest) and hands
* the already-spawned process to `attachProcess`. This makes it impossible to
* accidentally run an unsandboxed r2.
*/
/** ANSI escape + control junk stripped from replies. */
const ESCAPE_RE = /\x1b\[[?0-9;]*[a-zA-Z]|\x1b\][^\x07]*\x07/g;
function cleanReply(raw) {
	return raw.replace(ESCAPE_RE, "").replaceAll("\0", "").replace(/^\r?\n/, "").replace(/\r?\n$/, "");
}
/** Build the argv the sandbox layer should launch (wrapped as it sees fit). */
function r2Argv(location, evals = []) {
	return [
		"-q0",
		"-N",
		"-e",
		"scr.color=0",
		"-e",
		"scr.prompt=0",
		"-e",
		"bin.relocs.apply=true",
		...evals.flatMap((item) => ["-e", item]),
		location
	];
}
var R2Session = class {
	options;
	process;
	exited = false;
	/** Serializes command/response round trips on the single stdin pipe. */
	queue = Promise.resolve();
	stderrTail = "";
	/** r2 emits one bare NUL at startup, before the first command's reply. */
	startupNulSeen = false;
	/** Reply sink for the currently in-flight command (single reader design). */
	pending;
	constructor(options) {
		this.options = options;
	}
	/** Hand over a process the sandbox already spawned. */
	attachProcess(process) {
		if (this.process) throw new Error("R2Session already has an attached process");
		this.process = process;
		if (process.stderr) (async () => {
			try {
				for await (const chunk of process.stderr) this.stderrTail = (this.stderrTail + chunk.toString("utf8")).slice(-2e3);
			} catch {}
		})();
		if (process.stdout) (async () => {
			try {
				for await (const chunk of process.stdout) this.pending?.onData(chunk);
			} catch {}
		})();
		process.onExit(() => {
			this.exited = true;
		});
		this.options.signal?.addEventListener("abort", () => void this.kill(), { once: true });
	}
	/**
	* Prove the protocol loop is alive before registering the session.
	* Uses a \0-terminated JSON command — bare help commands (`?`) do not
	* emit a reply terminator and the startup banner NUL would otherwise
	* resolve the round trip immediately.
	*/
	async handshake() {
		await this.cmd("iVj");
	}
	get alive() {
		return !this.exited && this.process !== void 0;
	}
	get stderrText() {
		return this.stderrTail;
	}
	/** Send one command and resolve its cleaned reply. */
	async cmd(command) {
		if (/[\r\n]/.test(command)) throw new Error("r2 command must not contain newlines");
		if (!this.alive) throw new Error(this.describeExit("r2 session is not running"));
		const run = this.queue.then(() => this.execOnce(command), () => this.execOnce(command));
		this.queue = run.catch(() => {});
		return run;
	}
	/**
	* One serialized command/response round trip.
	*
	* A single persistent reader loop (started in `attachProcess`) owns the
	* stdout stream and feeds `onStdoutData`; this method only registers the
	* currently-pending reply sink, so no per-command stream listeners build
	* up across the session's lifetime.
	*/
	execOnce(command) {
		const proc = this.process;
		if (!proc || this.exited) return Promise.reject(new Error(this.describeExit("r2 session is not running")));
		const { timeoutMs, signal } = this.options;
		return new Promise((resolve, reject) => {
			let buffer = "";
			let settled = false;
			const onAbort = () => {
				finish(/* @__PURE__ */ new Error("r2 command aborted"));
			};
			const timer = setTimeout(() => {
				finish(/* @__PURE__ */ new Error(`r2 command timed out after ${timeoutMs}ms: ${command}`));
			}, timeoutMs);
			const unsubscribeExit = proc.onExit(() => {
				if (!settled) finish(new Error(this.describeExit(`r2 exited while running: ${command}`)));
			});
			const cleanup = () => {
				clearTimeout(timer);
				signal?.removeEventListener("abort", onAbort);
				unsubscribeExit();
				this.pending = void 0;
			};
			const finish = (error) => {
				if (settled) return;
				settled = true;
				cleanup();
				this.kill();
				reject(error);
			};
			const onData = (chunk) => {
				buffer += chunk.toString("utf8");
				if (!this.startupNulSeen && buffer === "\0") {
					this.startupNulSeen = true;
					buffer = "";
					return;
				}
				const terminator = buffer.lastIndexOf("\0");
				if (terminator === -1) return;
				settled = true;
				clearTimeout(timer);
				signal?.removeEventListener("abort", onAbort);
				unsubscribeExit();
				this.pending = void 0;
				resolve(cleanReply(buffer.slice(0, terminator + 1)));
			};
			this.pending = { onData };
			signal?.addEventListener("abort", onAbort, { once: true });
			proc.stdin.write(`${command}\n`);
		});
	}
	/** Send a JSON-producing command and parse the reply. */
	async cmdj(command) {
		const trimmed = (await this.cmd(`${command}j`)).trim();
		if (trimmed === "" || trimmed === "[]") return [];
		try {
			return JSON.parse(trimmed);
		} catch {
			throw new Error(`r2 returned invalid JSON for ${command}j: ${trimmed.slice(0, 200)}`);
		}
	}
	/** Quit r2 (force, no session save) and wait for exit. */
	async quit() {
		const proc = this.process;
		if (!proc || this.exited) return;
		await new Promise((resolve) => {
			const done = () => resolve();
			proc.onExit(done);
			try {
				proc.stdin.write("q!\n");
			} catch {}
			setTimeout(() => {
				try {
					proc.kill();
				} catch {}
				resolve();
			}, 1e3);
		});
		this.exited = true;
	}
	async kill() {
		const proc = this.process;
		if (!proc || this.exited) return;
		this.exited = true;
		try {
			proc.kill();
		} catch {}
	}
	describeExit(prefix) {
		const stderr = this.stderrTail.trim();
		return stderr ? `${prefix}\nr2 stderr: ${stderr.slice(-500)}` : prefix;
	}
};
// extensions/radare2/src/sessions.ts
var SessionRegistry = class {
	counter = 0;
	sessions = /* @__PURE__ */ new Map();
	/** Injected open implementation: sandbox.spawn → process attach → handshake. */
	openImpl = async () => {
		throw new Error("openImpl not configured");
	};
	get size() {
		return this.sessions.size;
	}
	list() {
		return [...this.sessions.values()].map(({ handle, location, sandbox }) => ({
			handle,
			location,
			sandbox
		}));
	}
	get(handle) {
		return this.sessions.get(handle);
	}
	/**
	* Open a location (the injected openImpl resolves the sandbox plan, spawns
	* r2, and proves the protocol loop alive) and register the session.
	* Throws (fail closed) when the sandbox or r2 fails.
	*/
	async open(options, maxOpenSessions) {
		if (this.sessions.size >= maxOpenSessions) throw new Error(`Too many open r2 sessions (max ${maxOpenSessions}). Close one with r2_close first.`);
		const opened = await this.openImpl(options);
		const handle = `r2-${++this.counter}`;
		const record = {
			handle,
			location: options.location,
			sandbox: opened.sandboxName,
			session: opened.session
		};
		this.sessions.set(handle, record);
		return record;
	}
	async close(handle) {
		const record = this.sessions.get(handle);
		if (!record) return false;
		this.sessions.delete(handle);
		await record.session.quit();
		return true;
	}
	async closeAll() {
		const records = [...this.sessions.values()];
		this.sessions.clear();
		await Promise.all(records.map((record) => record.session.quit().catch(() => {})));
	}
};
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
/** Returns true if this value is bigint */
function IsBigInt(value) {
	return IsEqual(typeof value, "bigint");
}
/** Returns true if this value is a boolean */
function IsBoolean(value) {
	return IsEqual(typeof value, "boolean");
}
/** Returns true if this value is null */
function IsNull(value) {
	return IsEqual(value, null);
}
/** Returns true if this value is number */
function IsNumber(value) {
	return Number.isFinite(value);
}
/** Returns true if this value is an object */
function IsObject(value) {
	return IsEqual(typeof value, "object") && !IsNull(value);
}
/** Returns true if this value is string */
function IsString(value) {
	return IsEqual(typeof value, "string");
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
// node_modules/typebox/build/type/types/boolean.mjs
/** Creates a Boolean type. */
function Boolean$1(options) {
	return Create({ "~kind": "Boolean" }, { type: "boolean" }, options);
}
// node_modules/typebox/build/type/types/integer.mjs
const IntegerPattern = "-?(?:0|[1-9][0-9]*)";
// node_modules/typebox/build/type/types/literal.mjs
var InvalidLiteralValue = class extends Error {
	constructor(value) {
		super(`Invalid Literal value`);
		Object.defineProperty(this, "cause", {
			value: { value },
			writable: false,
			configurable: false,
			enumerable: false
		});
	}
};
function LiteralTypeName(value) {
	return IsBigInt(value) ? "bigint" : IsBoolean(value) ? "boolean" : IsNumber(value) ? "number" : IsString(value) ? "string" : (() => {
		throw new InvalidLiteralValue(value);
	})();
}
/** Creates a Literal type. */
function Literal(value, options) {
	return Create({ "~kind": "Literal" }, {
		type: LiteralTypeName(value),
		const: value
	}, options);
}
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
// node_modules/typebox/build/type/types/union.mjs
/** Creates a Union type. */
function Union(anyOf, options = {}) {
	return Create({ "~kind": "Union" }, { anyOf }, options);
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
// extensions/radare2/src/policy.ts
/**
* Output policy for the radare2 extension.
*
* Per the resolved design, commands are NOT restricted at the policy layer:
* the OS sandbox (Seatbelt/bwrap/Gondolin) is the enforcement mechanism.
* This module only provides defense-in-depth *tagging* (write ops are marked
* in tool details for transcripts/auditing) and output truncation.
*/
/** r2 write-command families (first token, before any `*`/`+` modifiers). */
const WRITE_PREFIXES = ["w"];
/** Tokenize an r2 command the way r2 does: up to the first space or `@`. */
function r2CommandToken(command) {
	const stripped = command.trim().replace(/^[-+]/, "");
	const match = /^(?:[!#$%&'.0-9:<>?@a-z|~]|\*)+/i.exec(stripped);
	return match ? match[0].toLowerCase() : stripped.toLowerCase();
}
/** Heuristic write-op detection for `details.writeOp` tagging. */
function isWriteCommand(command) {
	return command.split(";").map((part) => part.trim()).filter(Boolean).some((segment) => {
		const token = r2CommandToken(segment);
		if (token === "") return false;
		if (WRITE_PREFIXES.some((prefix) => token.startsWith(prefix))) return true;
		return false;
	});
}
/** Head+tail truncation with an explicit marker. */
function truncateOutput(text, maxBytes) {
	const bytes = Buffer.byteLength(text, "utf8");
	if (bytes <= maxBytes) return {
		text,
		truncated: false
	};
	const half = Math.floor(maxBytes / 2);
	let head = text.slice(0, half);
	let tail = text.slice(-half);
	while (Buffer.byteLength(head, "utf8") > half) head = head.slice(0, -256);
	while (Buffer.byteLength(tail, "utf8") > half) tail = tail.slice(256);
	return {
		text: `${head}\n\n[... output truncated (${bytes} bytes total, showing first/last ~${half} bytes) ...]\n\n${tail}`,
		truncated: true
	};
}
// extensions/radare2/src/tools.ts
/**
* r2_* tool definitions for the radare2 extension.
*
* Curated tools are conveniences over r2 commands; `r2_cmd` is the raw
* escape hatch — per the resolved design any r2 command is allowed (`w`,
* `!`, remote, …) because confinement happens in the OS sandbox, not here.
*/
const HANDLE_PARAM = String$1({ description: "Session handle returned by r2_open (e.g. r2-1)." });
function requireSession(deps, handle) {
	const record = deps.registry.get(handle);
	if (!record) throw new Error(`Unknown r2 session handle: ${handle}. Call r2_open first.`);
	return record;
}
async function runCommand(deps, handle, command, json) {
	const record = requireSession(deps, handle);
	const full = json ? `${command}j` : command;
	const { text, truncated } = truncateOutput(await record.session.cmd(full), deps.config.maxOutputBytes);
	return {
		text: text || "(empty output)",
		writeOp: isWriteCommand(command),
		truncated
	};
}
const OpenSchema = _Object_({
	path: String$1({ description: "Binary file path to open, or a rap://tcp:// URI when allowRemote is enabled." }),
	analyze: Optional(Boolean$1({ description: "Run `aaa` analysis after opening (default: config autoAnalyze, currently true)." })),
	project: Optional(String$1({ description: "Save an r2 project (.r2) with this name after opening." }))
});
const AnalyzeSchema = _Object_({
	handle: HANDLE_PARAM,
	level: Union([
		Literal("aa"),
		Literal("aaa"),
		Literal("aaaa")
	], { description: "Analysis level (aa = symbols/entry, aaa = standard, aaaa = experimental)." })
});
const FunctionsSchema = _Object_({
	handle: HANDLE_PARAM,
	filter: Optional(String$1({ description: "Substring filter on function names." })),
	limit: Optional(Number$1({ description: "Max functions to return (default 200)." }))
});
const DisassembleSchema = _Object_({
	handle: HANDLE_PARAM,
	target: String$1({ description: "Function name (e.g. main, sym._add) or address (e.g. 0x100003f50)." }),
	json: Optional(Boolean$1({ description: "Return JSON disassembly (pdj) instead of text (pdf)." })),
	length: Optional(Number$1({ description: "Instruction count when the target is an address." }))
});
const StringsSchema = _Object_({
	handle: HANDLE_PARAM,
	minLength: Optional(Number$1({ description: "Minimum string length (default 4)." })),
	limit: Optional(Number$1({ description: "Max strings to return (default 300)." })),
	wholeBin: Optional(Boolean$1({ description: "Scan the whole binary (izz) instead of only data sections (iz)." }))
});
const XrefsSchema = _Object_({
	handle: HANDLE_PARAM,
	target: String$1({ description: "Function name or address to get xrefs for." }),
	direction: Union([Literal("to"), Literal("from")], { description: "to = callers (axt), from = callees (axf)." })
});
const CmdSchema = _Object_({
	handle: HANDLE_PARAM,
	command: String$1({ description: "Any r2 command, e.g. `afl`, `iS`, `pdc @ main`, `wtf`, `axt @ sym._add`. `!` shell escapes run inside the sandbox (writes confined to workspace/tmp)." }),
	json: Optional(Boolean$1({ description: "Append `j` to the command and return parsed JSON." }))
});
const CloseSchema = _Object_({ handle: HANDLE_PARAM });
const SUMMARY_LIMIT = 200;
function summaryLine(label, count, sample) {
	return `${label}: ${count}${sample.length > 0 ? ` (e.g. ${sample.slice(0, 3).join(", ")})` : ""}`;
}
function registerR2Tools(pi, deps) {
	const config = () => deps.config;
	const registry = () => deps.registry;
	pi.registerTool({
		name: "r2_open",
		label: "r2: Open Binary",
		description: "Open a binary (ELF/Mach-O/PE) in a sandboxed radare2 session. Runs auto-analysis (`aaa`) by default and returns a session handle plus file info and function summary. Subsequent r2_* tools take the handle.",
		parameters: OpenSchema,
		async execute(_toolCallId, params, signal) {
			if (!config().allowRemote && /^[a-z]+:\/\//i.test(params.path) && !/^(file|rap|tcp):\/\//i.test(params.path)) throw new Error(`Unsupported location scheme: ${params.path}`);
			if (!config().allowRemote && /^(rap|tcp):\/\//i.test(params.path)) throw new Error("Remote locations are disabled (allowRemote=false in radare2.json).");
			const project = params.project;
			if (project && !config().allowProjects) throw new Error("r2 projects are disabled (allowProjects=false in radare2.json).");
			if (project && /[\r\n;`]/.test(project)) throw new Error("project name must not contain ; \n or backticks");
			const analyze = params.analyze ?? config().autoAnalyze;
			const result = await deps.openLocation(params.path, signal, analyze);
			let extra = "";
			if (project) {
				await registry().get(result.handle)?.session.cmd(`Ps ${project}`);
				extra = `\nproject saved: ${project}`;
			}
			return {
				content: [{
					type: "text",
					text: `${result.info}${extra}\n\nUse this handle in r2_* tools: ${result.handle} (sandbox: ${result.sandbox})`
				}],
				details: {
					handle: result.handle,
					sandbox: result.sandbox
				}
			};
		}
	});
	pi.registerTool({
		name: "r2_analyze",
		label: "r2: Analyze",
		description: "Run r2 analysis at the requested level on an open session and return a function-count summary.",
		parameters: AnalyzeSchema,
		async execute(_toolCallId, params, signal) {
			requireSession(deps, params.handle);
			const record = registry().get(params.handle);
			await record.session.cmd(params.level);
			const functions = await record.session.cmdj("afl").catch(() => []);
			return {
				content: [{
					type: "text",
					text: summaryLine(`functions after ${params.level}`, functions.length, functions.map((f) => f.name))
				}],
				details: { count: functions.length }
			};
		}
	});
	pi.registerTool({
		name: "r2_functions",
		label: "r2: List Functions",
		description: "List analyzed functions (aflj) with an optional name filter.",
		parameters: FunctionsSchema,
		async execute(_toolCallId, params, signal) {
			const all = await requireSession(deps, params.handle).session.cmdj("afl").catch(() => []);
			const filter = params.filter?.toLowerCase();
			const filtered = filter ? all.filter((f) => String(f.name ?? "").toLowerCase().includes(filter)) : all;
			const limit = params.limit ?? SUMMARY_LIMIT;
			const { text, truncated } = truncateOutput(filtered.slice(0, limit).map((f) => {
				return `${String(f.name ?? "?")} (size ${f.realsz ?? f.size ?? "?"})${f.signature ? `  ${f.signature}` : ""}`;
			}).join("\n"), config().maxOutputBytes);
			return {
				content: [{
					type: "text",
					text: `functions: ${filtered.length}${filtered.length > limit ? ` (showing ${limit})` : ""}\n` + text
				}],
				details: {
					count: filtered.length,
					truncated: truncated || filtered.length > limit
				}
			};
		}
	});
	pi.registerTool({
		name: "r2_disassemble",
		label: "r2: Disassemble",
		description: "Disassemble a function (pdf) or address (pd N @ target).",
		parameters: DisassembleSchema,
		async execute(_toolCallId, params, signal) {
			const target = params.target.replace(/[`\\]/g, "");
			const command = params.length ? `pd ${params.length} @ ${target}` : `pdf @ ${target}`;
			const result = await runCommand(deps, params.handle, command, params.json === true);
			return {
				content: [{
					type: "text",
					text: result.text
				}],
				details: {
					writeOp: result.writeOp,
					truncated: result.truncated
				}
			};
		}
	});
	pi.registerTool({
		name: "r2_strings",
		label: "r2: Strings",
		description: "Extract strings (iz data sections, or izz whole binary) with length/limit filters.",
		parameters: StringsSchema,
		async execute(_toolCallId, params, signal) {
			const record = requireSession(deps, params.handle);
			const cmd = params.wholeBin ? "izz" : "iz";
			const all = await record.session.cmdj(cmd).catch(() => []);
			const minLength = params.minLength ?? 4;
			const limit = params.limit ?? 300;
			const filtered = all.filter((s) => (s.length ?? s.string?.length ?? 0) >= minLength).slice(0, limit).map((s) => `${s.vaddr ?? "?"}  ${s.string ?? ""}`);
			const { text, truncated } = truncateOutput(filtered.join("\n"), config().maxOutputBytes);
			return {
				content: [{
					type: "text",
					text: `strings: ${filtered.length}${all.length !== filtered.length ? ` (of ${all.length})` : ""}\n${text}`
				}],
				details: {
					count: filtered.length,
					truncated
				}
			};
		}
	});
	pi.registerTool({
		name: "r2_xrefs",
		label: "r2: Xrefs",
		description: "List cross-references to (axtj, callers) or from (axfj, callees) a function/address.",
		parameters: XrefsSchema,
		async execute(_toolCallId, params, signal) {
			const target = params.target.replace(/[`\\]/g, "");
			const cmd = params.direction === "to" ? "axt" : "axf";
			const refs = await requireSession(deps, params.handle).session.cmdj(`${cmd} @ ${target}`).catch(() => []);
			const lines = refs.slice(0, SUMMARY_LIMIT).map((r) => `${r.type ?? "?"}  ${r.from ?? "?"} -> ${r.to ?? "?"}`);
			return {
				content: [{
					type: "text",
					text: `xrefs (${params.direction} ${target}): ${refs.length}\n${lines.join("\n") || "(none — run analysis first)"}`
				}],
				details: { count: refs.length }
			};
		}
	});
	pi.registerTool({
		name: "r2_cmd",
		label: "r2: Command",
		description: "Run any raw r2 command in an open session (escape hatch: flags, graphs, decompilers, patching). The process is OS-sandboxed: writes are confined to the workspace/tmp and secret reads are blocked; `!` shell escapes inherit that confinement. Use curated r2_* tools when they fit.",
		parameters: CmdSchema,
		async execute(_toolCallId, params, signal) {
			if (/[\r\n]/.test(params.command)) throw new Error("r2 command must not contain newlines (split into separate r2_cmd calls).");
			const result = await runCommand(deps, params.handle, params.command, params.json === true);
			return {
				content: [{
					type: "text",
					text: result.text
				}],
				details: {
					command: params.command,
					writeOp: result.writeOp,
					truncated: result.truncated
				}
			};
		}
	});
	pi.registerTool({
		name: "r2_close",
		label: "r2: Close Session",
		description: "Close an open radare2 session (quits the sandboxed r2 process without saving).",
		parameters: CloseSchema,
		async execute(_toolCallId, params, signal) {
			const closed = await registry().close(params.handle);
			return {
				content: [{
					type: "text",
					text: closed ? `closed ${params.handle}` : `unknown handle: ${params.handle}`
				}],
				details: { closed }
			};
		}
	});
}
// extensions/radare2/src/sandbox/index.ts
/**
* Sandbox backend for the radare2 extension: mandatory confinement of every
* r2 process (and everything it spawns, including `!` shell children).
*
* Backends:
* - darwin: Seatbelt (`sandbox-exec`) with the bundled radare2.sb profile.
*   The only permitted bare-run fallback is when pi itself is already inside
*   a Seatbelt sandbox (nesting is denied by the kernel); everything else
*   fails closed.
* - linux: bubblewrap user namespaces, no fallback.
* - both: optional Gondolin VM backend (`sandbox.backend: "gondolin"`).
*
* Gondolin integration mirrors the minimal structural handle contract used by
* extensions/file-guard (separately bundled
* extensions stay dependency-free; values are matched at runtime through the
* shared registered symbol).
*/
/** Errno-style failure with an actionable message. */
var SandboxError = class extends Error {
	backend;
	constructor(message, backend) {
		super(message);
		this.backend = backend;
		this.name = "SandboxError";
	}
};
const GONDOLIN_SHARED_KEY = Symbol.for("pi-packages.gondolin.shared");
function getGondolinHandle() {
	const value = globalThis[GONDOLIN_SHARED_KEY];
	if (typeof value !== "object" || value === null) return void 0;
	const handle = value;
	return handle.version === 1 ? handle : void 0;
}
const EXTRA_DENIES_MARKER = ";; EXTRA_DENIES";
/** regex-quote a path for use inside profile (regex ...) filters. */
function regexQuotePath(path) {
	return path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
/**
* Canonicalize a host path for Seatbelt filter matching.
*
* Empirically (macOS 26, radare2 6.2 era), deny filters for paths under the
* user's /var/folders or /tmp containers only match when spelled with the
* /private prefix (the canonical on-disk location), while non-container
* paths (e.g. /Users, /etc) match as given. Emitting the /private spelling
* for those trees makes denies reliable; allows under the same trees keep
* working either way.
*/
function canonicalSandboxPath(path, platform = process.platform) {
	if (platform !== "darwin") return path;
	if (path.startsWith("/private/")) return path;
	if (path === "/var" || path.startsWith("/var/") || path === "/tmp" || path.startsWith("/tmp/")) return `/private${path}`;
	return path;
}
/**
* Render the bundled profile with textual parameter substitution.
*
* `(param ...)` inside require-all/require-not path filters fails on current
* macOS ("invalid data type of path filter; expected pattern, got boolean"),
* so — like the project's other seatbelt wrappers — we substitute the values
* textually. Values are asserted free of profile-significant characters.
*/
function renderSeatbeltProfile(profileText, params) {
	const assertSafe = (label, value) => {
		if (/["\\\n\r]/.test(value)) throw new SandboxError(`${label} contains characters not allowed in the Seatbelt profile: ${value}`, "seatbelt");
		return value;
	};
	const home = assertSafe("home", params.home);
	const projectDir = assertSafe("projectDir", canonicalSandboxPath(params.projectDir));
	const tmpDir = assertSafe("tmpDir", canonicalSandboxPath(params.tmpDir));
	let text = profileText.replaceAll("PARAM_HOME_QUOTED", regexQuotePath(home)).replaceAll("PARAM_HOME", home).replaceAll("PARAM_PROJ", projectDir).replaceAll("PARAM_TMP", tmpDir);
	if (!text.includes(EXTRA_DENIES_MARKER)) text += `\n${EXTRA_DENIES_MARKER}\n`;
	const extra = (params.extraDenies ?? []).join("\n");
	text = text.replace(EXTRA_DENIES_MARKER, extra ? `${extra}\n${EXTRA_DENIES_MARKER}` : EXTRA_DENIES_MARKER);
	if (params.extraDenies?.length) {}
	return text;
}
const SANDBOX_EXEC = "/usr/bin/sandbox-exec";
/** Run a probe command under a minimal profile; resolves to exit code. */
function runProbe(args, timeoutMs = 1e4) {
	return new Promise((resolve) => {
		try {
			const child = spawn(args[0], args.slice(1), { stdio: "ignore" });
			const timer = setTimeout(() => {
				child.kill("SIGKILL");
				resolve({
					code: null,
					error: "probe timed out"
				});
			}, timeoutMs);
			child.on("error", (error) => {
				clearTimeout(timer);
				resolve({
					code: null,
					error: error.message
				});
			});
			child.on("close", (code) => {
				clearTimeout(timer);
				resolve({ code });
			});
		} catch (error) {
			resolve({
				code: null,
				error: error instanceof Error ? error.message : String(error)
			});
		}
	});
}
/**
* Create the macOS Seatbelt backend. Performs the startup probe:
* - sandbox-exec missing → fail closed;
* - probe under the full profile succeeds → wrap spawns;
* - probe fails with "sandbox_apply: Operation not permitted" (exit 71) while
*   a minimal nested probe also fails the same way → we are already inside a
*   Seatbelt sandbox → bare-run fallback (the only permitted one);
* - any other failure → fail closed.
*/
async function createSeatbeltBackend(options, platform = process.platform) {
	if (platform !== "darwin") throw new SandboxError("Seatbelt backend is only available on macOS", "seatbelt");
	const execProbe = await runProbe([SANDBOX_EXEC, "-h"]);
	if (execProbe.error !== void 0 && execProbe.code === null) throw new SandboxError(`sandbox-exec is not available (${execProbe.error}); cannot sandbox radare2. Install Xcode command line tools.`, "seatbelt");
	const applyProbe = await runProbe([
		SANDBOX_EXEC,
		"-f",
		"/dev/stdin",
		"/usr/bin/true"
	]).then(async (result) => {
		const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
		const { tmpdir } = await import("node:os");
		const { join } = await import("node:path");
		const dir = await mkdtemp(join(tmpdir(), "r2-sb-"));
		const profilePath = join(dir, "probe.sb");
		await writeFile(profilePath, renderSeatbeltProfile(options.profileText, {
			home: (await import("node:os")).homedir(),
			projectDir: dir,
			tmpDir: dir
		}));
		try {
			return await runProbe([
				SANDBOX_EXEC,
				"-f",
				profilePath,
				"/usr/bin/true"
			]);
		} finally {
			rm(dir, {
				recursive: true,
				force: true
			}).catch(() => {});
		}
	});
	if (applyProbe.code === 0) return {
		backendName: "seatbelt",
		async spawn(spec) {
			const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
			const { tmpdir, homedir } = await import("node:os");
			const { join } = await import("node:path");
			const dir = await mkdtemp(join(tmpdir(), "r2-sb-"));
			const profilePath = join(dir, "radare2.sb");
			await writeFile(profilePath, renderSeatbeltProfile(options.profileText, {
				home: homedir(),
				projectDir: spec.projectDir,
				tmpDir: spec.tmpDir,
				extraDenies: options.extraDenies
			}));
			const cleanup = () => {
				rm(dir, {
					recursive: true,
					force: true
				}).catch(() => {});
			};
			spec.signal?.addEventListener("abort", cleanup, { once: true });
			return {
				command: SANDBOX_EXEC,
				args: [
					"-f",
					profilePath,
					spec.r2Binary,
					...spec.r2Args
				],
				env: {}
			};
		}
	};
	const nested = applyProbe.code === 71 && /Operation not permitted/i.test(applyProbe.error ?? "operation not permitted");
	if (applyProbe.code === 71 || /Operation not permitted/i.test(applyProbe.error ?? "")) {
		if (nested || applyProbe.code === 71) return {
			backendName: "seatbelt-nested",
			async spawn(spec) {
				return {
					command: spec.r2Binary,
					args: spec.r2Args,
					env: {}
				};
			}
		};
	}
	throw new SandboxError(`Seatbelt probe failed (exit ${applyProbe.code ?? "signal"}, ${applyProbe.error ?? "no error"}); refusing to run radare2 unsandboxed.`, "seatbelt");
}
function buildBwrapArgs(spec) {
	return [
		"--unshare-all",
		"--share-net",
		"--die-with-parent",
		"--new-session",
		"--clean-env",
		"--dev",
		"/dev",
		"--proc",
		"/proc",
		"--tmpfs",
		"/tmp",
		"--ro-bind",
		"/",
		"/",
		"--bind",
		spec.tmpDir,
		spec.tmpDir,
		"--bind",
		spec.projectDir,
		spec.projectDir,
		"--",
		spec.r2Binary,
		...spec.r2Args
	];
}
function createBwrapBackend(platform = process.platform) {
	if (platform !== "linux") throw new SandboxError("bwrap backend is only available on Linux", "bwrap");
	return {
		backendName: "bwrap",
		async spawn(spec) {
			const bwrap = await new Promise((resolve) => {
				const child = spawn("bwrap", ["--version"], { stdio: "ignore" });
				child.on("error", () => resolve(void 0));
				child.on("close", (code) => resolve(code === 0 ? "bwrap" : void 0));
			});
			if (!bwrap) throw new SandboxError("bubblewrap (bwrap) is required to sandbox radare2 on Linux but is not installed or not executable; refusing to run radare2 unsandboxed. Install bwrap and ensure unprivileged user namespaces are enabled.", "bwrap");
			return {
				command: bwrap,
				args: buildBwrapArgs(spec),
				env: {}
			};
		}
	};
}
function createGondolinBackend(handle) {
	const buildPlan = (spec) => {
		const guestBinary = handle.toGuestPath(spec.r2Binary) ?? spec.r2Binary;
		const guestCwd = handle.toGuestPath(spec.projectDir) ?? handle.guestWorkspace;
		const args = [...spec.r2Args];
		const last = args[args.length - 1];
		if (last !== void 0 && !last.includes("://")) {
			const mapped = handle.toGuestPath(last);
			if (mapped) args[args.length - 1] = mapped;
		}
		return {
			kind: "gondolin",
			handle,
			guestBinary,
			args,
			cwd: guestCwd
		};
	};
	return {
		backendName: "gondolin",
		plan: buildPlan,
		async spawn(spec) {
			if (!handle.isEnabled()) throw new SandboxError("sandbox.backend is \"gondolin\" but the Gondolin sandbox extension is not enabled; refusing to run radare2 on the host.", "gondolin");
			await handle.ensureVm();
			const plan = buildPlan(spec);
			return {
				command: plan.guestBinary,
				args: plan.args,
				env: {}
			};
		}
	};
}
// extensions/radare2/index.ts
const PROFILE_RELATIVE = join("src", "sandbox", "radare2.sb");
function loadProfileText() {
	const candidates = [join(fileURLToPath(new URL(`./${PROFILE_RELATIVE}`, import.meta.url))), join(fileURLToPath(new URL("./radare2.sb", import.meta.url)))];
	for (const candidate of candidates) try {
		return readFileSync(candidate, "utf8");
	} catch {
		continue;
	}
	throw new Error("radare2 extension: bundled Seatbelt profile not found (radare2.sb)");
}
function radare2Extension(pi) {
	let state;
	let startupError;
	let projectDir = process.cwd();
	const openLocation = async (location, signal, analyze) => {
		const current = state;
		if (!current) throw new Error("radare2 extension is not active");
		const record = await current.registry.open({
			location,
			projectDir,
			tmpDir: tmpdir(),
			signal
		}, current.config.maxOpenSessions);
		const functions = await record.session.cmdj("afl").catch(() => []);
		let extra = "";
		if (analyze) {
			await record.session.cmd("aaa");
			extra = "\nanalysis: aaa (auto)";
		} else extra = "\nanalysis: skipped";
		const info = `location: ${location}${extra}\n${summary(functions)}`;
		return {
			handle: record.handle,
			sandbox: record.sandbox,
			info
		};
	};
	const summary = (functions) => `functions: ${functions.length}${functions.length > 0 ? ` (e.g. ${functions.slice(0, 3).map((f) => f.name).join(", ")})` : ""}`;
	/** Injected open implementation: sandbox plan → spawn → R2Session handshake. */
	const makeOpenImpl = (current) => {
		return async (options) => {
			const r2Binary = current.config.r2Path.includes("/") ? current.config.r2Path : findR2Binary(current.config.r2Path) ?? current.config.r2Path;
			const spawnResult = await current.backend.spawn({
				r2Binary,
				r2Args: r2Argv(options.location),
				projectDir: options.projectDir,
				tmpDir: options.tmpDir,
				signal: options.signal
			});
			const plan = current.backend.backendName === "gondolin" ? current.backend.plan({
				r2Binary,
				r2Args: r2Argv(options.location),
				projectDir: options.projectDir,
				tmpDir: options.tmpDir,
				signal: options.signal
			}) : spawnResult;
			const session = new R2Session({
				timeoutMs: current.config.timeoutMs,
				signal: options.signal
			});
			if (plan.kind === "gondolin") {
				await plan.handle.ensureVm();
				const guestProc = plan.handle.execGuest({
					command: plan.guestBinary,
					args: plan.args,
					cwd: plan.cwd,
					signal: options.signal
				});
				session.attachProcess({
					stdin: {
						write: (data) => guestProc.write(data),
						end: () => guestProc.end()
					},
					stdout: guestProc.stdout,
					stderr: guestProc.stderr,
					onExit: (handler) => {
						guestProc.result.then(() => handler()).catch(() => handler());
						return () => {};
					},
					kill: () => guestProc.end()
				});
				await session.handshake();
				return {
					session,
					sandboxName: "gondolin"
				};
			}
			const hostPlan = plan;
			const child = spawn(hostPlan.command, hostPlan.args, {
				stdio: [
					"pipe",
					"pipe",
					"pipe"
				],
				env: {
					...process.env,
					...hostPlan.env
				}
			});
			session.attachProcess({
				stdin: {
					write: (data) => child.stdin.write(data),
					end: () => child.stdin.end()
				},
				stdout: child.stdout,
				onExit: (handler) => {
					const wrapped = () => handler();
					child.once("exit", wrapped);
					return () => child.off("exit", wrapped);
				},
				kill: () => child.kill("SIGKILL")
			});
			await session.handshake();
			return {
				session,
				sandboxName: current.backend.backendName
			};
		};
	};
	const activate = async (cwd, trusted) => {
		const config = loadRadare2Config(trusted ? cwd : void 0);
		projectDir = cwd;
		if (config.enabled === "off") return false;
		const r2Binary = findR2Binary(config.r2Path);
		if (!r2Binary) {
			if (config.enabled === "on") startupError = `radare2 binary "${config.r2Path}" not found (set r2Path in radare2.json or PI_R2_PATH).`;
			return false;
		}
		if (config.sandbox.backend === "gondolin") {
			const gondolin = getGondolinHandle();
			if (!gondolin) {
				startupError = "sandbox.backend is \"gondolin\" but the Gondolin sandbox extension is not loaded; radare2 tools are disabled.";
				return false;
			}
			gondolin.refreshTrust(trusted);
		}
		const resolved = {
			...config,
			r2Path: r2Binary
		};
		let backend;
		try {
			if (resolved.sandbox.backend === "gondolin") {
				const handle = getGondolinHandle();
				if (!handle || !handle.isEnabled()) throw new SandboxError("sandbox.backend is \"gondolin\" but the Gondolin sandbox extension is not loaded/enabled; radare2 tools are disabled.", "gondolin");
				backend = createGondolinBackend(handle);
			} else if (process.platform === "darwin") backend = await createSeatbeltBackend({
				profileText: loadProfileText(),
				extraDenies: resolved.sandbox.extraSeatbeltDenies
			}, process.platform);
			else backend = createBwrapBackend(process.platform);
		} catch (error) {
			startupError = error instanceof Error ? error.message : String(error);
			return false;
		}
		const registry = new SessionRegistry();
		const current = {
			config: resolved,
			backend,
			registry
		};
		registry.openImpl = makeOpenImpl(current);
		state = current;
		return true;
	};
	pi.on("session_start", async (_event, ctx) => {
		startupError = void 0;
		await state?.registry.closeAll();
		state = void 0;
		await activate(ctx.cwd, ctx.isProjectTrusted());
	});
	pi.on("session_shutdown", async () => {
		await state?.registry.closeAll();
		state = void 0;
	});
	pi.registerCommand("r2", {
		description: "Show radare2 extension status (backend, sessions, config)",
		handler: async (_args, ctx) => {
			if (!state) {
				ctx.ui.notify(startupError ?? "radare2 tools are not active (binary not found, or enabled=off).", "warning");
				return;
			}
			const sessions = state.registry.list();
			ctx.ui.notify([
				`r2: ${state.config.r2Path}`,
				`sandbox: ${state.backend.backendName}`,
				`backend setting: ${state.config.sandbox.backend}`,
				`autoAnalyze: ${state.config.autoAnalyze}`,
				`allowProjects: ${state.config.allowProjects}`,
				`allowRemote: ${state.config.allowRemote}`,
				`timeoutMs: ${state.config.timeoutMs}`,
				`sessions: ${sessions.length === 0 ? "none" : sessions.map((s) => `${s.handle} (${s.location}, ${s.sandbox})`).join(", ")}`
			].join("\n"), "info");
		}
	});
	registerR2Tools(pi, {
		get config() {
			return state?.config ?? DEFAULT_CONFIG;
		},
		get registry() {
			if (!state) throw new Error(startupError ?? "radare2 extension is not active (no sandbox backend).");
			return state.registry;
		},
		openLocation: async (location, signal, analyze) => {
			if (!state) throw new Error(startupError ?? "radare2 extension is not active.");
			return openLocation(location, signal, analyze);
		}
	});
}
export { radare2Extension as default };
