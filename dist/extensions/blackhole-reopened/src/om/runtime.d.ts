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
type CooldownCause = "rate_limit" | "transient" | "config" | "unknown";
/** Classify a worker failure into a cooldown cause. */
export declare function classifyCooldownCause(errorMessage: string): CooldownCause;
export declare class OmRuntime {
    private readonly deps;
    constructor(deps: OmRuntimeDeps);
    private now;
    /** Resolve a worker's model chain to the first non-cooled-down ref, scoped. */
    private resolveWorkerModel;
    /** Record a cooldown for a worker+model after a classified failure. */
    private recordCooldown;
    /** Estimated tokens of the delivered conversation tail (for thresholds). */
    estimateTailTokens(entries: Entry[]): number;
    /** Whether the observer threshold is met (review point 6: no call below threshold). */
    observerDue(entries: Entry[]): boolean;
    /** Whether the reflector/dropper threshold is met. */
    reflectorDue(entries: Entry[]): boolean;
    /**
     * Run one worker turn: resolve a non-cooled-down model, run it, and record a
     * cooldown on failure. Returns the worker's tool-call args, or undefined on
     * failure / no available model. Never throws — a worker failure degrades OM
     * rather than failing the session.
     */
    runWorkerTurn(worker: OmWorkerKind, prompt: string, maxOutputTokens: number, inputs?: Partial<Omit<OmWorkerRunArgs, "worker" | "model" | "prompt" | "maxOutputTokens">>): Promise<unknown | undefined>;
}
export {};
