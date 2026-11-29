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
import { type Extension, type ToolRegistration } from "@earendil-works/pi-durable";
import { OmRuntime, type OmResolveModel, type OmWorkerRunner } from "./src/om/runtime.js";
import type { OmConfig } from "./src/om/config.js";
import { type OmWorkerModels } from "./src/om/config.js";
import type { OmStorage } from "./src/om/storage.js";
import type { SyncSha256Hex } from "./src/om/ids.js";
import type { CalculateContextTokens, EstimateMessageTokens } from "./src/om/tokens.js";
import type { DebugSink } from "./src/om/debug-log.js";
import { type GitRunner } from "./src/extract/git-status.js";
import type { Models } from "@earendil-works/pi-ai/models";
export interface BlackholeReopenedOptions {
    /** Fail-closed: the extension inert unless enabled === true. */
    enabled?: boolean;
    /** Injected per-conversation OM storage (DO-backed in the worker). */
    storage: OmStorage;
    /** Sync sha256-hex (Node createHash; the worker passes a WebCrypto wrapper). */
    hashId: SyncSha256Hex;
    /** pi-coding-agent token estimators (Node) or equivalents (worker). */
    tokenEstimators: {
        calculateContextTokens: CalculateContextTokens;
        estimateMessageTokens: EstimateMessageTokens;
    };
    /** OM config overrides; merged over OM_DEFAULTS. */
    config?: Partial<OmConfig>;
    /** Per-worker model chains (primary first). Empty = session model. */
    workerModels?: Partial<OmWorkerModels>;
    /** The session's current already-scoped model (fallback when chains are empty). */
    sessionModel?: {
        provider: string;
        id: string;
    };
    /**
     * The harness's Models registry (api.models). When provided, the OM workers
     * execute live via `createOmWorkerRunner` (models resolved through
     * `models.getModel()`, auth via `models.getAuth()`, streamed via
     * `models.streamSimple()`); the `resolveModel` scope hook still bounds them.
     * When omitted, `runWorker` must be supplied or OM workers are inert (the
     * deterministic compaction still works either way).
     */
    models?: Models;
    /**
     * SCOPE HOOK (review point 4): resolve a worker's requested model to the
     * scoped ref to run (the gkgoat-worker glue passes scopeModel through here).
     * Omitting it yields UNSCOPED OM worker calls — see the module docstring.
     */
    resolveModel?: OmResolveModel;
    /** Run one OM worker turn (host-owned model execution). Overrides the
     *  `models`-based runner when both are set. */
    runWorker?: OmWorkerRunner;
    /** Optional git runner (Node: execFileSync; workerd: omit — no git). */
    gitRunner?: GitRunner;
    /** Optional debug sink (worker routes to pi.live/debug). */
    debugSink?: DebugSink;
    /** Working directory for file-reference merging in the summary. */
    cwd?: string;
}
export interface BlackholeReopenedExtension {
    extension: Extension<ToolRegistration>;
    /** The OM runtime (worker turns, thresholds, cooldowns). */
    runtime: OmRuntime;
}
/**
 * Build the pi-blackhole-reopened durable extension. Installs the injected
 * seams (hash, token estimators, git runner, debug sink) as a side effect —
 * call once per host process before use.
 */
export declare function createBlackholeReopenedExtension(options: BlackholeReopenedOptions): BlackholeReopenedExtension;
