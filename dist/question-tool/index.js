import { createRequire as __createRequire } from "node:module";
__createRequire(import.meta.url);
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
// node_modules/typebox/build/type/types/array.mjs
/** Creates an Array type. */
function _Array_(items, options) {
	return Create({ "~kind": "Array" }, {
		type: "array",
		items
	}, options);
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
// extensions/question-tool/src/core.ts
/** Validate a question batch, fail-closed (mirrors the worker route's checks). */
function validateBatch(request, maxQuestions = 20) {
	if (!Array.isArray(request.questions) || request.questions.length === 0) return "Questions required";
	if (request.questions.length > maxQuestions) return "Too many questions";
	for (const q of request.questions) {
		if (typeof q.id !== "string" || q.id.length === 0) return "Invalid question id";
		if (typeof q.title !== "string" || typeof q.body !== "string") return "Invalid question";
	}
}
let batchCounter = 0;
/** Build a validated batch from a tool's question args. */
function buildBatch(questions, context) {
	return {
		questions: questions.map((q, i) => ({
			id: `q${++batchCounter}-${i}`,
			title: q.title,
			body: q.body,
			...q.recommendedAnswer !== void 0 ? { recommendedAnswer: q.recommendedAnswer } : {}
		})),
		...context !== void 0 ? { context } : {}
	};
}
/** Map a batch's answers into the tool's result shape. */
function answersToResult(questions, answers) {
	const byId = new Map(answers.map((a) => [a.questionId, a.text]));
	const out = {};
	for (const q of questions) {
		const text = byId.get(q.id);
		if (text !== void 0) out[q.title] = text;
	}
	return out;
}
// extensions/question-tool/src/poll.ts
const defaultSleep = (ms, signal) => new Promise((resolve, reject) => {
	const timer = setTimeout(resolve, ms);
	signal?.addEventListener("abort", () => {
		clearTimeout(timer);
		reject(new DOMException("aborted", "AbortError"));
	});
});
/**
* Poll a batch until answered, timed out, aborted, or the batch is gone.
* Resolves with an explicit outcome — never throws on transport errors (they
* degrade to a retry until the deadline).
*/
async function pollUntilAnswered(transport, batchId, options = {}) {
	const interval = options.intervalMs ?? 2e3;
	const timeout = options.timeoutMs ?? 6e5;
	const sleep = options.sleep ?? defaultSleep;
	const now = options.now ?? Date.now;
	const deadline = now() + timeout;
	while (now() < deadline) {
		if (options.signal?.aborted) return { kind: "aborted" };
		try {
			const answers = await transport.pollAnswers(batchId);
			if (answers.length > 0) return {
				kind: "answered",
				answers
			};
		} catch {}
		if (transport.batchStatus) try {
			const status = await transport.batchStatus(batchId);
			if (!status) return { kind: "gone" };
			if (status.status !== "open" && status.status !== "handoff") return { kind: "gone" };
		} catch {}
		try {
			await sleep(interval, options.signal);
		} catch {
			return { kind: "aborted" };
		}
	}
	return { kind: "timeout" };
}
// extensions/question-tool/index.ts
const ENABLED = /^(true|1|yes)$/i.test(process.env.PI_QUESTION_TOOL ?? "");
/** HTTPS transport to the worker's question routes, authenticated with the
*  agent's session credential (grant-merged — the agent:questions grant is gone). */
function httpTransport(workerUrl, token) {
	const base = workerUrl.replace(/\/$/, "");
	const headers = {
		"content-type": "application/json",
		authorization: `Bearer ${token}`
	};
	return {
		async createBatch(request) {
			const res = await fetch(`${base}/api/questions`, {
				method: "POST",
				headers,
				body: JSON.stringify(request)
			});
			if (!res.ok) throw new Error(`create batch failed: ${res.status}`);
			return await res.json();
		},
		async pollAnswers(batchId) {
			const res = await fetch(`${base}/api/questions/${batchId}/answers`, { headers });
			if (!res.ok) throw new Error(`poll answers failed: ${res.status}`);
			return (await res.json()).answers;
		},
		async batchStatus(batchId) {
			const res = await fetch(`${base}/api/questions/${batchId}/status`, { headers });
			if (res.status === 404) return void 0;
			if (!res.ok) throw new Error(`batch status failed: ${res.status}`);
			return await res.json();
		}
	};
}
function question_tool_default(pi) {
	if (!ENABLED) return;
	const workerUrl = process.env.GKQA_WORKER_URL;
	const token = process.env.GKQA_SESSION_TOKEN ?? process.env.GITHUB_ACTIONS_OIDC_TOKEN ?? "";
	if (!workerUrl || !token) {
		pi.registerTool({
			name: "ask_human",
			label: "Ask the operator",
			description: "Ask the operator questions (unconfigured: set GKQA_WORKER_URL + the session token).",
			parameters: _Object_({ questions: _Array_(_Object_({
				title: String$1(),
				body: String$1()
			})) }),
			execute: async () => {
				throw new Error("ask_human is unconfigured: set GKQA_WORKER_URL and the agent's session token");
			}
		});
		return;
	}
	const transport = httpTransport(workerUrl, token);
	pi.registerTool({
		name: "ask_human",
		label: "Ask the operator",
		description: "Ask the operator one or more questions and block for the answers. The question appears in the operator's inbox; the call returns the answers keyed by question title.",
		parameters: _Object_({
			questions: _Array_(_Object_({
				title: String$1(),
				body: String$1(),
				recommendedAnswer: Optional(String$1())
			})),
			context: Optional(String$1())
		}),
		execute: async (_toolCallId, params, signal) => {
			const request = buildBatch(params.questions, params.context);
			const invalid = validateBatch(request);
			if (invalid) throw new Error(`ask_human: ${invalid}`);
			const created = await transport.createBatch(request);
			const outcome = await pollUntilAnswered(transport, created.id, {
				signal,
				timeoutMs: 18e5
			});
			if (outcome.kind === "answered") {
				const mapped = answersToResult(request.questions, outcome.answers);
				return {
					content: [{
						type: "text",
						text: JSON.stringify(mapped)
					}],
					details: mapped
				};
			}
			if (outcome.kind === "aborted") throw new Error("ask_human: aborted by the user");
			if (outcome.kind === "gone") throw new Error("ask_human: the question batch is no longer open");
			throw new Error("ask_human: the question timed out without an answer");
		}
	});
}
export { question_tool_default as default };
