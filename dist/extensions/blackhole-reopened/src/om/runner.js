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
import { runObserver } from "./agents/observer/agent.js";
import { runReflector } from "./agents/reflector/agent.js";
import { runDropper } from "./agents/dropper/agent.js";
import { debugLog } from "./debug-log.js";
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
export function createOmWorkerRunner(models, getContext) {
    return async (args) => {
        const model = models.getModel(args.model.provider, args.model.id);
        if (!model) {
            debugLog("om.runner.no_model", { worker: args.worker, model: `${args.model.provider}/${args.model.id}` });
            throw new Error(`OM worker model not in the registry: ${args.model.provider}/${args.model.id}`);
        }
        const auth = await models.getAuth(model);
        if (!auth) {
            throw new Error(`OM worker model has no resolved auth: ${args.model.provider}/${args.model.id}`);
        }
        // The auth material: an api key for key-based providers; OAuth flows hand
        // the stream fn a token via env/headers instead.
        const authRecord = auth.auth;
        const apiKey = authRecord.apiKey ?? authRecord.token ?? "";
        const headers = authRecord.headers;
        // The stream fn routes through the harness's Models registry — the model
        // + auth are already resolved, so this just streams the resolved model.
        const streamFn = (m, context, options) => models.streamSimple(m, context, options);
        const ctx = await getContext(args.worker);
        if (args.worker === "observer") {
            const result = await runObserver({
                model,
                apiKey,
                headers,
                priorReflections: ctx.priorReflectionLines,
                priorObservations: ctx.priorObservationLines,
                priorObservationIds: ctx.priorObservationIds,
                chunk: args.prompt,
                allowedSourceEntryIds: args.allowedSourceEntryIds ?? [],
                sourceEntryTimestamps: args.sourceEntryTimestamps,
                maxOutputTokens: args.maxOutputTokens,
                streamFn,
            });
            return result;
        }
        if (args.worker === "reflector") {
            const result = await runReflector({
                model,
                apiKey,
                headers,
                reflections: ctx.reflections,
                observations: ctx.observations,
                maxOutputTokens: args.maxOutputTokens,
                streamFn,
            });
            return result;
        }
        // dropper
        const dropped = await runDropper({
            model,
            apiKey,
            headers,
            reflections: ctx.reflections,
            observations: ctx.observations,
            budgetTokens: ctx.dropperBudgetTokens ?? 10_000,
            maxOutputTokens: args.maxOutputTokens,
            streamFn,
        });
        return dropped;
    };
}
