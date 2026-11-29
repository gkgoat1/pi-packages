/**
 * Pending OM state — TYPES ONLY (workerd-safe).
 *
 * pi-blackhole@0.5.19's pending.ts persists manual-mode buffered observations/
 * reflections/drops to ~/.pi/agent via node:fs. The durable worker stores the
 * projection + cursor as the read model in DO storage (per the approved plan),
 * so the node:fs persistence functions are NOT ported — only the shared types
 * the ledger (progress.ts) consumes. Manual `/blackhole flush` is a local-Pi
 * mode, not the durable-worker path.
 */
export {};
