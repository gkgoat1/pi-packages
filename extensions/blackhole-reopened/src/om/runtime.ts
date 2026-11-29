/**
 * OM runtime — model-runner seam, cooldowns, and the consolidation engine.
 *
 * The OM workers (observer/reflector/dropper) call models through the harness's
 * Models registry — never a separate provider registry (per the approved plan).
 * The durable host injects `runWorker`, which resolves the worker's model
 * through the OPTIONAL `resolveModel` scope hook and runs the agent turn.
 *
 * Cooldowns persist per-cause in the injected OmStorage (rate-limit/config get
 * the long window; transient network/5xx get the short window), and the workers
 * fire only above the configured token thresholds.
 */

import type { OmConfig, OmModelRef } from "./config.js";
import type { OmStorage } from "./storage.js";
import type { Entry } from "./ledger/types.js";
import { estimateStringTokens } from "./tokens.js";
import { debugLog } from "./debug-log.js";

export type OmWorkerKind = "observer" | "reflector" | "dropper";

/** The model-resolution + execution seam the host injects. The host owns the
 *  model registry and runs the agent loop; the runtime owns thresholds,
 *  cooldowns, and ledger writes. */
export type OmWorkerRunner = (args: OmWorkerRunArgs) => Promise<unknown | undefined>;

/** Inputs for one worker turn. `prompt` is the serialized conversation chunk /
 *  review input; the per-worker fields carry the structured context the agent
 *  needs (prior reflections/observations for citation + supersession). */
export interface OmWorkerRunArgs {
	worker: OmWorkerKind;
	/** The resolved (scope-applied) model ref the host must run. */
	model: OmModelRef;
	/** The serialized prompt for this worker turn (the chunk / review input). */
	prompt: string;
	/** Max output tokens the host may generate. */
	maxOutputTokens: number;
	/** Prior reflections (rendered), for the reflector/observer preamble. */
	priorReflections?: string[];
	/** Prior observations (rendered), for the observer/dropper preamble. */
	priorObservations?: string[];
	/** Ids valid as supersedes targets (the rendered priorObservationIds). */
	priorObservationIds?: string[];
	/** Source entry ids the observer may cite. */
	allowedSourceEntryIds?: string[];
	/** Source entry id -> display timestamp, for observation timestamps. */
	sourceEntryTimestamps?: Record<string, string>;
}

/**
 * Optional scope hook (review point 4): the gkgoat-worker glue passes
 * `scopeModel` through here so OIDC workloads get scoped OM calls. A host that
 * omits it gets UNSCOPED OM calls — flagged in the durable.ts options docs.
 * Must never raise the requested model's privilege; returns the scoped ref.
 */
export type OmResolveModel = (requested: OmModelRef) => OmModelRef;

export interface OmRuntimeDeps {
	storage: OmStorage;
	config: OmConfig;
	/** Resolve a worker's requested model ref to the (scoped) ref to run. */
	resolveModel?: OmResolveModel;
	/** Run one worker turn. */
	runWorker: OmWorkerRunner;
	/** Per-worker model chains (primary first). Empty chain = session model. */
	workerModels: {
		observer: OmModelRef[];
		reflector: OmModelRef[];
		dropper: OmModelRef[];
	};
	/** The session's current already-scoped model, used when a worker's chain is empty. */
	sessionModel?: OmModelRef;
	/** Wall-clock now (ms); injectable for tests. */
	now?: () => number;
}

	const COOLDOWN_KEY = (worker: OmWorkerKind, modelKey: string) =>
		`om.cooldown.${worker}.${modelKey}`;
const modelKeyOf = (ref: OmModelRef) => `${ref.provider}/${ref.id}`;

type CooldownCause = "rate_limit" | "transient" | "config" | "unknown";

interface CooldownRecord {
	until: number;
	cause: CooldownCause;
}

/** Classify a worker failure into a cooldown cause. */
export function classifyCooldownCause(errorMessage: string): CooldownCause {
	const m = errorMessage.toLowerCase();
	if (
		/rate.?limit|quota|billing|insufficient.*credit|too many requests|429/.test(m)
	)
		return "rate_limit";
	if (
		/auth|unauthorized|forbidden|invalid.*key|401|403|config/.test(m)
	)
		return "config";
	if (
		/econnreset|etimedout|fetch failed|undici|websocket|overloaded|502|503|504|529|try again|capacity|timeout/.test(
			m,
		)
	)
		return "transient";
	return "unknown";
}

export class OmRuntime {
	constructor(private readonly deps: OmRuntimeDeps) {}

	private now(): number {
		return this.deps.now?.() ?? Date.now();
	}

	/** Resolve a worker's model chain to the first non-cooled-down ref, scoped. */
	private async resolveWorkerModel(worker: OmWorkerKind): Promise<OmModelRef | undefined> {
		const chain = this.deps.workerModels[worker];
		const candidates = chain.length > 0 ? chain : this.deps.sessionModel ? [this.deps.sessionModel] : [];
		const now = this.now();
		for (const candidate of candidates) {
			const key = COOLDOWN_KEY(worker, modelKeyOf(candidate));
			const cd = await this.deps.storage.get<CooldownRecord>(key);
			if (cd && cd.until > now) {
				debugLog("om.cooldown.skip", { worker, model: modelKeyOf(candidate), until: cd.until });
				continue;
			}
			// Scope hook (review point 4): the worker's chosen model passes through
			// the host's scopeModel so OIDC workloads are bounded.
			return this.deps.resolveModel ? this.deps.resolveModel(candidate) : candidate;
		}
		return undefined;
	}

	/** Record a cooldown for a worker+model after a classified failure. */
	private async recordCooldown(
		worker: OmWorkerKind,
		model: OmModelRef,
		errorMessage: string,
	): Promise<void> {
		const cause = classifyCooldownCause(errorMessage);
		const { config } = this.deps;
		if (config.cooldownMs === 0) return; // master kill switch
		const window =
			cause === "transient" ? config.cooldownTransientMs : config.cooldownMs;
		if (window === 0) return; // transient 0 keeps failures in-cycle only
		const key = COOLDOWN_KEY(worker, modelKeyOf(model));
		const until = this.now() + window;
		// A shorter cooldown never cuts an active longer one.
		const existing = await this.deps.storage.get<CooldownRecord>(key);
		if (existing && existing.until > until) return;
		await this.deps.storage.set(key, { until, cause } satisfies CooldownRecord);
		debugLog("om.cooldown.set", { worker, model: modelKeyOf(model), cause, until });
	}

	/** Estimated tokens of the delivered conversation tail (for thresholds). */
	estimateTailTokens(entries: Entry[]): number {
		let total = 0;
		for (const entry of entries) {
			if (entry.type !== "message") continue;
			const msg = entry.message as { content?: unknown } | undefined;
			const content = msg?.content;
			if (typeof content === "string") total += estimateStringTokens(content);
			else if (Array.isArray(content)) {
				for (const block of content) {
					if (block?.type === "text" && typeof block.text === "string")
						total += estimateStringTokens(block.text);
				}
			}
		}
		return total;
	}

	/** Whether the observer threshold is met (review point 6: no call below threshold). */
	observerDue(entries: Entry[]): boolean {
		return this.estimateTailTokens(entries) >= this.deps.config.observeAfterTokens;
	}

	/** Whether the reflector/dropper threshold is met. */
	reflectorDue(entries: Entry[]): boolean {
		return this.estimateTailTokens(entries) >= this.deps.config.reflectAfterTokens;
	}

	/**
	 * Run one worker turn: resolve a non-cooled-down model, run it, and record a
	 * cooldown on failure. Returns the worker's tool-call args, or undefined on
	 * failure / no available model. Never throws — a worker failure degrades OM
	 * rather than failing the session.
	 */
	async runWorkerTurn(
		worker: OmWorkerKind,
		prompt: string,
		maxOutputTokens: number,
		inputs: Partial<Omit<OmWorkerRunArgs, "worker" | "model" | "prompt" | "maxOutputTokens">> = {},
	): Promise<unknown | undefined> {
		const model = await this.resolveWorkerModel(worker);
		if (!model) {
			debugLog("om.worker.no_model", { worker });
			return undefined;
		}
		try {
			return await this.deps.runWorker({ worker, model, prompt, maxOutputTokens, ...inputs });
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			await this.recordCooldown(worker, model, message);
			debugLog("om.worker.error", { worker, model: modelKeyOf(model), error: message });
			return undefined;
		}
	}
}
