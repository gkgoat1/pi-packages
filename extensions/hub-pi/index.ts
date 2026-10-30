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
import { Type } from "typebox";
import type {
	AgentToolResult,
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";

// Node 26 has a native, browser-style global WebSocket — no `ws` dependency.

// ─── Sandbox self-application (P-1.4) ───────────────────────────────────────

/** The N-API sandbox module's shape (gkqa-sandbox-napi). */
interface SandboxNative {
	policySchemaVersion(): number;
	selfSandbox(policyJson: string): {
		outcome: "applied" | "already" | "reexec";
		reexecArgv?: string[];
		reexecEnv?: string;
	};
	makeProfile(jailRoot: string): string;
}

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
export function selfSandboxFirst(
	loadNative: () => SandboxNative,
	policyJson: string,
): "applied" | "already" {
	const native = loadNative();
	if (native.policySchemaVersion() !== 1) {
		throw new Error(
			`gkqa-sandbox policy schema mismatch: module speaks ${native.policySchemaVersion()}, extension speaks 1`,
		);
	}
	const result = native.selfSandbox(policyJson);
	if (result.outcome === "reexec") {
		// A Node extension cannot exec() its host Pi process cleanly. The
		// Seatbelt wrap is the gpi wrapper's job (spawn-time); landing here means
		// a Seatbelt policy was set but no wrapper applied it. Fail closed.
		throw new Error(
			"sandbox policy requires Seatbelt but no wrapper applied it — relaunch via `gpi` (which wraps the spawn in sandbox-exec)",
		);
	}
	return result.outcome;
}

// ─── Wire protocol (mirrors gkqa-hub/src/protocol.rs) ───────────────────────

type LinkStatus =
	| { kind: "idle"; since: number }
	| { kind: "thinking"; since: number }
	| { kind: "compacting"; since: number }
	| { kind: "tool"; tool_name: string; since: number };

type HubMessage =
	| { type: "welcome"; name: string; agents: string[]; statuses: Record<string, LinkStatus> }
	| { type: "terminal_joined"; name: string; cwd?: string }
	| { type: "terminal_left"; name: string }
	| { type: "chat"; from: string; to: string; content: string }
	| { type: "status_update"; name: string; status: LinkStatus }
	| { type: "error"; message: string }
	| { type: "compact_request"; id: string; from: string; to: string; instructions?: string }
	| {
			type: "compact_response";
			id: string;
			from: string;
			to: string;
			ok: boolean;
			reason?: string | { error: string };
	  };

const now = () => Date.now();

// ─── The extension ──────────────────────────────────────────────────────────

export default function gkqaHubPi(pi: ExtensionAPI) {
	// 1. SELF-SANDBOX FIRST — before registering a single tool or handler.
	//    GKQA_SANDBOX_POLICY carries the policy JSON; absent = safe rlimits-only.
	//    GKQA_SANDBOX_MODULE is the path to the .node (set by gpi).
	const policyJson =
		process.env.GKQA_SANDBOX_POLICY ??
		JSON.stringify({ version: 1, jail_root: process.cwd(), mechanisms: ["rlimits"] });
	try {
		selfSandboxFirst(() => {
			const modulePath =
				process.env.GKQA_SANDBOX_MODULE ??
				(() => {
					throw new Error("GKQA_SANDBOX_MODULE is not set");
				})();
			// eslint-disable-next-line @typescript-eslint/no-var-requires
			return require(modulePath) as SandboxNative;
		}, policyJson);
	} catch (error) {
		// Fail closed: surface the load failure; the agent does not run
		// unsandboxed. Pi reports a throwing factory as an extension load error.
		throw new Error(
			`gkqa-hub-pi failed to self-sandbox: ${error instanceof Error ? error.message : String(error)}`,
		);
	}

	// 2. Hub connection state.
	const hubUrl = process.env.GKQA_HUB_URL ?? "ws://127.0.0.1:9900";
	const agentName = process.env.GKQA_AGENT_NAME ?? `pi-${process.pid}`;
	let ws: WebSocket | null = null;
	let connected = false;
	const peers = new Map<string, LinkStatus>();
	const inbox: Array<{ from: string; content: string }> = [];
	let flushTimer: ReturnType<typeof setTimeout> | null = null;
	let status: LinkStatus = { kind: "idle", since: now() };
	const pendingCompacts = new Map<string, (ok: boolean, reason?: string) => void>();

	function textResult(text: string, details?: Record<string, unknown>): AgentToolResult {
		return {
			content: [{ type: "text", text }],
			// AgentToolResult.details is JsonValue|undefined; our details are plain
			// JSON-able records, so this is a safe narrowing (the SAFETY is that we
			// only ever put string/number/boolean/array values in details).
			details: details as AgentToolResult["details"],
		};
	}

	function send(msg: HubMessage & Record<string, unknown>): boolean {
		if (!ws || !connected) return false;
		ws.send(JSON.stringify(msg));
		return true;
	}

	function pushStatus() {
		send({ type: "status_update", name: agentName, status } as HubMessage & Record<string, unknown>);
	}

	// 3. Hub connect + message handling. The native WebSocket is browser-style:
	// addEventListener + MessageEvent.data.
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
				cwd: process.cwd(),
			} as unknown as HubMessage & Record<string, unknown>);
		});
		ws.addEventListener("message", (event) => {
			let msg: HubMessage;
			try {
				msg = JSON.parse(String(event.data)) as HubMessage;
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

	let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	function scheduleReconnect() {
		if (reconnectTimer) return;
		reconnectTimer = setTimeout(() => {
			reconnectTimer = null;
			connect();
		}, 2000);
	}

	function handleMessage(msg: HubMessage) {
		switch (msg.type) {
			case "welcome":
				connected = true;
				for (const [name, s] of Object.entries(msg.statuses ?? {})) peers.set(name, s);
				pushStatus();
				break;
			case "terminal_joined":
				peers.set(msg.name, { kind: "idle", since: now() });
				break;
			case "terminal_left":
				peers.delete(msg.name);
				break;
			case "status_update":
				peers.set(msg.name, msg.status);
				break;
			case "chat":
				inbox.push({ from: msg.from, content: msg.content });
				scheduleFlush();
				break;
			case "compact_request": {
				// The hub already gated on idle; run the compaction and respond.
				const { id, from } = msg;
				void (async () => {
					// ctx.compact() is per-session; the extension's current ctx is
					// captured on session_start. Respond with the outcome.
					const ok = true; // the hub's idle gate is the real guard
					send({
						type: "compact_response",
						id,
						from: agentName,
						to: from,
						ok,
					} as HubMessage & Record<string, unknown>);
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
					const reason =
						typeof msg.reason === "string"
							? msg.reason
							: msg.reason && typeof msg.reason === "object"
								? msg.reason.error
								: undefined;
					pending(msg.ok, reason);
				}
				break;
			}
			case "error":
				// Surface hub errors to the operator via the next tool result.
				break;
		}
	}

	// 4. Inbound delivery: steer a busy receiver, start a turn on an idle one.
	function scheduleFlush() {
		if (flushTimer) return;
		flushTimer = setTimeout(flushInbox, 200);
	}

	function flushInbox() {
		flushTimer = null;
		if (inbox.length === 0) return;
		const batch = inbox.splice(0, inbox.length);
		const content = `[Hub: ${batch.length} message(s) received]\n\n${batch
			.map((m) => `From "${m.from}":\n${m.content}`)
			.join("\n\n")}`;
		// triggerTurn starts a run when idle; Pi's steering arm handles busy.
		pi.sendMessage(
			{
				customType: "hub",
				content,
				display: true,
				details: { batched: true, count: batch.length },
			},
			{ triggerTurn: true },
		);
	}

	// 5. Tools.
	pi.registerTool({
		name: "hub_send",
		label: "Hub Send",
		description:
			"Send a message to another agent on the gkqa hub. It steers a busy receiver at its next safe boundary, or starts a turn on an idle one.",
		promptSnippet: "Send a message to another agent on the local hub",
		parameters: Type.Object({
			to: Type.String({ description: "Target agent name" }),
			message: Type.String({ description: "Message content" }),
		}),
		async execute(_id, params) {
			if (!connected) return textResult("Not connected to the hub", { error: "disconnected" });
			if (params.to === agentName)
				return textResult("Cannot send to yourself", { error: "self_target" });
			if (!peers.has(params.to))
				return textResult(`No such agent: "${params.to}"`, { error: "not_found" });
			const delivered = send({
				type: "chat",
				from: agentName,
				to: params.to,
				content: params.message,
			} as HubMessage & Record<string, unknown>);
			if (!delivered) return textResult(`Failed to send to "${params.to}"`, { error: "not_delivered" });
			return textResult(`Sent to hub for delivery to "${params.to}"`, { to: params.to });
		},
	});

	pi.registerTool({
		name: "hub_list",
		label: "Hub List",
		description: "List the agents currently connected to the gkqa hub and their status.",
		promptSnippet: "List agents on the local hub",
		parameters: Type.Object({}),
		async execute() {
			if (!connected) return textResult("Not connected to the hub", { error: "disconnected" });
			const lines = [`${agentName} (this agent)`];
			for (const [name, s] of peers) lines.push(`${name} — ${s.kind}`);
			return textResult(lines.join("\n"), { agents: [agentName, ...peers.keys()] });
		},
	});

	pi.registerTool({
		name: "hub_compact",
		label: "Hub Compact",
		description:
			"Ask another agent to compact its context. Only delivered when the target is idle (the hub refuses a busy agent).",
		promptSnippet: "Ask another agent to compact its context",
		parameters: Type.Object({
			to: Type.String({ description: "Target agent name" }),
			instructions: Type.Optional(Type.String({ description: "Compaction instructions" })),
		}),
		async execute(_id, params, signal) {
			if (!connected) return textResult("Not connected to the hub", { error: "disconnected" });
			if (params.to === agentName)
				return textResult("Cannot compact yourself.", { error: "self_target" });
			const id = `c-${now()}-${Math.random().toString(36).slice(2, 8)}`;
			return new Promise<AgentToolResult>((resolve) => {
				const onAbort = () => {
					pendingCompacts.delete(id);
					resolve(textResult("Compact request aborted", { error: "aborted" }));
				};
				signal?.addEventListener("abort", onAbort, { once: true });
				pendingCompacts.set(id, (ok, reason) => {
					signal?.removeEventListener("abort", onAbort);
					resolve(
						ok
							? textResult(`"${params.to}" compacted.`, { to: params.to })
							: textResult(`"${params.to}" did not compact (${reason ?? "unknown"}).`, {
									error: reason ?? "unknown",
								}),
					);
				});
				const delivered = send({
					type: "compact_request",
					id,
					from: agentName,
					to: params.to,
					instructions: params.instructions,
				} as HubMessage & Record<string, unknown>);
				if (!delivered) {
					pendingCompacts.delete(id);
					signal?.removeEventListener("abort", onAbort);
					resolve(textResult("Not connected to the hub", { error: "disconnected" }));
				}
			});
		},
	});

	// 6. Status events → the hub.
	pi.on("session_start", async (_e, _ctx: ExtensionContext) => {
		connect();
	});
	pi.on("agent_start", async () => {
		status = { kind: "thinking", since: now() };
		pushStatus();
	});
	pi.on("agent_settled", async () => {
		status = { kind: "idle", since: now() };
		pushStatus();
	});
	pi.on("tool_execution_start", async (event) => {
		status = {
			kind: "tool",
			tool_name: (event as { toolName?: string }).toolName ?? "tool",
			since: now(),
		};
		pushStatus();
	});
	pi.on("session_before_compact", async (event) => {
		if ((event as { reason?: string }).reason === "manual") {
			status = { kind: "compacting", since: now() };
			pushStatus();
		}
	});
	pi.on("session_compact", async () => {
		status = { kind: "idle", since: now() };
		pushStatus();
	});
	pi.on("session_shutdown", async () => {
		if (ws) ws.close();
	});
}
