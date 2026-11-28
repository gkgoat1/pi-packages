import { createRequire as __createRequire } from "node:module";
__createRequire(import.meta.url);
import { spawn } from "node:child_process";
import { appendFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { CONFIG_DIR_NAME } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { Key, matchesKey, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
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
// node_modules/typebox/build/type/types/boolean.mjs
/** Creates a Boolean type. */
function Boolean$1(options) {
	return Create({ "~kind": "Boolean" }, { type: "boolean" }, options);
}
// node_modules/typebox/build/type/types/integer.mjs
const IntegerPattern = "-?(?:0|[1-9][0-9]*)";
/** Creates a Integer type. */
function Integer(options) {
	return Create({ "~kind": "Integer" }, { type: "integer" }, options);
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
// extensions/workers/src/dashboard-model.ts
const MAX_PREVIEW_CHARS = 160;
function preview(text) {
	if (!text) return void 0;
	const single = text.replace(/\s+/g, " ").trim();
	return single.length > MAX_PREVIEW_CHARS ? `${single.slice(0, MAX_PREVIEW_CHARS)}…` : single;
}
function compareCreated(a, b) {
	return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}
function buildDashboardView(input) {
	if (input.records.length === 0) return {
		rows: [],
		selectedIndex: 0,
		totalPendingDialogs: 0,
		emptyText: "No workers in this runtime."
	};
	const childrenByParent = /* @__PURE__ */ new Map();
	for (const record of input.records) {
		const siblings = childrenByParent.get(record.parentId) ?? [];
		siblings.push(record);
		childrenByParent.set(record.parentId, siblings);
	}
	for (const siblings of childrenByParent.values()) siblings.sort(compareCreated);
	const known = new Set(input.records.map((record) => record.id));
	const roots = (childrenByParent.get(null) ?? []).slice();
	for (const [parentId, siblings] of childrenByParent) if (parentId !== null && !known.has(parentId)) roots.push(...siblings);
	roots.sort(compareCreated);
	const rows = [];
	const visit = (record, indent) => {
		rows.push({
			id: record.id,
			parentId: record.parentId,
			indent,
			status: record.status,
			model: record.model,
			tag: record.tag,
			attempts: record.attempts ?? 1,
			pendingDialogs: input.pendingByWorker[record.id]?.length ?? 0,
			errorPreview: preview(record.error),
			outputPreview: preview(record.lastOutput?.slice(-500))
		});
		for (const child of childrenByParent.get(record.id) ?? []) visit(child, indent + 1);
	};
	for (const root of roots) visit(root, 0);
	const totalPendingDialogs = Object.values(input.pendingByWorker).reduce((sum, list) => sum + list.length, 0);
	return {
		rows,
		selectedIndex: Math.min(Math.max(input.previousSelection ?? 0, 0), rows.length - 1),
		totalPendingDialogs
	};
}
// extensions/workers/src/dashboard-component.ts
/**
* The workers dashboard screen: a keyboard-driven Pi TUI component over the
* pure view model. Rendering is width-safe (every line is truncated to the
* supplied width) and theme-neutral so tests can assert on plain text.
*
* Actions route through injected async callbacks (the shared Phase 2/3
* validators); the component only manages browse/input/confirm modes and
* surfaces outcomes on its status line.
*/
const MIN_WIDTH = 20;
const ID_WIDTH = 10;
const STATUS_WIDTH = 9;
function statusBadge(row) {
	return row.pendingDialogs > 0 ? ` ⬤${row.pendingDialogs}` : "";
}
var WorkersDashboardComponent = class {
	deps;
	selection = 0;
	statusLine = "";
	mode = { kind: "browse" };
	inFlight;
	constructor(deps) {
		this.deps = deps;
	}
	view() {
		const view = this.deps.getView();
		this.selection = Math.min(Math.max(this.selection, 0), Math.max(view.rows.length - 1, 0));
		return {
			view,
			rows: view.rows
		};
	}
	line(text, width) {
		return truncateToWidth(text, Math.max(width, MIN_WIDTH), "…", true);
	}
	render(width) {
		const { view, rows } = this.view();
		const lines = [];
		const pending = view.totalPendingDialogs > 0 ? `  ⬤ ${view.totalPendingDialogs} pending dialog${view.totalPendingDialogs === 1 ? "" : "s"}` : "";
		lines.push(this.line(` Workers (${rows.length})${pending}`, width));
		lines.push(this.line("", width));
		if (view.emptyText) lines.push(this.line(` ${view.emptyText}`, width));
		else for (const [index, row] of rows.entries()) {
			const marker = index === this.selection ? "▶" : " ";
			const indent = "  ".repeat(Math.min(row.indent, 8));
			const id = row.id.padEnd(ID_WIDTH).slice(0, ID_WIDTH);
			const status = row.status.padEnd(STATUS_WIDTH).slice(0, STATUS_WIDTH);
			lines.push(this.line(`${marker}${indent}${id}${status}${row.tag} ×${row.attempts}${statusBadge(row)}`, width));
			if (index === this.selection) {
				if (row.errorPreview) lines.push(this.line(`   error: ${row.errorPreview}`, width));
				else if (row.outputPreview) lines.push(this.line(`   out: ${row.outputPreview}`, width));
			}
		}
		lines.push(this.line("", width));
		if (this.mode.kind === "input") lines.push(this.line(` ${this.mode.label}: ${this.mode.buffer}▏`, width));
		else if (this.mode.kind === "confirm") lines.push(this.line(` ${this.mode.label} (y/n)`, width));
		else if (this.statusLine) lines.push(this.line(` ${this.statusLine}`, width));
		lines.push(this.line(" [↑/k ↓/j] move  [r]eply [s]teer [u]resume [a]nswer [x]abort  [q/Esc] close", width));
		return lines;
	}
	/** Stateless rendering from the model each frame; nothing to invalidate. */
	invalidate() {}
	handleInput(data) {
		if (this.mode.kind === "input") return this.handleInputMode(data);
		if (this.mode.kind === "confirm") return this.handleConfirmMode(data);
		return this.handleBrowseMode(data);
	}
	handleBrowseMode(data) {
		if (matchesKey(data, Key.escape) || matchesKey(data, "q")) {
			this.deps.onClose();
			return;
		}
		if (matchesKey(data, Key.up) || matchesKey(data, "k")) {
			this.selection = Math.max(this.selection - 1, 0);
			return;
		}
		if (matchesKey(data, Key.down) || matchesKey(data, "j")) {
			this.selection = Math.min(this.selection + 1, Math.max(this.deps.getView().rows.length - 1, 0));
			return;
		}
		if (matchesKey(data, "r")) return this.startInput("reply");
		if (matchesKey(data, "s")) return this.startInput("steer");
		if (matchesKey(data, "a")) return this.startAnswer();
		if (matchesKey(data, "x")) return this.startAbort();
		if (matchesKey(data, "u")) return this.dispatchResume();
	}
	handleInputMode(data) {
		if (this.mode.kind !== "input") return;
		if (matchesKey(data, Key.escape)) {
			this.mode = { kind: "browse" };
			this.statusLine = "Cancelled.";
			return;
		}
		if (matchesKey(data, Key.enter)) {
			const mode = this.mode;
			this.mode = { kind: "browse" };
			this.submitInput(mode);
			return;
		}
		if (matchesKey(data, Key.backspace)) {
			this.mode.buffer = this.mode.buffer.slice(0, -1);
			return;
		}
		if (visibleWidth(data) > 0) this.mode.buffer += data;
	}
	handleConfirmMode(data) {
		if (this.mode.kind !== "confirm") return;
		if (matchesKey(data, "y")) {
			const workerId = this.selectedWorkerId();
			this.mode = { kind: "browse" };
			if (workerId) this.dispatch(`Abort ${workerId}`, () => this.requireAction("abort")(workerId));
			return;
		}
		if (matchesKey(data, "n") || matchesKey(data, Key.escape)) {
			this.mode = { kind: "browse" };
			this.statusLine = "Abort cancelled.";
		}
	}
	requireAction(name) {
		const action = this.deps.actions[name];
		if (!action) throw new Error(`The ${name} action is unavailable here.`);
		return action;
	}
	startInput(action) {
		const workerId = this.selectedWorkerId();
		if (!workerId) {
			this.statusLine = "No workers to act on.";
			return;
		}
		try {
			this.requireAction(action);
		} catch (error) {
			this.statusLine = error instanceof Error ? error.message : String(error);
			return;
		}
		this.mode = {
			kind: "input",
			action,
			buffer: "",
			label: `${action === "reply" ? "Reply to" : "Steer"} ${workerId}`
		};
	}
	startAnswer() {
		const workerId = this.selectedWorkerId();
		if (!workerId) {
			this.statusLine = "No workers to act on.";
			return;
		}
		const pending = this.deps.getPending?.(workerId) ?? [];
		if (pending.length === 0) {
			this.statusLine = `No pending dialog on ${workerId}.`;
			return;
		}
		const first = pending[0];
		this.mode = {
			kind: "input",
			action: "answer",
			buffer: "",
			label: `Answer ${first.method} on ${workerId} (${first.requestId})`,
			requestId: first.requestId
		};
	}
	startAbort() {
		const workerId = this.selectedWorkerId();
		if (!workerId) {
			this.statusLine = "No workers to act on.";
			return;
		}
		this.mode = {
			kind: "confirm",
			action: "abort",
			label: `Abort ${workerId}?`
		};
	}
	dispatchResume() {
		const workerId = this.selectedWorkerId();
		if (!workerId) {
			this.statusLine = "No workers to act on.";
			return;
		}
		this.dispatch(`Resume ${workerId}`, () => this.requireAction("resume")(workerId));
	}
	submitInput(mode) {
		const workerId = this.selectedWorkerId();
		const message = mode.buffer.trim();
		if (!workerId || !message) {
			this.statusLine = message ? "No workers to act on." : "Nothing to send.";
			return;
		}
		if (mode.action === "answer") {
			const requestId = mode.requestId;
			if (!requestId) {
				this.statusLine = "No pending dialog to answer.";
				return;
			}
			this.dispatch(`Answer ${requestId}`, () => this.requireAction("answer")(workerId, requestId, message));
			return;
		}
		const actionName = mode.action;
		this.dispatch(`${actionName} ${workerId}`, () => this.requireAction(actionName)(workerId, message));
	}
	dispatch(label, run) {
		this.statusLine = `${label}…`;
		this.inFlight = (async () => {
			try {
				this.statusLine = await run();
			} catch (error) {
				this.statusLine = error instanceof Error ? error.message : String(error);
			}
		})();
	}
	/** Test hook: wait for the in-flight action to settle. */
	async flush() {
		await this.inFlight;
	}
	/** Surface an action outcome on the dashboard's status line. */
	setStatus(text) {
		this.statusLine = text;
	}
	selectedWorkerId() {
		return this.deps.getView().rows[this.selection]?.id;
	}
};
// extensions/workers/src/dashboard-refresh.ts
function createRefreshDriver(deps) {
	let stopped = false;
	let ticking = false;
	async function tick() {
		if (stopped || ticking) return;
		ticking = true;
		try {
			deps.apply(await deps.derive());
		} catch (error) {
			deps.onError(error instanceof Error ? error : new Error(String(error)));
		} finally {
			ticking = false;
		}
	}
	const timer = setInterval(() => void tick(), deps.intervalMs);
	timer.unref?.();
	return {
		tick,
		stop() {
			if (stopped) return;
			stopped = true;
			clearInterval(timer);
		}
	};
}
// extensions/workers/index.ts
/**
* Pi Workers — persistent, transcript-backed subagents with strict per-model routing.
*
* A routing tag is relative to its caller model: `models[caller].workers[tag]`
* is the only authority that selects a child model. Models and prompts never
* supply a target model as a tool argument.
*/
const CONFIG_FILE = "workers.json";
const WORKER_DIR_PREFIX = "pi-workers-";
const CONTROL_POLL_MS = 250;
const MAX_OUTPUT_CHARS = 12e3;
const MAX_TRANSCRIPT_CHARS = 12e3;
const MAX_EVENT_BYTES = 64e3;
const GUEST_EVENTS_PROPERTY = "PI_WORKERS_EVENTS";
const GUEST_EVENTS_SYMBOL = Symbol.for("pi.workers.events");
const EXTENSION_INSTANCE_SYMBOL = Symbol.for("pi.workers.extension.active");
const eventWriteQueues = /* @__PURE__ */ new Map();
const recordMutationQueues = /* @__PURE__ */ new Map();
const SpawnParams = _Object_({
	tag: String$1({ description: "Routing tag defined under the active caller model in .pi/workers.json. It exclusively selects the worker model." }),
	task: String$1({ description: "Initial task for the worker" }),
	name: Optional(String$1({ description: "Optional human label included in the task" })),
	wait: Optional(Boolean$1({ description: "Wait until the worker becomes idle before returning (default false)" }))
});
const QueryParams = _Object_({
	workerId: String$1({ description: "Worker id returned by workers_spawn, or 'all'" }),
	tail: Optional(Integer({
		minimum: 1,
		maximum: 100,
		description: "Maximum recent transcript entries per worker (default 20)"
	}))
});
const ListenParams = _Object_({
	workerId: String$1({ description: "Worker id whose event stream to read" }),
	since: Optional(Integer({
		minimum: 0,
		description: "Exclusive event cursor returned as nextCursor; omit or use 0 for retained history"
	})),
	limit: Optional(Integer({
		minimum: 1,
		maximum: 100,
		description: "Maximum events to return (default 25)"
	}))
});
const SteerParams = _Object_({
	workerId: String$1({ description: "Worker id returned by workers_spawn" }),
	message: String$1({ description: "Instruction for the live worker" }),
	delivery: Optional(StringEnum(["steer", "followUp"], { default: "steer" }))
});
const ReplyParams = _Object_({
	workerId: String$1({ description: "Worker id returned by workers_spawn, including a finished or errored one" }),
	message: String$1({ description: "Follow-up message for the worker" })
});
function textResult(text, details = {}) {
	return {
		content: [{
			type: "text",
			text
		}],
		details
	};
}
/** Render one page of worker events the way workers_listen and the dashboard consume them. */
function formatWorkerEvents(events, nextCursor) {
	return `${events.length ? events.map((event) => `[${event.seq}] ${event.timestamp} ${event.kind}:${event.type}\n${JSON.stringify(event.data)}`).join("\n\n") : "No events after that cursor."}\n\nnextCursor: ${nextCursor}`;
}
function isObject(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function modelKey(model) {
	if (!isObject(model) || typeof model.provider !== "string" || typeof model.id !== "string") return void 0;
	return `${model.provider}/${model.id}`;
}
function validateModelKey(value, label) {
	if (typeof value !== "string" || !/^[^/\s]+\/[^/\s]+$/.test(value)) throw new Error(`${label} must be an exact provider/model string.`);
	return value;
}
function validateTag(tag, label) {
	if (!/^[a-z][a-z0-9_-]{0,63}$/i.test(tag)) throw new Error(`${label} is not a valid tag.`);
}
function parseConfig(value) {
	if (!isObject(value)) throw new Error("workers.json must be a JSON object.");
	const { maxDepth, maxWorkers } = value;
	if (!Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 32) throw new Error("maxDepth must be an integer from 1 to 32.");
	if (!Number.isInteger(maxWorkers) || maxWorkers < 1 || maxWorkers > 256) throw new Error("maxWorkers must be an integer from 1 to 256.");
	if (!isObject(value.models) || Object.keys(value.models).length === 0) throw new Error("models must be a non-empty object keyed by exact provider/model strings.");
	const models = {};
	for (const [caller, callerPolicy] of Object.entries(value.models)) {
		validateModelKey(caller, `models.${caller}`);
		if (!isObject(callerPolicy) || !isObject(callerPolicy.workers) || Object.keys(callerPolicy.workers).length === 0) throw new Error(`models.${caller}.workers must be a non-empty object.`);
		const workers = {};
		for (const [tag, route] of Object.entries(callerPolicy.workers)) {
			validateTag(tag, `models.${caller}.workers.${tag}`);
			if (!isObject(route)) throw new Error(`models.${caller}.workers.${tag} must be an object.`);
			const maxPerLineage = route.maxPerLineage ?? 1;
			if (!Number.isInteger(maxPerLineage) || maxPerLineage < 1 || maxPerLineage > 32) throw new Error(`models.${caller}.workers.${tag}.maxPerLineage must be an integer from 1 to 32.`);
			workers[tag] = {
				model: validateModelKey(route.model, `models.${caller}.workers.${tag}.model`),
				maxPerLineage
			};
		}
		models[caller] = { workers };
	}
	return {
		maxDepth,
		maxWorkers,
		models
	};
}
async function loadRootConfig(cwd) {
	const file = join(cwd, CONFIG_DIR_NAME, CONFIG_FILE);
	let raw;
	try {
		raw = await readFile(file, "utf8");
	} catch {
		throw new Error(`Workers needs ${file}. See the installed Workers README.`);
	}
	try {
		return parseConfig(JSON.parse(raw));
	} catch (error) {
		throw new Error(`Invalid ${file}: ${error instanceof Error ? error.message : String(error)}`);
	}
}
function configFromEnvironment() {
	const encoded = process.env.PI_WORKERS_CONFIG;
	if (!encoded) return void 0;
	try {
		return parseConfig(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")));
	} catch (error) {
		throw new Error(`Worker received an invalid locked configuration: ${error instanceof Error ? error.message : String(error)}`);
	}
}
function runtimeDirForRoot() {
	return join(tmpdir(), `${WORKER_DIR_PREFIX}${randomUUID()}`);
}
function workerFile(runtimeDir, workerId) {
	return join(runtimeDir, "workers", `${workerId}.json`);
}
function controlFile(runtimeDir, workerId) {
	return join(runtimeDir, "controls", `${workerId}.jsonl`);
}
function controlFileFor(runtimeDir, workerId) {
	return controlFile(runtimeDir, workerId);
}
function offsetFileFor(runtimeDir, workerId) {
	return join(runtimeDir, "controls", `${workerId}.offset`);
}
function eventFile(runtimeDir, workerId) {
	return join(runtimeDir, "events", `${workerId}.jsonl`);
}
function sessionFileFor(runtimeDir, workerId) {
	return join(runtimeDir, "sessions", `${workerId}.jsonl`);
}
async function writeRecord(runtimeDir, record) {
	await mkdir(join(runtimeDir, "workers"), {
		recursive: true,
		mode: 448
	});
	record.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
	await writeFile(workerFile(runtimeDir, record.id), `${JSON.stringify(record, null, 2)}\n`, { mode: 384 });
}
async function readRecord(runtimeDir, workerId) {
	try {
		const record = JSON.parse(await readFile(workerFile(runtimeDir, workerId), "utf8"));
		return record && typeof record.id === "string" ? record : void 0;
	} catch {
		return;
	}
}
/**
* Serialize read-modify-write cycles per worker. Concurrent stdout handlers
* (prompt response, message end, settle, exit) otherwise clobber each other's
* fields by writing back stale snapshots.
*/
async function mutateRecord(runtimeDir, workerId, mutate) {
	const key = `${runtimeDir}\u0000${workerId}`;
	const previous = recordMutationQueues.get(key) ?? Promise.resolve();
	let result;
	const operation = previous.catch(() => void 0).then(async () => {
		const record = await readRecord(runtimeDir, workerId);
		if (!record) return;
		mutate(record);
		await writeRecord(runtimeDir, record);
		result = record;
	});
	recordMutationQueues.set(key, operation);
	try {
		await operation;
	} finally {
		if (recordMutationQueues.get(key) === operation) recordMutationQueues.delete(key);
	}
	return result;
}
async function listRecords(runtimeDir) {
	try {
		const names = await readdir(join(runtimeDir, "workers"));
		return (await Promise.all(names.filter((name) => name.endsWith(".json")).map((name) => readRecord(runtimeDir, name.slice(0, -5))))).filter((record) => Boolean(record)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
	} catch {
		return [];
	}
}
function summarize(record) {
	const session = record.sessionFile ? `\nsession: ${record.sessionFile}` : "\nsession: pending";
	const output = record.lastOutput ? `\nlast assistant text:\n${record.lastOutput.slice(-2e3)}` : "";
	const error = record.error ? `\nerror: ${record.error}` : "";
	return `${record.id}  ${record.status}  depth=${record.depth}  ${record.model}  tag=${record.tag}  caller=${record.callerModel}${session}${output}${error}`;
}
function finalText(message) {
	if (!isObject(message) || message.role !== "assistant" || !Array.isArray(message.content)) return void 0;
	const texts = message.content.filter((part) => isObject(part) && part.type === "text" && typeof part.text === "string").map((part) => part.text);
	return texts.length > 0 ? texts.join("\n") : void 0;
}
function piInvocation(args) {
	const fixture = process.env.PI_WORKERS_PI_SCRIPT;
	if (fixture) return {
		command: process.execPath,
		args: [fixture, ...args]
	};
	const script = process.argv[1];
	if (script && existsSync(script) && !script.startsWith("/$bunfs/root/")) return {
		command: process.execPath,
		args: [script, ...args]
	};
	const executable = process.execPath.split(/[\\/]/).pop()?.toLowerCase() ?? "";
	return /^(node|bun)(\.exe)?$/.test(executable) ? {
		command: "pi",
		args
	} : {
		command: process.execPath,
		args
	};
}
/**
* CLI arguments for one worker attempt. `--session` pins the append-only Pi
* transcript to a path derived from the worker id, so a restarted attempt
* reopens the same conversation instead of starting a new one.
*/
function workerInvocationArgs(record, extensionPath) {
	if (!record.sessionFile) throw new Error(`Worker ${record.id} has no session file; records must carry a stable session path before launch.`);
	return [
		"--mode",
		"rpc",
		"--approve",
		"--model",
		record.model,
		"--name",
		`worker-${record.id}`,
		"--session",
		record.sessionFile,
		"--extension",
		extensionPath
	];
}
const UI_DIALOG_METHODS = /* @__PURE__ */ new Set([
	"select",
	"confirm",
	"input",
	"editor"
]);
const UI_NOTIFY_METHODS = /* @__PURE__ */ new Set([
	"notify",
	"setStatus",
	"setWidget",
	"setTitle",
	"set_editor_text"
]);
const MAX_PENDING_DIALOGS = 64;
/** Per-worker pending dialogs, owned by the process reading that worker's stdout. */
const pendingDialogs = /* @__PURE__ */ new Map();
function pendingKey(runtimeDir, workerId) {
	return `${runtimeDir}\u0000${workerId}`;
}
async function pendingDialogsFor(runtimeDir, workerId) {
	const store = pendingDialogs.get(pendingKey(runtimeDir, workerId));
	return store ? [...store.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : [];
}
/** Derive pending dialogs for every worker from the shared event streams (nested included). */
async function pendingDialogsFromEvents(runtimeDir) {
	const records = await listRecords(runtimeDir);
	const pending = [];
	for (const record of records) {
		const { events } = await readWorkerEvents(runtimeDir, record.id, 0, 1e4);
		const open = /* @__PURE__ */ new Map();
		for (const event of events) {
			if (event.kind !== "ui" || !isObject(event.data)) continue;
			if (event.type === "ui_request" && event.data.category === "dialog" && typeof event.data.id === "string" && typeof event.data.method === "string") open.set(event.data.id, {
				workerId: record.id,
				requestId: event.data.id,
				method: event.data.method,
				...typeof event.data.title === "string" ? { title: event.data.title } : {}
			});
			if (event.type === "ui_answered" && typeof event.data.id === "string") open.delete(event.data.id);
		}
		pending.push(...open.values());
	}
	return pending;
}
function groupPending(pending) {
	const grouped = {};
	for (const entry of pending) (grouped[entry.workerId] ??= []).push(entry);
	return grouped;
}
/** `/workers dashboard`: TUI opens the screen; other modes get a text listing. */
async function runDashboardAction(deps, ctx) {
	if (ctx.mode !== "tui") {
		const records = await listRecords(deps.runtimeDir);
		ctx.ui.notify(records.length ? records.map(summarize).join("\n\n") : "No workers in this runtime.", "info");
		return;
	}
	await deps.openDashboard(ctx);
}
/**
* Register a dialog request as pending. Overflows auto-cancel back to the
* child immediately so it never hangs on a dialog nobody can answer, and a
* duplicate id replaces the older entry with a note.
*/
async function registerPendingDialog(runtimeDir, workerId, payload, proc) {
	const requestId = typeof payload.id === "string" ? payload.id : void 0;
	const method = typeof payload.method === "string" ? payload.method : "unknown";
	if (!requestId) {
		await appendWorkerEvent(runtimeDir, workerId, "ui", "ui_rejected", {
			method,
			reason: "dialog request is missing an id"
		});
		return;
	}
	const key = pendingKey(runtimeDir, workerId);
	let store = pendingDialogs.get(key);
	if (!store) {
		store = /* @__PURE__ */ new Map();
		pendingDialogs.set(key, store);
	}
	if (store.has(requestId)) {
		store.delete(requestId);
		await appendWorkerEvent(runtimeDir, workerId, "ui", "ui_answered", {
			id: requestId,
			method,
			outcome: "replaced",
			reason: "duplicate request id"
		});
	}
	if (store.size >= MAX_PENDING_DIALOGS) {
		if (proc && processIsLive(proc)) try {
			proc.stdin.write(`${JSON.stringify({
				type: "extension_ui_response",
				id: requestId,
				cancelled: true
			})}\n`);
		} catch {}
		await appendWorkerEvent(runtimeDir, workerId, "ui", "ui_answered", {
			id: requestId,
			method,
			outcome: "cancelled",
			reason: `pending dialog cap (${MAX_PENDING_DIALOGS})`
		});
		return;
	}
	store.set(requestId, {
		workerId,
		requestId,
		method,
		createdAt: (/* @__PURE__ */ new Date()).toISOString(),
		...typeof payload.title === "string" ? { title: payload.title } : {}
	});
}
/** Remove a pending dialog and record the outcome on the worker's event stream. */
async function resolvePendingDialog(runtimeDir, workerId, requestId, outcome, detail) {
	const store = pendingDialogs.get(pendingKey(runtimeDir, workerId));
	const entry = store?.get(requestId);
	if (!entry) return false;
	store.delete(requestId);
	await appendWorkerEvent(runtimeDir, workerId, "ui", "ui_answered", {
		id: requestId,
		method: entry.method,
		outcome,
		...detail ? { detail: detail.slice(0, 500) } : {}
	});
	return true;
}
/** Cancel every pending dialog for one worker; idempotent (an empty store emits nothing). */
async function cancelPendingDialogs(runtimeDir, workerId, reason) {
	const store = pendingDialogs.get(pendingKey(runtimeDir, workerId));
	if (!store || store.size === 0) return;
	for (const entry of [...store.values()]) {
		store.delete(entry.requestId);
		await appendWorkerEvent(runtimeDir, workerId, "ui", "ui_answered", {
			id: entry.requestId,
			method: entry.method,
			outcome: "cancelled",
			reason
		});
	}
}
/** Map dashboard/command answer text to a dialog response shape. */
function parseAnswerText(text) {
	if (text === "cancel") return { cancelled: true };
	if (text === "yes") return { confirmed: true };
	if (text === "no") return { confirmed: false };
	return { value: text };
}
/** Shape-check an answer against the dialog method per the RPC extension UI contract. */
function uiResponseForMethod(method, response) {
	if ("cancelled" in response && response.cancelled === true) return { cancelled: true };
	if (method === "confirm") return "confirmed" in response && typeof response.confirmed === "boolean" ? { confirmed: response.confirmed } : void 0;
	if ([
		"select",
		"input",
		"editor"
	].includes(method)) return "value" in response && typeof response.value === "string" ? { value: response.value } : void 0;
}
/** Derive dialog state from the shared event stream (works for nested workers too). */
async function dialogPendingInEvents(runtimeDir, workerId, requestId) {
	const { events } = await readWorkerEvents(runtimeDir, workerId, 0, 1e4);
	let method;
	for (const event of events) {
		if (event.kind !== "ui") continue;
		if (event.type === "ui_request" && isObject(event.data) && event.data.id === requestId && typeof event.data.method === "string") method = event.data.method;
		if (event.type === "ui_answered" && isObject(event.data) && event.data.id === requestId) method = void 0;
	}
	return method ? { method } : void 0;
}
/**
* Answer a pending dialog. Own children get the extension_ui_response on their
* stdin; nested workers relay through the process owner. Stale ids and wrong
* shapes are rejected before any write.
*/
async function deliverUiAnswer(runtimeDir, workerId, requestId, response, deps) {
	const record = await readRecord(runtimeDir, workerId);
	if (!record) throw new Error(`Unknown worker: ${workerId}`);
	const ownChild = record.parentId === deps.ownWorkerId || !deps.ownWorkerId && record.parentId === null;
	let method;
	if (ownChild) method = (pendingDialogs.get(pendingKey(runtimeDir, workerId))?.get(requestId))?.method ?? (await dialogPendingInEvents(runtimeDir, workerId, requestId))?.method;
	else method = (await dialogPendingInEvents(runtimeDir, workerId, requestId))?.method;
	if (!method) return {
		kind: "rejected",
		detail: `No pending dialog ${requestId} on worker ${workerId} (stale or already answered).`
	};
	const shaped = uiResponseForMethod(method, response);
	if (!shaped) return {
		kind: "rejected",
		detail: `Answer shape does not match the ${method} dialog on worker ${workerId}.`
	};
	if (!ownChild && record.parentId) {
		const parent = await readRecord(runtimeDir, record.parentId);
		if (!parent) return {
			kind: "rejected",
			detail: `Parent worker ${record.parentId} is unknown; cannot reach ${workerId}.`
		};
		const parentProc = ownedProcesses.get(ownedKey(runtimeDir, parent.id));
		if (terminalStatus(parent) && !processIsLive(parentProc)) return {
			kind: "rejected",
			detail: `Parent ${parent.id} is ${parent.status}; dialog ${requestId} is gone with its child process.`
		};
		await appendControl(runtimeDir, parent.id, {
			type: "forward",
			targetWorkerId: workerId,
			inner: {
				type: "ui_response",
				requestId,
				response: shaped
			}
		});
		return {
			kind: "queued",
			detail: `Relayed dialog answer ${requestId} to ${workerId} through its parent ${parent.id}.`
		};
	}
	const proc = ownedProcesses.get(ownedKey(runtimeDir, workerId));
	if (!processIsLive(proc)) return {
		kind: "rejected",
		detail: `Worker ${workerId} is not running; dialog ${requestId} is gone.`
	};
	try {
		proc.stdin.write(`${JSON.stringify({
			type: "extension_ui_response",
			id: requestId,
			...shaped
		})}\n`);
	} catch (error) {
		return {
			kind: "rejected",
			detail: `Failed to write the dialog answer: ${error instanceof Error ? error.message : String(error)}`
		};
	}
	const cancelled = shaped.cancelled === true;
	await resolvePendingDialog(runtimeDir, workerId, requestId, cancelled ? "cancelled" : "answered", cancelled ? "cancelled by dashboard" : `${method} answered`);
	return {
		kind: "sent",
		detail: `Dialog ${requestId} on ${workerId} ${cancelled ? "cancelled" : "answered"}.`
	};
}
/**
* Classify a raw `extension_ui_request` record against the RPC-supported method
* set. Anything outside the allowlist is unsupported — never treated as a
* dialog, so no worker can block on a record the dashboard cannot answer.
*/
function classifyUiRequest(record) {
	const id = typeof record.id === "string" ? record.id : void 0;
	const method = typeof record.method === "string" ? record.method : void 0;
	const category = method && UI_DIALOG_METHODS.has(method) ? "dialog" : method && UI_NOTIFY_METHODS.has(method) ? "fireAndForget" : "unsupported";
	if (category === "unsupported") return {
		category,
		id,
		method,
		payload: {
			id,
			method,
			reason: "unsupported extension UI method"
		}
	};
	const { type: _type, id: _id, method: _method, ...fields } = record;
	const bounded = safeEventData(fields);
	return {
		category,
		id,
		method,
		payload: isObject(bounded) && bounded.truncated === true ? {
			id,
			method,
			category,
			truncated: true,
			originalBytes: bounded.originalBytes,
			preview: typeof bounded.preview === "string" ? bounded.preview.slice(0, 2e3) : ""
		} : isObject(bounded) ? {
			id,
			method,
			category,
			...bounded
		} : {
			id,
			method,
			category,
			value: bounded
		}
	};
}
function safeEventData(value) {
	try {
		const text = JSON.stringify(value);
		if (text.length <= MAX_EVENT_BYTES) return JSON.parse(text);
		return {
			truncated: true,
			preview: text.slice(0, MAX_EVENT_BYTES),
			originalBytes: Buffer.byteLength(text)
		};
	} catch (error) {
		return {
			unserializable: true,
			preview: String(value),
			error: error instanceof Error ? error.message : String(error)
		};
	}
}
async function appendWorkerEvent(runtimeDir, workerId, kind, type, data) {
	const key = `${runtimeDir}\u0000${workerId}`;
	const operation = (eventWriteQueues.get(key) ?? Promise.resolve()).catch(() => void 0).then(async () => {
		await mkdir(join(runtimeDir, "events"), {
			recursive: true,
			mode: 448
		});
		let seq = 1;
		try {
			const last = (await readFile(eventFile(runtimeDir, workerId), "utf8")).trimEnd().split("\n").at(-1);
			if (last) {
				const event = JSON.parse(last);
				if (Number.isInteger(event.seq)) seq = event.seq + 1;
			}
		} catch {}
		const event = {
			seq,
			timestamp: (/* @__PURE__ */ new Date()).toISOString(),
			workerId,
			kind,
			type,
			data: safeEventData(data)
		};
		await appendFile(eventFile(runtimeDir, workerId), `${JSON.stringify(event)}\n`, { mode: 384 });
	});
	eventWriteQueues.set(key, operation);
	try {
		await operation;
	} finally {
		if (eventWriteQueues.get(key) === operation) eventWriteQueues.delete(key);
	}
}
async function readWorkerEvents(runtimeDir, workerId, since = 0, limit = 25) {
	let lines;
	try {
		lines = (await readFile(eventFile(runtimeDir, workerId), "utf8")).split("\n");
	} catch {
		return {
			events: [],
			nextCursor: since
		};
	}
	const events = lines.flatMap((line) => {
		try {
			return line ? [JSON.parse(line)] : [];
		} catch {
			return [];
		}
	}).filter((event) => Number.isInteger(event.seq) && event.seq > since).slice(0, limit);
	return {
		events,
		nextCursor: events.at(-1)?.seq ?? since
	};
}
async function updateWorkerOutput(runtimeDir, workerId, output, status, error) {
	await mutateRecord(runtimeDir, workerId, (record) => {
		if (output) record.lastOutput = output.slice(-12e3);
		if (status) record.status = status;
		if (error) record.error = error.slice(-4e3);
	});
}
async function markInitialTaskPersisted(runtimeDir, workerId) {
	await mutateRecord(runtimeDir, workerId, (record) => {
		record.initialTaskPersisted = true;
	});
}
/** Settle to idle only from a live state, so an abort wins over a late settle. */
async function settleWorker(runtimeDir, workerId) {
	await mutateRecord(runtimeDir, workerId, (record) => {
		if (record.status === "starting" || record.status === "running") record.status = "idle";
	});
}
/** Mark a worker aborted and notify its process; the status survives the exit. */
async function abortWorker(runtimeDir, workerId) {
	await appendControl(runtimeDir, workerId, { type: "abort" });
	await mutateRecord(runtimeDir, workerId, (record) => {
		record.status = "aborted";
	});
}
function transcriptLine(entry) {
	if (!isObject(entry)) return JSON.stringify(entry);
	if (entry.type === "session") return `session ${typeof entry.id === "string" ? entry.id : ""}`;
	if (entry.type === "message" && isObject(entry.message)) {
		const message = entry.message;
		const role = typeof message.role === "string" ? message.role : "message";
		if (role === "assistant") {
			const text = finalText(message);
			const calls = Array.isArray(message.content) ? message.content.filter((part) => isObject(part) && part.type === "toolCall").map((part) => String(part.name)).join(", ") : "";
			return `assistant${calls ? ` tool calls: ${calls}` : ""}${text ? `\n${text}` : ""}`;
		}
		if (role === "toolResult") return `toolResult ${String(message.toolName ?? "tool")}${message.isError ? " (error)" : ""}: ${JSON.stringify(message.content).slice(0, 2e3)}`;
		return `${role}: ${JSON.stringify(message.content).slice(0, 3e3)}`;
	}
	if (entry.type === "custom_message") return `custom message ${String(entry.customType ?? "")} : ${JSON.stringify(entry.content).slice(0, 3e3)}`;
	return `${String(entry.type ?? "entry")}: ${JSON.stringify(entry).slice(0, 3e3)}`;
}
async function transcriptSummary(record, tail) {
	if (!record.sessionFile) return "Transcript is not available yet; the worker has not completed session startup.";
	try {
		const rendered = (await readFile(record.sessionFile, "utf8")).trim().split("\n").filter(Boolean).flatMap((line) => {
			try {
				return [JSON.parse(line)];
			} catch {
				return [];
			}
		}).slice(-tail).map(transcriptLine).join("\n\n");
		return rendered.length > MAX_TRANSCRIPT_CHARS ? `…[transcript truncated]\n${rendered.slice(-12e3)}` : rendered || "Transcript contains no entries yet.";
	} catch (error) {
		return `Unable to read transcript ${record.sessionFile}: ${error instanceof Error ? error.message : String(error)}`;
	}
}
/** Correlate stdin commands to stdout `response` records for one child process. */
function createWorkerChannel(proc) {
	const pending = /* @__PURE__ */ new Map();
	let closed = false;
	return {
		get closed() {
			return closed;
		},
		send(command) {
			if (closed || proc.exitCode !== null || proc.signalCode !== null) return Promise.reject(/* @__PURE__ */ new Error("Worker process is not running; the command cannot be delivered."));
			const id = typeof command.id === "string" ? command.id : `rpc-${randomUUID()}`;
			const record = {
				...command,
				id
			};
			return new Promise((resolve, reject) => {
				pending.set(id, {
					resolve,
					reject
				});
				proc.stdin.write(`${JSON.stringify(record)}\n`, (error) => {
					if (error) {
						pending.delete(id);
						reject(error);
					}
				});
			});
		},
		handleRecord(record) {
			if (record.type !== "response" || typeof record.id !== "string") return;
			const waiter = pending.get(record.id);
			if (!waiter) return;
			pending.delete(record.id);
			waiter.resolve(record);
		},
		failAll(reason) {
			closed = true;
			for (const waiter of pending.values()) waiter.reject(new Error(reason));
			pending.clear();
		}
	};
}
const channelByProcess = /* @__PURE__ */ new WeakMap();
function channelForProcess(proc) {
	return channelByProcess.get(proc);
}
function terminalStatus(record) {
	return [
		"error",
		"aborted",
		"exited"
	].includes(record.status);
}
/** Kill every worker process this process owns and cancel its pending dialogs. */
async function stopWorkerProcesses() {
	const live = [...ownedProcesses.values()];
	for (const proc of live) if (processIsLive(proc)) proc.kill("SIGTERM");
	await Promise.all(live.map((proc) => proc.exitCode === null && proc.signalCode === null ? new Promise((resolve) => proc.once("exit", resolve)) : void 0));
	for (const key of [...pendingDialogs.keys()]) {
		const [runtimeDir, workerId] = key.split("\0");
		if (runtimeDir && workerId) await cancelPendingDialogs(runtimeDir, workerId, "runtime shutdown");
	}
}
/**
* The single validator behind workers_reply, workers_steer, and the /workers
* command. Own children are addressed over their RPC channel; nested workers
* are reached by a forward control to the process that owns their stdin.
*/
async function deliverToWorker(runtimeDir, workerId, message, mode, deps) {
	if (message.length > MAX_OUTPUT_CHARS) return {
		kind: "rejected",
		detail: `Message exceeds ${MAX_OUTPUT_CHARS} characters.`
	};
	const record = await readRecord(runtimeDir, workerId);
	if (!record) throw new Error(`Unknown worker: ${workerId}`);
	const terminal = terminalStatus(record);
	if (!(record.parentId === deps.ownWorkerId || !deps.ownWorkerId && record.parentId === null) && record.parentId) {
		if (mode === "steer" && terminal) return {
			kind: "rejected",
			detail: `Worker ${workerId} is ${record.status}; nothing to steer. Use workers_reply to resume it.`
		};
		const parent = await readRecord(runtimeDir, record.parentId);
		if (!parent) return {
			kind: "rejected",
			detail: `Parent worker ${record.parentId} is unknown; cannot reach ${workerId}.`
		};
		const parentProc = ownedProcesses.get(ownedKey(runtimeDir, parent.id));
		if (terminalStatus(parent) && !processIsLive(parentProc)) {
			if (!(parent.parentId === deps.ownWorkerId || !deps.ownWorkerId && parent.parentId === null)) return {
				kind: "rejected",
				detail: `Worker ${workerId} is unreachable: parent ${parent.id} is ${parent.status} and not a direct child of this process. Revive ${parent.id} first.`
			};
			await resumeWorker(runtimeDir, parent.id, {
				cwd: deps.cwd,
				config: deps.config,
				extensionPath: deps.extensionPath
			});
		}
		await appendControl(runtimeDir, parent.id, {
			type: "forward",
			targetWorkerId: workerId,
			inner: {
				type: mode === "steer" ? "steer" : terminal ? "prompt" : "follow_up",
				message
			}
		});
		return {
			kind: "queued",
			detail: `Relayed ${mode} to ${workerId} through its parent ${parent.id}.`
		};
	}
	const proc = ownedProcesses.get(ownedKey(runtimeDir, workerId));
	if (processIsLive(proc)) {
		const channel = channelForProcess(proc);
		if (!channel) return {
			kind: "rejected",
			detail: `Worker ${workerId} has no RPC channel.`
		};
		const streaming = record.status === "starting" || record.status === "running";
		const command = mode === "steer" && streaming ? {
			type: "steer",
			message
		} : streaming ? {
			type: "follow_up",
			message
		} : {
			type: "prompt",
			message
		};
		const response = await channel.send(command);
		if (response.success !== true) return {
			kind: "rejected",
			detail: `Worker ${workerId} rejected the command: ${String(response.error ?? "unknown")}`
		};
		const disposition = isObject(response.data) && typeof response.data.disposition === "string" ? response.data.disposition : "accepted";
		return {
			kind: "sent",
			detail: `${String(command.type)} delivered to ${workerId} (${disposition}).`
		};
	}
	if (mode === "steer" && terminal) return {
		kind: "rejected",
		detail: `Worker ${workerId} is ${record.status}; nothing to steer. Use workers_reply to resume it.`
	};
	return {
		kind: "resumed",
		detail: `Resumed ${workerId} (attempt ${(await resumeWorker(runtimeDir, workerId, {
			cwd: deps.cwd,
			config: deps.config,
			extensionPath: deps.extensionPath,
			message
		})).record.attempts ?? "?"}) and delivered the ${mode}.`
	};
}
/**
* Apply a control relayed to one of this process's own children. Live children
* get the native RPC command on their channel; ended children are resumed on
* their pinned session for message controls. Every outcome is acked on the
* owner worker's event stream.
*/
async function applyForwardControl(runtimeDir, ownerId, control, deps) {
	const target = typeof control.targetWorkerId === "string" ? control.targetWorkerId : void 0;
	const inner = control.inner;
	const fail = async (detail) => {
		await acknowledgeControl(runtimeDir, ownerId, {
			id: control.id,
			outcome: "rejected",
			detail
		});
		return {
			kind: "rejected",
			detail
		};
	};
	if (!target) return fail("forward control is missing targetWorkerId");
	if (!inner || ![
		"steer",
		"follow_up",
		"prompt",
		"abort",
		"ui_response"
	].includes(inner.type)) return fail(`forward to ${target}: unsupported inner control type`);
	if (inner.message !== void 0 && inner.message.length > MAX_OUTPUT_CHARS) return fail(`forward to ${target}: message exceeds ${MAX_OUTPUT_CHARS} characters`);
	const record = await readRecord(runtimeDir, target);
	if (!record || record.parentId !== ownerId) return fail(`forward target ${target} is not a child of ${ownerId}`);
	if (inner.type === "ui_response") {
		const requestId = typeof inner.requestId === "string" ? inner.requestId : void 0;
		if (!requestId || !isObject(inner.response)) return fail(`forward to ${target}: ui_response needs a requestId and a response`);
		const childProc = ownedProcesses.get(ownedKey(runtimeDir, target));
		if (!processIsLive(childProc)) return fail(`forward target ${target} is not running; dialog ${requestId} is gone`);
		if (!pendingDialogs.get(pendingKey(runtimeDir, target))?.get(requestId)) return fail(`no pending dialog ${requestId} on ${target}`);
		try {
			childProc.stdin.write(`${JSON.stringify({
				type: "extension_ui_response",
				id: requestId,
				...inner.response
			})}\n`);
		} catch (error) {
			return fail(`forward to ${target} failed: ${error instanceof Error ? error.message : String(error)}`);
		}
		const cancelled = inner.response.cancelled === true;
		await resolvePendingDialog(runtimeDir, target, requestId, cancelled ? "cancelled" : "answered", `relayed by ${ownerId}`);
		const detail = `dialog ${requestId} ${cancelled ? "cancelled" : "answered"} on ${target}`;
		await acknowledgeControl(runtimeDir, ownerId, {
			id: control.id,
			outcome: "applied",
			detail
		});
		return {
			kind: "applied",
			detail
		};
	}
	const proc = ownedProcesses.get(ownedKey(runtimeDir, target));
	if (processIsLive(proc)) {
		const channel = channelForProcess(proc);
		if (!channel) return fail(`forward target ${target} has no RPC channel`);
		try {
			const command = inner.type === "abort" ? { type: "abort" } : {
				type: inner.type,
				message: inner.message ?? ""
			};
			const response = await channel.send(command);
			const disposition = isObject(response.data) && typeof response.data.disposition === "string" ? response.data.disposition : void 0;
			const detail = response.success === true ? `${inner.type} delivered to ${target}${disposition ? ` (${disposition})` : ""}` : `${inner.type} rejected by ${target}: ${String(response.error ?? "unknown")}`;
			await acknowledgeControl(runtimeDir, ownerId, {
				id: control.id,
				outcome: response.success === true ? "applied" : "rejected",
				detail
			});
			return {
				kind: response.success === true ? "applied" : "rejected",
				detail
			};
		} catch (error) {
			return fail(`forward to ${target} failed: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	if (inner.type === "abort") return fail(`forward target ${target} is not running; nothing to abort`);
	const resumed = await resumeWorker(runtimeDir, target, {
		cwd: deps.cwd,
		config: deps.config,
		extensionPath: deps.extensionPath,
		message: inner.message
	});
	deps.trackProcess?.(resumed.process);
	const detail = `resumed ${target} (attempt ${resumed.record.attempts ?? "?"}) and delivered ${inner.type}`;
	await acknowledgeControl(runtimeDir, ownerId, {
		id: control.id,
		outcome: "applied",
		detail
	});
	return {
		kind: "applied",
		detail
	};
}
const ownedProcesses = /* @__PURE__ */ new Map();
const resumesInFlight = /* @__PURE__ */ new Map();
function processIsLive(proc) {
	return Boolean(proc && proc.exitCode === null && proc.signalCode === null);
}
function ownedKey(runtimeDir, workerId) {
	return `${runtimeDir}\u0000${workerId}`;
}
/**
* Restart an ended worker on its own pinned session and optionally deliver a
* reply. Never replays an already-persisted initial task, never creates a
* second process while one attempt is live or starting.
*/
async function resumeWorker(runtimeDir, workerId, options) {
	const key = ownedKey(runtimeDir, workerId);
	const owned = ownedProcesses.get(key);
	if (processIsLive(owned) || processIsLive(options.liveProcess)) {
		const proc = processIsLive(owned) ? owned : options.liveProcess;
		if (processIsLive(options.liveProcess) && !processIsLive(owned)) throw new Error(`Worker ${workerId} is live (pid ${proc.pid}); steer or reply through the live channel instead of resuming.`);
		if (options.message) await channelForProcess(proc)?.send({
			type: "prompt",
			id: `reply-${randomUUID()}`,
			message: options.message
		});
		return {
			outcome: "sent",
			process: proc,
			record: await readRecord(runtimeDir, workerId)
		};
	}
	const inFlight = resumesInFlight.get(key);
	if (inFlight) {
		const started = await inFlight;
		if (options.message) await channelForProcess(started.process)?.send({
			type: "prompt",
			id: `reply-${randomUUID()}`,
			message: options.message
		});
		return {
			...started,
			outcome: "sent"
		};
	}
	const record = await readRecord(runtimeDir, workerId);
	if (!record) throw new Error(`Unknown worker: ${workerId}`);
	if (record.status === "running") throw new Error(`Worker ${workerId} is ${record.status}; steer or reply through the live channel instead of resuming.`);
	const resume = (async () => {
		const attempts = (record.attempts ?? 1) + 1;
		const updated = await mutateRecord(runtimeDir, workerId, (current) => {
			current.status = "starting";
			current.attempts = attempts;
			current.lastResumedAt = (/* @__PURE__ */ new Date()).toISOString();
		});
		await appendWorkerEvent(runtimeDir, workerId, "lifecycle", "worker_resumed", {
			attempt: attempts,
			message: options.message ? true : false
		});
		const task = record.initialTaskPersisted ? void 0 : record.initialTask;
		const proc = startWorkerProcess(options.cwd, runtimeDir, options.config, updated ?? record, task, options.extensionPath);
		if (options.message) {
			const channel = channelForProcess(proc);
			const command = task === void 0 ? {
				type: "prompt",
				id: `reply-${randomUUID()}`,
				message: options.message
			} : {
				type: "follow_up",
				id: `reply-${randomUUID()}`,
				message: options.message
			};
			await channel?.send(command);
		}
		return {
			outcome: "resumed",
			process: proc,
			record: await readRecord(runtimeDir, workerId) ?? record
		};
	})();
	resumesInFlight.set(key, resume);
	try {
		return await resume;
	} finally {
		if (resumesInFlight.get(key) === resume) resumesInFlight.delete(key);
	}
}
function startWorkerProcess(cwd, runtimeDir, config, record, task, extensionPath) {
	const invocation = piInvocation(workerInvocationArgs(record, extensionPath));
	const proc = spawn(invocation.command, invocation.args, {
		cwd,
		stdio: [
			"pipe",
			"pipe",
			"pipe"
		],
		env: {
			...process.env,
			PI_WORKERS_RUNTIME_DIR: runtimeDir,
			PI_WORKERS_WORKER_ID: record.id,
			PI_WORKERS_EXTENSION_PATH: extensionPath,
			PI_WORKERS_CONFIG: Buffer.from(JSON.stringify(config)).toString("base64url")
		}
	});
	const channel = createWorkerChannel(proc);
	channelByProcess.set(proc, channel);
	const key = ownedKey(runtimeDir, record.id);
	ownedProcesses.set(key, proc);
	pendingDialogs.delete(pendingKey(runtimeDir, record.id));
	proc.on("exit", () => {
		if (ownedProcesses.get(key) === proc) ownedProcesses.delete(key);
	});
	appendWorkerEvent(runtimeDir, record.id, "lifecycle", "process_started", {
		pid: proc.pid,
		invocation: [invocation.command, ...invocation.args]
	});
	let buffer = "";
	proc.stdout.on("data", (chunk) => {
		buffer += chunk.toString("utf8");
		for (;;) {
			const newline = buffer.indexOf("\n");
			if (newline < 0) break;
			const line = buffer.slice(0, newline);
			buffer = buffer.slice(newline + 1);
			try {
				const event = JSON.parse(line);
				channel.handleRecord(event);
				if (event.type === "extension_ui_request") {
					const ui = classifyUiRequest(event);
					if (ui.category === "unsupported") appendWorkerEvent(runtimeDir, record.id, "ui", "ui_rejected", ui.payload);
					else {
						appendWorkerEvent(runtimeDir, record.id, "ui", "ui_request", ui.payload);
						if (ui.category === "dialog") registerPendingDialog(runtimeDir, record.id, ui.payload, proc);
					}
					continue;
				}
				appendWorkerEvent(runtimeDir, record.id, "pi", typeof event.type === "string" ? event.type : "unknown", event);
				if (event.type === "response" && event.command === "prompt" && event.id === `initial-${record.id}`) {
					if (event.success === true) markInitialTaskPersisted(runtimeDir, record.id);
					else updateWorkerOutput(runtimeDir, record.id, void 0, "error", `Initial prompt rejected: ${String(event.error ?? "unknown error")}`);
				}
				if (event.type === "message_end") {
					const output = finalText(event.message);
					if (output) updateWorkerOutput(runtimeDir, record.id, output, "running");
					if (isObject(event.message) && event.message.stopReason === "error" && typeof event.message.errorMessage === "string") updateWorkerOutput(runtimeDir, record.id, void 0, void 0, event.message.errorMessage);
				}
				if (event.type === "agent_settled") settleWorker(runtimeDir, record.id);
			} catch {
				appendWorkerEvent(runtimeDir, record.id, "lifecycle", "invalid_stdout", line.slice(0, 2e3));
			}
		}
	});
	let stderr = "";
	proc.stderr.on("data", (chunk) => stderr += chunk.toString("utf8"));
	proc.on("error", (error) => {
		channel.failAll(`Worker process errored: ${error.message}`);
		appendWorkerEvent(runtimeDir, record.id, "lifecycle", "process_error", { message: error.message });
		updateWorkerOutput(runtimeDir, record.id, void 0, "error", error.message);
	});
	proc.on("exit", (code, signal) => {
		channel.failAll(`Worker process exited (${signal ?? code ?? "unknown"}); outstanding commands were not answered.`);
		cancelPendingDialogs(runtimeDir, record.id, `process exited (${signal ?? code ?? "unknown"})`);
		appendWorkerEvent(runtimeDir, record.id, "lifecycle", "process_exit", {
			code,
			signal,
			stderr: stderr.slice(-4e3)
		});
		(async () => {
			await mutateRecord(runtimeDir, record.id, (current) => {
				if (current.status === "aborted") return;
				const cleanExit = code === 0 || signal !== null && [
					"idle",
					"error",
					"exited"
				].includes(current.status);
				current.status = cleanExit ? "exited" : "error";
				if (!cleanExit) current.error = (stderr || `Worker exited (${signal ?? code ?? "unknown"}).`).slice(-4e3);
			});
		})();
	});
	proc.stdin.on("error", () => {});
	if (task !== void 0) {
		proc.stdin.write(`${JSON.stringify({
			type: "prompt",
			id: `initial-${record.id}`,
			message: task
		})}\n`);
		appendWorkerEvent(runtimeDir, record.id, "lifecycle", "initial_prompt_sent", { id: `initial-${record.id}` });
	}
	return proc;
}
async function appendControl(runtimeDir, workerId, control) {
	if (!await readRecord(runtimeDir, workerId)) throw new Error(`Unknown worker: ${workerId}`);
	await mkdir(join(runtimeDir, "controls"), {
		recursive: true,
		mode: 448
	});
	const entry = {
		...control,
		id: randomUUID()
	};
	await appendFile(controlFile(runtimeDir, workerId), `${JSON.stringify(entry)}\n`, { mode: 384 });
	return entry;
}
/** Read controls after a byte offset; malformed lines are counted, not fatal. */
async function readAppliedControls(runtimeDir, workerId, offset) {
	let contents;
	try {
		contents = await readFile(controlFile(runtimeDir, workerId), "utf8");
	} catch {
		return {
			entries: [],
			malformed: 0,
			nextOffset: 0,
			clamped: offset > 0
		};
	}
	const clamped = offset > contents.length;
	const unread = clamped ? "" : contents.slice(offset);
	const entries = [];
	let malformed = 0;
	for (const line of unread.split("\n")) {
		if (!line.trim()) continue;
		try {
			const control = JSON.parse(line);
			if (typeof control.id === "string" && typeof control.type === "string") entries.push(control);
			else malformed += 1;
		} catch {
			malformed += 1;
		}
	}
	return {
		entries,
		malformed,
		nextOffset: contents.length,
		clamped
	};
}
async function readControlOffset(runtimeDir, workerId) {
	try {
		const parsed = Number.parseInt(await readFile(offsetFileFor(runtimeDir, workerId), "utf8"), 10);
		return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
	} catch {
		return 0;
	}
}
async function writeControlOffset(runtimeDir, workerId, offset) {
	await mkdir(join(runtimeDir, "controls"), {
		recursive: true,
		mode: 448
	});
	await writeFile(offsetFileFor(runtimeDir, workerId), String(offset), { mode: 384 });
}
/** Acknowledge a control on the worker's own event stream so dispatchers can confirm delivery. */
async function acknowledgeControl(runtimeDir, workerId, ack) {
	await appendWorkerEvent(runtimeDir, workerId, "lifecycle", "control_ack", {
		id: ack.id,
		outcome: ack.outcome,
		...ack.detail ? { detail: ack.detail.slice(0, 500) } : {}
	});
}
async function waitForIdle(runtimeDir, workerId, signal) {
	while (!signal?.aborted) {
		const record = await readRecord(runtimeDir, workerId);
		if (!record || [
			"idle",
			"error",
			"aborted",
			"exited"
		].includes(record.status)) return record;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	return readRecord(runtimeDir, workerId);
}
var GuestEventMap = class extends Map {
	report;
	constructor(report) {
		super();
		this.report = report;
	}
	set(key, value) {
		super.set(key, value);
		this.report(key, value);
		return this;
	}
	delete(key) {
		const deleted = super.delete(key);
		if (deleted) this.report(`${key}:deleted`, void 0);
		return deleted;
	}
	clear() {
		const keys = [...this.keys()];
		super.clear();
		for (const key of keys) this.report(`${key}:deleted`, void 0);
	}
};
function workersExtension(pi) {
	const processGlobals = globalThis;
	if (processGlobals[EXTENSION_INSTANCE_SYMBOL]) return;
	processGlobals[EXTENSION_INSTANCE_SYMBOL] = true;
	const extensionPath = process.env.PI_WORKERS_EXTENSION_PATH ?? fileURLToPath(import.meta.url);
	const runtimeDir = process.env.PI_WORKERS_RUNTIME_DIR || runtimeDirForRoot();
	const ownWorkerId = process.env.PI_WORKERS_WORKER_ID;
	const lockedConfig = configFromEnvironment();
	let currentModel;
	let controlTimer;
	const installGuestEventMap = () => {
		if (!ownWorkerId) return;
		const globals = globalThis;
		if (globals[GUEST_EVENTS_PROPERTY] instanceof Map && globals[GUEST_EVENTS_SYMBOL] instanceof Map) return;
		const guestEvents = new GuestEventMap((type, data) => {
			appendWorkerEvent(runtimeDir, ownWorkerId, "guest", type, data);
		});
		globals[GUEST_EVENTS_PROPERTY] = guestEvents;
		globals[GUEST_EVENTS_SYMBOL] = guestEvents;
	};
	installGuestEventMap();
	const getConfig = async (cwd) => lockedConfig ?? loadRootConfig(cwd);
	const routeFor = (config, model, tag) => model ? config.models[model]?.workers[tag] : void 0;
	const canSpawn = (config, model = currentModel) => Boolean(model && Object.keys(config.models[model]?.workers ?? {}).length);
	const launchWorker = async (params, ctx) => {
		const config = await getConfig(ctx.cwd);
		const caller = modelKey(ctx.model) ?? currentModel;
		const route = routeFor(config, caller, params.tag);
		if (!caller || !route) throw new Error(`Model ${caller ?? "(unknown)"} is not authorized to spawn worker tag '${params.tag}'.`);
		const parent = ownWorkerId ? await readRecord(runtimeDir, ownWorkerId) : void 0;
		const depth = parent ? parent.depth + 1 : 1;
		if (depth > config.maxDepth) throw new Error(`Worker depth ${depth} exceeds strict maxDepth ${config.maxDepth}.`);
		const routeKey = `${caller}#${params.tag}`;
		const lineageRoutes = [...parent?.lineageRoutes ?? [], routeKey];
		if (lineageRoutes.filter((entry) => entry === routeKey).length > (route.maxPerLineage ?? 1)) throw new Error(`Route '${routeKey}' may appear only ${route.maxPerLineage ?? 1} time(s) in one worker lineage.`);
		if ((await listRecords(runtimeDir)).length >= config.maxWorkers) throw new Error(`Worker cap reached (${config.maxWorkers}).`);
		const workerId = randomUUID().slice(0, 8);
		const task = `${params.name ? `[Worker: ${params.name}]\n` : ""}${params.task}`;
		const record = {
			id: workerId,
			parentId: parent?.id ?? null,
			depth,
			model: route.model,
			tag: params.tag,
			callerModel: caller,
			lineageRoutes,
			status: "starting",
			createdAt: (/* @__PURE__ */ new Date()).toISOString(),
			updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
			sessionFile: sessionFileFor(runtimeDir, workerId),
			initialTask: task,
			initialTaskPersisted: false
		};
		await writeRecord(runtimeDir, record);
		await appendWorkerEvent(runtimeDir, workerId, "lifecycle", "worker_created", {
			parentId: record.parentId,
			callerModel: caller,
			tag: params.tag,
			model: route.model,
			depth
		});
		await mkdir(join(runtimeDir, "sessions"), {
			recursive: true,
			mode: 448
		});
		startWorkerProcess(ctx.cwd, runtimeDir, config, record, task, extensionPath);
		if (params.wait) await waitForIdle(runtimeDir, workerId, ctx.signal);
		return readRecord(runtimeDir, workerId);
	};
	const refreshToolAccess = async (ctx) => {
		currentModel = modelKey(ctx.model) ?? currentModel;
		try {
			const config = await getConfig(ctx.cwd);
			const active = pi.getActiveTools();
			pi.setActiveTools(canSpawn(config) ? [.../* @__PURE__ */ new Set([...active, "workers_spawn"])] : active.filter((name) => name !== "workers_spawn"));
		} catch {
			pi.setActiveTools(pi.getActiveTools().filter((name) => name !== "workers_spawn"));
		}
	};
	pi.on("session_start", async (_event, ctx) => {
		currentModel = modelKey(ctx.model);
		if (ownWorkerId) {
			const record = await readRecord(runtimeDir, ownWorkerId);
			if (record) {
				record.status = "running";
				record.pid = process.pid;
				if (!record.sessionFile) record.sessionFile = ctx.sessionManager.getSessionFile();
				await writeRecord(runtimeDir, record);
				await appendWorkerEvent(runtimeDir, ownWorkerId, "lifecycle", "session_started", {
					sessionFile: record.sessionFile,
					pid: process.pid
				});
			}
			installGuestEventMap();
			let controlsOffset = await readControlOffset(runtimeDir, ownWorkerId);
			let polling = false;
			controlTimer = setInterval(() => {
				if (polling) return;
				polling = true;
				(async () => {
					const read = await readAppliedControls(runtimeDir, ownWorkerId, controlsOffset);
					for (const control of read.entries) try {
						if (control.type === "abort") {
							ctx.abort();
							await acknowledgeControl(runtimeDir, ownWorkerId, {
								id: control.id,
								outcome: "applied",
								detail: "abort requested"
							});
						} else if (control.type === "forward") {
							const cfg = lockedConfig ?? await loadRootConfig(ctx.cwd);
							await applyForwardControl(runtimeDir, ownWorkerId, control, {
								cwd: ctx.cwd,
								config: cfg,
								extensionPath
							});
						} else if (control.type === "prompt" && control.message) {
							pi.sendUserMessage(control.message, { deliverAs: control.delivery ?? "steer" });
							await acknowledgeControl(runtimeDir, ownWorkerId, {
								id: control.id,
								outcome: "applied",
								detail: `${control.delivery ?? "steer"} queued`
							});
						} else await acknowledgeControl(runtimeDir, ownWorkerId, {
							id: control.id,
							outcome: "rejected",
							detail: `unsupported control type: ${control.type}`
						});
					} catch (error) {
						await acknowledgeControl(runtimeDir, ownWorkerId, {
							id: control.id,
							outcome: "rejected",
							detail: error instanceof Error ? error.message : String(error)
						});
					}
					if (read.malformed > 0) await acknowledgeControl(runtimeDir, ownWorkerId, {
						id: `malformed-${read.nextOffset}`,
						outcome: "rejected",
						detail: `${read.malformed} malformed control line(s) skipped`
					});
					if (read.entries.length > 0 || read.malformed > 0 || read.clamped) {
						controlsOffset = read.nextOffset;
						await writeControlOffset(runtimeDir, ownWorkerId, read.nextOffset);
					}
				})().catch(() => void 0).finally(() => {
					polling = false;
				});
			}, CONTROL_POLL_MS);
		}
		await refreshToolAccess(ctx);
	});
	pi.on("model_select", async (event, ctx) => {
		const selected = modelKey(event.model);
		if (ownWorkerId) {
			const record = await readRecord(runtimeDir, ownWorkerId);
			if (record && selected !== record.model) {
				const [provider, id] = record.model.split("/", 2);
				const required = ctx.modelRegistry.find(provider, id);
				if (required) pi.setModel(required);
				currentModel = record.model;
				await appendWorkerEvent(runtimeDir, ownWorkerId, "lifecycle", "model_change_rejected", {
					selected,
					required: record.model
				});
				await refreshToolAccess({
					...ctx,
					model: {
						provider,
						id
					}
				});
				return;
			}
		}
		currentModel = selected;
		await refreshToolAccess(ctx);
	});
	pi.on("message_end", async (event) => {
		if (!ownWorkerId) return;
		const output = finalText(event.message);
		if (output) await updateWorkerOutput(runtimeDir, ownWorkerId, output, "running");
	});
	pi.on("agent_settled", async () => {
		if (ownWorkerId) await updateWorkerOutput(runtimeDir, ownWorkerId, void 0, "idle");
	});
	pi.on("session_shutdown", async () => {
		processGlobals[EXTENSION_INSTANCE_SYMBOL] = void 0;
		if (controlTimer) clearInterval(controlTimer);
		await stopWorkerProcesses();
		if (ownWorkerId) {
			await appendWorkerEvent(runtimeDir, ownWorkerId, "lifecycle", "session_shutdown", {});
			await updateWorkerOutput(runtimeDir, ownWorkerId, void 0, "exited");
		} else if (!process.env.PI_WORKERS_RUNTIME_DIR) await rm(runtimeDir, {
			recursive: true,
			force: true
		});
	});
	pi.registerTool({
		name: "workers_spawn",
		label: "Workers: Spawn",
		description: "Spawn a persistent Pi worker through a tag owned by the active caller model. The tag, depth, route repetition, and total-worker limits are enforced; no model argument exists.",
		promptSnippet: "Spawn persistent, transcript-backed workers through the strict per-model routing policy",
		promptGuidelines: ["Use workers_spawn only for a delegated task. Its tag must be authorized for the active model; do not attempt to choose a model directly.", "Use workers_query to read a worker transcript and workers_listen to consume its built-in or guest event stream before relying on its progress."],
		parameters: SpawnParams,
		async execute(_id, params, signal, _onUpdate, ctx) {
			const final = await launchWorker(params, {
				cwd: ctx.cwd,
				model: ctx.model,
				signal
			});
			return textResult(`Worker ${final?.id ?? "(unknown)"} started: ${final?.model ?? "(unknown)"} via ${final?.callerModel ?? "(unknown)"}#${params.tag}.\n${final ? summarize(final) : ""}`, { worker: final });
		}
	});
	pi.registerTool({
		name: "workers_query",
		label: "Workers: Query transcript",
		description: "Read a worker's persisted Pi session transcript. This is the authoritative worker conversation, including assistant messages and tool results; pass 'all' for every worker in this tree.",
		parameters: QueryParams,
		async execute(_id, params) {
			const records = params.workerId === "all" ? await listRecords(runtimeDir) : [await readRecord(runtimeDir, params.workerId)].filter((record) => Boolean(record));
			if (records.length === 0) throw new Error(`No worker found for '${params.workerId}'.`);
			const workers = await Promise.all(records.map(async (record) => ({
				record,
				transcript: await transcriptSummary(record, params.tail ?? 20)
			})));
			return textResult(workers.map(({ record, transcript }) => `${summarize(record)}\n\nTranscript:\n${transcript}`).join("\n\n---\n\n"), { workers });
		}
	});
	pi.registerTool({
		name: "workers_listen",
		label: "Workers: Listen",
		description: "Read retained live events for a worker. Built-in Pi RPC events (messages, tool calls/results, queue events, etc.) and guest events written to globalThis.PI_WORKERS_EVENTS are multiplexed here. Use nextCursor as since to continue.",
		parameters: ListenParams,
		async execute(_id, params) {
			if (!await readRecord(runtimeDir, params.workerId)) throw new Error(`Unknown worker: ${params.workerId}`);
			const result = await readWorkerEvents(runtimeDir, params.workerId, params.since ?? 0, params.limit ?? 25);
			return textResult(formatWorkerEvents(result.events, result.nextCursor), result);
		}
	});
	pi.registerTool({
		name: "workers_reply",
		label: "Workers: Reply",
		description: "Send a normal follow-up message to any worker, including a nested, finished, or errored one. Live workers queue it as a follow-up; ended workers resume on their own session first.",
		parameters: ReplyParams,
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const config = await getConfig(ctx.cwd);
			const outcome = await deliverToWorker(runtimeDir, params.workerId, params.message, "reply", {
				cwd: ctx.cwd,
				config,
				extensionPath,
				ownWorkerId
			});
			if (outcome.kind === "rejected") throw new Error(outcome.detail);
			return textResult(outcome.detail, {
				workerId: params.workerId,
				outcome
			});
		}
	});
	pi.registerTool({
		name: "workers_steer",
		label: "Workers: Steer",
		description: "Send an instruction to any live worker, including a nested worker. 'steer' is delivered after its current tool batch; 'followUp' waits until it settles. Ended workers are rejected — use workers_reply to resume them.",
		parameters: SteerParams,
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const config = await getConfig(ctx.cwd);
			const mode = params.delivery === "followUp" ? "reply" : "steer";
			const outcome = await deliverToWorker(runtimeDir, params.workerId, params.message, mode, {
				cwd: ctx.cwd,
				config,
				extensionPath,
				ownWorkerId
			});
			if (outcome.kind === "rejected") throw new Error(outcome.detail);
			return textResult(outcome.detail, {
				workerId: params.workerId,
				outcome
			});
		}
	});
	const openDashboard = async (ctx) => {
		let currentPending = {};
		let currentView = buildDashboardView({
			records: await listRecords(runtimeDir),
			pendingByWorker: currentPending
		});
		await ctx.ui.custom(async (tui, _theme, _keybindings, done) => {
			const component = new WorkersDashboardComponent({
				getView: () => currentView,
				getPending: (workerId) => currentPending[workerId] ?? [],
				onClose: () => {
					driver.stop();
					done(void 0);
				},
				actions: {
					reply: async (workerId, message) => {
						const config = await getConfig(ctx.cwd);
						return (await deliverToWorker(runtimeDir, workerId, message, "reply", {
							cwd: ctx.cwd,
							config,
							extensionPath,
							ownWorkerId
						})).detail;
					},
					steer: async (workerId, message) => {
						const config = await getConfig(ctx.cwd);
						return (await deliverToWorker(runtimeDir, workerId, message, "steer", {
							cwd: ctx.cwd,
							config,
							extensionPath,
							ownWorkerId
						})).detail;
					},
					resume: async (workerId) => {
						const config = await getConfig(ctx.cwd);
						return `Resumed ${workerId} (attempt ${(await resumeWorker(runtimeDir, workerId, {
							cwd: ctx.cwd,
							config,
							extensionPath
						})).record.attempts ?? "?"}).`;
					},
					abort: async (workerId) => {
						await abortWorker(runtimeDir, workerId);
						return `Abort requested for ${workerId}.`;
					},
					answer: async (workerId, requestId, text) => {
						const config = await getConfig(ctx.cwd);
						return (await deliverUiAnswer(runtimeDir, workerId, requestId, parseAnswerText(text), {
							cwd: ctx.cwd,
							config,
							extensionPath,
							ownWorkerId
						})).detail;
					}
				}
			});
			const driver = createRefreshDriver({
				intervalMs: 500,
				derive: async () => ({
					records: await listRecords(runtimeDir),
					pending: await pendingDialogsFromEvents(runtimeDir)
				}),
				apply: ({ records, pending }) => {
					currentPending = groupPending(pending);
					currentView = buildDashboardView({
						records,
						pendingByWorker: currentPending
					});
					tui.requestRender();
				},
				onError: (error) => component.setStatus(`Refresh error: ${error.message}`)
			});
			driver.tick();
			return component;
		});
	};
	pi.registerCommand("workers", {
		description: "Manage workers: status, query, listen, spawn, reply, steer, resume, dashboard, ui, answer, abort",
		handler: async (args, ctx) => {
			const [action = "status", first, ...rest] = args.trim().split(/\s+/);
			if (action === "status") {
				const records = first && first !== "all" ? [await readRecord(runtimeDir, first)].filter((record) => Boolean(record)) : await listRecords(runtimeDir);
				ctx.ui.notify(records.length ? records.map(summarize).join("\n\n") : "No workers in this runtime.", "info");
				return;
			}
			if (action === "query") {
				if (!first) throw new Error("Usage: /workers query <worker-id>");
				const record = await readRecord(runtimeDir, first);
				if (!record) throw new Error(`Unknown worker: ${first}`);
				ctx.ui.notify(`${summarize(record)}\n\nTranscript:\n${await transcriptSummary(record, 20)}`, "info");
				return;
			}
			if (action === "listen") {
				if (!first) throw new Error("Usage: /workers listen <worker-id> [cursor]");
				const since = rest[0] ? Number.parseInt(rest[0], 10) : 0;
				const { events, nextCursor } = await readWorkerEvents(runtimeDir, first, Number.isFinite(since) ? since : 0);
				ctx.ui.notify(`${events.map((event) => `[${event.seq}] ${event.kind}:${event.type} ${JSON.stringify(event.data)}`).join("\n") || "No events."}\nnextCursor: ${nextCursor}`, "info");
				return;
			}
			if (action === "dashboard") {
				await runDashboardAction({
					runtimeDir,
					getConfig,
					extensionPath,
					ownWorkerId,
					openDashboard
				}, ctx);
				return;
			}
			if (action === "ui") {
				const pending = await pendingDialogsFromEvents(runtimeDir);
				ctx.ui.notify(pending.length ? pending.map((entry) => `${entry.workerId}  ${entry.method}  ${entry.requestId}${entry.title ? `\n  ${entry.title}` : ""}`).join("\n\n") : "No pending dialogs.", "info");
				return;
			}
			if (action === "answer") {
				const [requestId, ...answer] = rest;
				if (!first || !requestId || answer.length === 0) throw new Error("Usage: /workers answer <worker-id> <request-id> <cancel|yes|no|text>");
				const response = parseAnswerText(answer.join(" "));
				const config = await getConfig(ctx.cwd);
				const outcome = await deliverUiAnswer(runtimeDir, first, requestId, response, {
					cwd: ctx.cwd,
					config,
					extensionPath,
					ownWorkerId
				});
				if (outcome.kind === "rejected") throw new Error(outcome.detail);
				ctx.ui.notify(outcome.detail, "info");
				return;
			}
			if (action === "steer" || action === "reply") {
				if (!first || rest.length === 0) throw new Error(`Usage: /workers ${action} <worker-id> <message>`);
				const config = await getConfig(ctx.cwd);
				const outcome = await deliverToWorker(runtimeDir, first, rest.join(" "), action, {
					cwd: ctx.cwd,
					config,
					extensionPath,
					ownWorkerId
				});
				if (outcome.kind === "rejected") throw new Error(outcome.detail);
				ctx.ui.notify(outcome.detail, outcome.kind === "resumed" ? "warning" : "info");
				return;
			}
			if (action === "resume") {
				if (!first) throw new Error("Usage: /workers resume <worker-id>");
				const record = await readRecord(runtimeDir, first);
				if (!record) throw new Error(`Unknown worker: ${first}`);
				if (!(record.parentId === ownWorkerId || !ownWorkerId && record.parentId === null)) throw new Error(`Worker ${first} is nested; use /workers reply ${first} <message> and its parent will resume it.`);
				const config = await getConfig(ctx.cwd);
				const resumed = await resumeWorker(runtimeDir, first, {
					cwd: ctx.cwd,
					config,
					extensionPath
				});
				ctx.ui.notify(`Resumed ${first} (attempt ${resumed.record.attempts ?? "?"}).`, "info");
				return;
			}
			if (action === "abort") {
				if (!first) throw new Error("Usage: /workers abort <worker-id>");
				await abortWorker(runtimeDir, first);
				ctx.ui.notify(`Abort requested for ${first}.`, "warning");
				return;
			}
			if (action === "spawn") {
				if (!first || rest.length === 0) throw new Error("Usage: /workers spawn <tag> <task>");
				const worker = await launchWorker({
					tag: first,
					task: rest.join(" ")
				}, {
					cwd: ctx.cwd,
					model: ctx.model
				});
				ctx.ui.notify(worker ? `Worker started.\n${summarize(worker)}` : "Worker launch failed before a status record was available.", "info");
				return;
			}
			throw new Error("Usage: /workers status [id|all] | query <id> | listen <id> [cursor] | spawn <tag> <task> | reply <id> <message> | steer <id> <message> | resume <id> | dashboard | ui | answer <id> <request-id> <cancel|yes|no|text> | abort <id>");
		}
	});
}
export { abortWorker, acknowledgeControl, appendControl, applyForwardControl, cancelPendingDialogs, channelForProcess, classifyUiRequest, controlFileFor, workersExtension as default, deliverToWorker, deliverUiAnswer, formatWorkerEvents, offsetFileFor, parseAnswerText, pendingDialogsFor, pendingDialogsFromEvents, readAppliedControls, readControlOffset, readRecord, readWorkerEvents, registerPendingDialog, resolvePendingDialog, resumeWorker, runDashboardAction, sessionFileFor, startWorkerProcess, stopWorkerProcesses, workerInvocationArgs, writeControlOffset, writeRecord };
