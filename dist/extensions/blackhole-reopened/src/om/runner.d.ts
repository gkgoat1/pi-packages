/**
 * OM worker execution bridge — turns the harness's Models registry into the
 * `runWorker` the OmRuntime injects.
 *
 * The OM agents (observer/reflector/dropper) run their own `agentLoop` with an
 * injected `streamFn`; this module resolves the (already scope-applied) model
 * ref through `models.getModel()`, pulls auth via `models.getAuth()`, and
 * builds the `streamFn` over `models.streamSimple()` — so worker calls ride the
 * harness's Models registry (api.models) with NO custom-provider registry (per
 * the approved plan).
 */
import type { Models } from "@earendil-works/pi-ai/models";
import type { OmWorkerRunner, OmWorkerRunArgs } from "./runtime.js";
import type { Observation, Reflection } from "./ledger/types.js";
/** Prior ledger context a worker turn needs, as rendered lines + records. */
export interface OmWorkerContext {
    reflections: Reflection[];
    observations: Observation[];
    /** Rendered prior observations (observer/dropper preamble). */
    priorObservationLines: string[];
    priorObservationIds: string[];
    /** Rendered prior reflections (observer preamble). */
    priorReflectionLines: string[];
    /** The dropper's target budget (observationsPoolTargetTokens). */
    dropperBudgetTokens?: number;
}
/**
 * Build a `runWorker` over the harness's Models registry. Resolves each
 * worker's model via `models.getModel()`, auth via `models.getAuth()`, and runs
 * the agent with an injected `streamFn` over `models.streamSimple()`. Returns
 * undefined when the model is unresolvable or unauthenticated (the runtime
 * records a cooldown for the failure).
 *
 * The per-worker ledger context comes from an ASYNC reader the host supplies
 * (it reads the folded ledger from storage), keeping this runner storage-agnostic.
 */
export declare function createOmWorkerRunner(models: Models, getContext: (worker: OmWorkerRunArgs["worker"]) => Promise<OmWorkerContext>): OmWorkerRunner;
