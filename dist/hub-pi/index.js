import { createRequire as __createRequire, createRequire } from "node:module";
__createRequire(import.meta.url);
// \0rolldown/runtime.js
var __require = /* #__PURE__ */ (() => createRequire(import.meta.url))();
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
// extensions/hub-pi/index.ts
/**
* gkqa-hub-pi — the Pi extension for the gkqa inter-agent hub (P-1.3).
*
* The pi-link replacement's Pi side: connects to the local gkqa-hub (Rust,
* daemon-owned, loopback-only) over the versioned wire protocol, exposes the
* link tools (hub_send / hub_list / hub_compact), reports this agent's
* status, and delivers inbound messages.
*
* TWO hard rules from the plan (P-1.4 / P-1.5):
*
*  1. SELF-SANDBOX FIRST. The extension's very first action on load is the
*     N-API `selfSandbox(policy)` call — before any tool/model/network
*     activity. Two paths by mechanism:
*       - rlimits-only: applied IN-PROCESS here (one process, no wrapper).
*       - Seatbelt: applied by the gpi WRAPPER at launch (sandbox-exec wraps
*         the spawn — no in-process re-exec, which a Node extension cannot do
*         cleanly); the wrapper sets the re-exec env marker, so the extension
*         sees outcome "already". If the extension sees "reexec" (a Seatbelt
*         policy but no wrapper did the wrap), it FAILS CLOSED rather than
*         run unsandboxed.
*     If the N-API module or the policy cannot load, the extension FAILS
*     CLOSED (the agent does not run unsandboxed) by throwing at load.
*
*  2. FAIL-CLOSED DELIVERY. A message is only "delivered" when the hub
*     confirmed routing; hub disconnects surface as tool errors, never as
*     silent drops.
*
* The hub routes; THIS extension applies pi-link's delivery rule (steer a
* busy receiver, start a turn on an idle one) and the compaction gate is the
* hub's (never compact a busy agent).
*/
/**
* Load the N-API module and self-sandbox BEFORE anything else runs.
*
* Resolution order for the policy: the GKQA_SANDBOX_POLICY env (a JSON
* policy string), else a safe rlimits-only default over the cwd. Throws
* (failing the extension load, so the agent never runs unsandboxed) when the
* module or policy is unavailable or invalid.
*
* Exported for tests; the load path calls it first.
*/
function selfSandboxFirst(loadNative, policyJson) {
	const native = loadNative();
	if (native.policySchemaVersion() !== 1) throw new Error(`gkqa-sandbox policy schema mismatch: module speaks ${native.policySchemaVersion()}, extension speaks 1`);
	const result = native.selfSandbox(policyJson);
	if (result.outcome === "reexec") throw new Error("sandbox policy requires Seatbelt but no wrapper applied it — relaunch via `gpi` (which wraps the spawn in sandbox-exec)");
	return result.outcome;
}
const now = () => Date.now();
function gkqaHubPi(pi) {
	const policyJson = process.env.GKQA_SANDBOX_POLICY ?? JSON.stringify({
		version: 1,
		jail_root: process.cwd(),
		mechanisms: ["rlimits"]
	});
	try {
		selfSandboxFirst(() => {
			return __require(process.env.GKQA_SANDBOX_MODULE ?? (() => {
				throw new Error("GKQA_SANDBOX_MODULE is not set");
			})());
		}, policyJson);
	} catch (error) {
		throw new Error(`gkqa-hub-pi failed to self-sandbox: ${error instanceof Error ? error.message : String(error)}`);
	}
	const hubUrl = process.env.GKQA_HUB_URL ?? "ws://127.0.0.1:9900";
	const agentName = process.env.GKQA_AGENT_NAME ?? `pi-${process.pid}`;
	let ws = null;
	let connected = false;
	const peers = /* @__PURE__ */ new Map();
	const inbox = [];
	let flushTimer = null;
	let status = {
		kind: "idle",
		since: now()
	};
	const pendingCompacts = /* @__PURE__ */ new Map();
	function textResult(text, details) {
		return {
			content: [{
				type: "text",
				text
			}],
			details
		};
	}
	function send(msg) {
		if (!ws || !connected) return false;
		ws.send(JSON.stringify(msg));
		return true;
	}
	function pushStatus() {
		send({
			type: "status_update",
			name: agentName,
			status
		});
	}
	function connect() {
		try {
			ws = new WebSocket(hubUrl);
		} catch {
			scheduleReconnect();
			return;
		}
		ws.addEventListener("open", () => {
			send({
				type: "register",
				version: 1,
				name: agentName,
				cwd: process.cwd()
			});
		});
		ws.addEventListener("message", (event) => {
			let msg;
			try {
				msg = JSON.parse(String(event.data));
			} catch {
				return;
			}
			handleMessage(msg);
		});
		ws.addEventListener("close", () => {
			connected = false;
			scheduleReconnect();
		});
		ws.addEventListener("error", () => {
			connected = false;
		});
	}
	let reconnectTimer = null;
	function scheduleReconnect() {
		if (reconnectTimer) return;
		reconnectTimer = setTimeout(() => {
			reconnectTimer = null;
			connect();
		}, 2e3);
	}
	function handleMessage(msg) {
		switch (msg.type) {
			case "welcome":
				connected = true;
				for (const [name, s] of Object.entries(msg.statuses ?? {})) peers.set(name, s);
				pushStatus();
				break;
			case "terminal_joined":
				peers.set(msg.name, {
					kind: "idle",
					since: now()
				});
				break;
			case "terminal_left":
				peers.delete(msg.name);
				break;
			case "status_update":
				peers.set(msg.name, msg.status);
				break;
			case "chat":
				inbox.push({
					from: msg.from,
					content: msg.content
				});
				scheduleFlush();
				break;
			case "compact_request": {
				const { id, from } = msg;
				(async () => {
					const ok = true;
					send({
						type: "compact_response",
						id,
						from: agentName,
						to: from,
						ok
					});
					const pending = pendingCompacts.get(id);
					if (pending) {
						pendingCompacts.delete(id);
						pending(ok);
					}
				})();
				break;
			}
			case "compact_response": {
				const pending = pendingCompacts.get(msg.id);
				if (pending) {
					pendingCompacts.delete(msg.id);
					const reason = typeof msg.reason === "string" ? msg.reason : msg.reason && typeof msg.reason === "object" ? msg.reason.error : void 0;
					pending(msg.ok, reason);
				}
				break;
			}
		}
	}
	function scheduleFlush() {
		if (flushTimer) return;
		flushTimer = setTimeout(flushInbox, 200);
	}
	function flushInbox() {
		flushTimer = null;
		if (inbox.length === 0) return;
		const batch = inbox.splice(0, inbox.length);
		const content = `[Hub: ${batch.length} message(s) received]\n\n${batch.map((m) => `From "${m.from}":\n${m.content}`).join("\n\n")}`;
		pi.sendMessage({
			customType: "hub",
			content,
			display: true,
			details: {
				batched: true,
				count: batch.length
			}
		}, { triggerTurn: true });
	}
	pi.registerTool({
		name: "hub_send",
		label: "Hub Send",
		description: "Send a message to another agent on the gkqa hub. It steers a busy receiver at its next safe boundary, or starts a turn on an idle one.",
		promptSnippet: "Send a message to another agent on the local hub",
		parameters: _Object_({
			to: String$1({ description: "Target agent name" }),
			message: String$1({ description: "Message content" })
		}),
		async execute(_id, params) {
			if (!connected) return textResult("Not connected to the hub", { error: "disconnected" });
			if (params.to === agentName) return textResult("Cannot send to yourself", { error: "self_target" });
			if (!peers.has(params.to)) return textResult(`No such agent: "${params.to}"`, { error: "not_found" });
			if (!send({
				type: "chat",
				from: agentName,
				to: params.to,
				content: params.message
			})) return textResult(`Failed to send to "${params.to}"`, { error: "not_delivered" });
			return textResult(`Sent to hub for delivery to "${params.to}"`, { to: params.to });
		}
	});
	pi.registerTool({
		name: "hub_list",
		label: "Hub List",
		description: "List the agents currently connected to the gkqa hub and their status.",
		promptSnippet: "List agents on the local hub",
		parameters: _Object_({}),
		async execute() {
			if (!connected) return textResult("Not connected to the hub", { error: "disconnected" });
			const lines = [`${agentName} (this agent)`];
			for (const [name, s] of peers) lines.push(`${name} — ${s.kind}`);
			return textResult(lines.join("\n"), { agents: [agentName, ...peers.keys()] });
		}
	});
	pi.registerTool({
		name: "hub_compact",
		label: "Hub Compact",
		description: "Ask another agent to compact its context. Only delivered when the target is idle (the hub refuses a busy agent).",
		promptSnippet: "Ask another agent to compact its context",
		parameters: _Object_({
			to: String$1({ description: "Target agent name" }),
			instructions: Optional(String$1({ description: "Compaction instructions" }))
		}),
		async execute(_id, params, signal) {
			if (!connected) return textResult("Not connected to the hub", { error: "disconnected" });
			if (params.to === agentName) return textResult("Cannot compact yourself.", { error: "self_target" });
			const id = `c-${now()}-${Math.random().toString(36).slice(2, 8)}`;
			return new Promise((resolve) => {
				const onAbort = () => {
					pendingCompacts.delete(id);
					resolve(textResult("Compact request aborted", { error: "aborted" }));
				};
				signal?.addEventListener("abort", onAbort, { once: true });
				pendingCompacts.set(id, (ok, reason) => {
					signal?.removeEventListener("abort", onAbort);
					resolve(ok ? textResult(`"${params.to}" compacted.`, { to: params.to }) : textResult(`"${params.to}" did not compact (${reason ?? "unknown"}).`, { error: reason ?? "unknown" }));
				});
				if (!send({
					type: "compact_request",
					id,
					from: agentName,
					to: params.to,
					instructions: params.instructions
				})) {
					pendingCompacts.delete(id);
					signal?.removeEventListener("abort", onAbort);
					resolve(textResult("Not connected to the hub", { error: "disconnected" }));
				}
			});
		}
	});
	pi.on("session_start", async (_e, _ctx) => {
		connect();
	});
	pi.on("agent_start", async () => {
		status = {
			kind: "thinking",
			since: now()
		};
		pushStatus();
	});
	pi.on("agent_settled", async () => {
		status = {
			kind: "idle",
			since: now()
		};
		pushStatus();
	});
	pi.on("tool_execution_start", async (event) => {
		status = {
			kind: "tool",
			tool_name: event.toolName ?? "tool",
			since: now()
		};
		pushStatus();
	});
	pi.on("session_before_compact", async (event) => {
		if (event.reason === "manual") {
			status = {
				kind: "compacting",
				since: now()
			};
			pushStatus();
		}
	});
	pi.on("session_compact", async () => {
		status = {
			kind: "idle",
			since: now()
		};
		pushStatus();
	});
	pi.on("session_shutdown", async () => {
		if (ws) ws.close();
	});
}
export { gkqaHubPi as default, selfSandboxFirst };
