/**
 * pi-blackhole-reopened — pi-durable entrypoint.
 *
 * Deterministic compaction + observational memory for the durable worker
 * (workerd), ported from pi-blackhole@0.5.19. Runtime-agnostic: storage,
 * hashing, the git runner, token estimators, and the OM model runner are all
 * injected — the host (gkgoat-worker's CloudAgent DO) wires them.
 *
 * Two capabilities:
 *
 * 1. DETERMINISTIC COMPACTION via the CompactionTask beforeCompact hook:
 *    returns `{ kind: "summary", summary }` from compile() (zero model calls)
 *    for the harness-selected range. FAIL-OPEN: any error, or a manual
 *    compaction carrying `instructions`, returns `{ kind: "decline" }` so the
 *    stock LLM summarizer runs — a blackhole bug must never block a generation
 *    waiting at the compaction threshold (per the approved review).
 *
 * 2. OBSERVATIONAL MEMORY: observer/reflector/dropper run as background turns
 *    through the harness's Models registry (api.models) ONLY — there is no
 *    custom-provider registry. Models are resolved through the OPTIONAL
 *    `resolveModel` scope hook (review point 4).
 *
 * ⚠ SCOPE: a host that omits `resolveModel` gets UNSCOPED OM worker calls. The
 * gkgoat-worker glue passes scopeModel through it so OIDC workloads are bounded
 * (CLOUD_AGENT_SCOPE). Hosts that do not pass resolveModel accept unscoped
 * billed background calls.
 */
import { defineExtension, hook, CompactionTask } from "@earendil-works/pi-durable";
import { compile } from "./src/core/summarize.js";
import { OmRuntime } from "./src/om/runtime.js";
import { OM_DEFAULTS } from "./src/om/config.js";
import { configureHashId } from "./src/om/ids.js";
import { configureTokenEstimators } from "./src/om/tokens.js";
import { configureDebugLog } from "./src/om/debug-log.js";
import { configureGitRunner } from "./src/extract/git-status.js";
import { createOmWorkerRunner } from "./src/om/runner.js";
import { foldLedger } from "./src/om/ledger/fold.js";
import { observationToSummaryLine, reflectionToSummaryLine } from "./src/om/ledger/render-summary.js";
import { GenerationTask } from "@earendil-works/pi-durable";
/**
 * Build the pi-blackhole-reopened durable extension. Installs the injected
 * seams (hash, token estimators, git runner, debug sink) as a side effect —
 * call once per host process before use.
 */
export function createBlackholeReopenedExtension(options) {
    // Install injected seams (fail-closed: inert unless enabled).
    if (!options.enabled) {
        // Still return a runtime so callers can probe thresholds without enabling.
        const runtime = new OmRuntime({
            storage: options.storage,
            config: { ...OM_DEFAULTS, ...options.config },
            workerModels: {
                observer: options.workerModels?.observer ?? [],
                reflector: options.workerModels?.reflector ?? [],
                dropper: options.workerModels?.dropper ?? [],
            },
            sessionModel: options.sessionModel,
            resolveModel: options.resolveModel,
            runWorker: options.runWorker ?? (async () => undefined),
        });
        return { extension: defineExtension({ name: "blackhole-reopened" }), runtime };
    }
    configureHashId(options.hashId);
    configureTokenEstimators(options.tokenEstimators);
    if (options.gitRunner)
        configureGitRunner(options.gitRunner);
    if (options.debugSink)
        configureDebugLog(options.debugSink);
    const config = { ...OM_DEFAULTS, ...options.config };
    // The OM worker runner: an explicit runWorker wins; else the harness's Models
    // registry drives live execution (review: models from api.models only). The
    // ledger context reader folds the stored entries into priors for each turn.
    const getContext = async () => {
        const entries = (await options.storage.get("om.entries")) ?? [];
        const folded = foldLedger(entries);
        return {
            reflections: folded.reflections,
            observations: folded.activeObservations,
            priorObservationLines: folded.activeObservations.map(observationToSummaryLine),
            priorObservationIds: folded.activeObservations.map((o) => o.id),
            priorReflectionLines: folded.reflections.map(reflectionToSummaryLine),
            dropperBudgetTokens: config.observationsPoolTargetTokens,
        };
    };
    const runWorker = options.runWorker ??
        (options.models ? createOmWorkerRunner(options.models, getContext) : (async () => undefined));
    const runtime = new OmRuntime({
        storage: options.storage,
        config,
        workerModels: {
            observer: options.workerModels?.observer ?? [],
            reflector: options.workerModels?.reflector ?? [],
            dropper: options.workerModels?.dropper ?? [],
        },
        sessionModel: options.sessionModel,
        resolveModel: options.resolveModel,
        runWorker,
    });
    const extension = defineExtension({
        name: "blackhole-reopened",
        hooks: [
            hook(CompactionTask, {
                // Deterministic compaction: supply the structural summary for the
                // harness-selected range. FAIL-OPEN on error / manual instructions.
                async beforeCompact(compaction, api, context) {
                    // Manual compact("focus on X") carries instructions the structural
                    // summary cannot honor — decline to the stock LLM path.
                    if (compaction.instructions !== undefined)
                        return { kind: "decline" };
                    try {
                        // Harness-selected range only (no re-cut): flatten the model
                        // messages of the entries being replaced.
                        const messages = [];
                        for (const entry of compaction.entries) {
                            if (entry.model)
                                messages.push(...entry.model);
                        }
                        if (messages.length === 0)
                            return { kind: "decline" };
                        const summary = compile({ messages, cwd: options.cwd });
                        if (!summary || summary.trim().length === 0)
                            return { kind: "decline" };
                        return { kind: "summary", summary };
                    }
                    catch {
                        // A blackhole bug must never block a waiting generation.
                        return { kind: "decline" };
                    }
                },
            }),
            // OM consolidation: after a run settles, if the observer threshold is
            // met, fire an observer turn over the run's new entries (review point 6:
            // no OM call below threshold). Reflect/drop are driven by the same check
            // at the reflector threshold. Failures degrade OM (cooldown recorded),
            // never the session.
            hook(GenerationTask, {
                async afterRun(run, api, context) {
                    try {
                        const page = await api.entries({ minEntryId: run.first, maxEntryId: run.last }, 1000, undefined, context);
                        const entries = page.items.map((r) => ({
                            type: "message",
                            id: String(r.id),
                            message: (r.model ?? [])[0],
                        }));
                        if (!runtime.observerDue(entries))
                            return undefined;
                        // Serialize the tail as the observer chunk (source-addressed).
                        const { serializeSourceAddressedBranchEntries } = await import("./src/om/serialize.js");
                        const chunk = serializeSourceAddressedBranchEntries(entries);
                        const result = await runtime.runWorkerTurn("observer", chunk.text, config.observerChunkMaxTokens, {
                            allowedSourceEntryIds: chunk.sourceEntryIds,
                            sourceEntryTimestamps: chunk.sourceEntryTimestamps,
                        });
                        // Persist the recorded observations to the OM ledger (storage).
                        const observations = result?.observations;
                        if (Array.isArray(observations) && observations.length > 0) {
                            const existing = (await options.storage.get("om.entries")) ?? [];
                            const { buildObservationsRecordedData, OM_OBSERVATIONS_RECORDED } = await import("./src/om/ledger/types.js");
                            const data = buildObservationsRecordedData(observations, chunk.sourceEntryIds[chunk.sourceEntryIds.length - 1] ?? "", chunk.sourceEntryIds[0]);
                            if (data) {
                                existing.push({ type: "custom", id: `om-${Date.now()}`, customType: OM_OBSERVATIONS_RECORDED, data });
                                await options.storage.set("om.entries", existing);
                            }
                        }
                    }
                    catch {
                        // OM consolidation must never fail the session.
                    }
                    return undefined;
                },
            }),
        ],
    });
    return { extension, runtime };
}
