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
import { estimateStringTokens } from "./tokens.js";
import { debugLog } from "./debug-log.js";
const COOLDOWN_KEY = (worker, modelKey) => `om.cooldown.${worker}.${modelKey}`;
const modelKeyOf = (ref) => `${ref.provider}/${ref.id}`;
/** Classify a worker failure into a cooldown cause. */
export function classifyCooldownCause(errorMessage) {
    const m = errorMessage.toLowerCase();
    if (/rate.?limit|quota|billing|insufficient.*credit|too many requests|429/.test(m))
        return "rate_limit";
    if (/auth|unauthorized|forbidden|invalid.*key|401|403|config/.test(m))
        return "config";
    if (/econnreset|etimedout|fetch failed|undici|websocket|overloaded|502|503|504|529|try again|capacity|timeout/.test(m))
        return "transient";
    return "unknown";
}
export class OmRuntime {
    deps;
    constructor(deps) {
        this.deps = deps;
    }
    now() {
        return this.deps.now?.() ?? Date.now();
    }
    /** Resolve a worker's model chain to the first non-cooled-down ref, scoped. */
    async resolveWorkerModel(worker) {
        const chain = this.deps.workerModels[worker];
        const candidates = chain.length > 0 ? chain : this.deps.sessionModel ? [this.deps.sessionModel] : [];
        const now = this.now();
        for (const candidate of candidates) {
            const key = COOLDOWN_KEY(worker, modelKeyOf(candidate));
            const cd = await this.deps.storage.get(key);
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
    async recordCooldown(worker, model, errorMessage) {
        const cause = classifyCooldownCause(errorMessage);
        const { config } = this.deps;
        if (config.cooldownMs === 0)
            return; // master kill switch
        const window = cause === "transient" ? config.cooldownTransientMs : config.cooldownMs;
        if (window === 0)
            return; // transient 0 keeps failures in-cycle only
        const key = COOLDOWN_KEY(worker, modelKeyOf(model));
        const until = this.now() + window;
        // A shorter cooldown never cuts an active longer one.
        const existing = await this.deps.storage.get(key);
        if (existing && existing.until > until)
            return;
        await this.deps.storage.set(key, { until, cause });
        debugLog("om.cooldown.set", { worker, model: modelKeyOf(model), cause, until });
    }
    /** Estimated tokens of the delivered conversation tail (for thresholds). */
    estimateTailTokens(entries) {
        let total = 0;
        for (const entry of entries) {
            if (entry.type !== "message")
                continue;
            const msg = entry.message;
            const content = msg?.content;
            if (typeof content === "string")
                total += estimateStringTokens(content);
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
    observerDue(entries) {
        return this.estimateTailTokens(entries) >= this.deps.config.observeAfterTokens;
    }
    /** Whether the reflector/dropper threshold is met. */
    reflectorDue(entries) {
        return this.estimateTailTokens(entries) >= this.deps.config.reflectAfterTokens;
    }
    /**
     * Run one worker turn: resolve a non-cooled-down model, run it, and record a
     * cooldown on failure. Returns the worker's tool-call args, or undefined on
     * failure / no available model. Never throws — a worker failure degrades OM
     * rather than failing the session.
     */
    async runWorkerTurn(worker, prompt, maxOutputTokens, inputs = {}) {
        const model = await this.resolveWorkerModel(worker);
        if (!model) {
            debugLog("om.worker.no_model", { worker });
            return undefined;
        }
        try {
            return await this.deps.runWorker({ worker, model, prompt, maxOutputTokens, ...inputs });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            await this.recordCooldown(worker, model, message);
            debugLog("om.worker.error", { worker, model: modelKeyOf(model), error: message });
            return undefined;
        }
    }
}
