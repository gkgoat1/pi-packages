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
import type { OM_OBSERVATIONS_COVERAGE } from "./ledger/types.js";
export interface PendingObservation {
    coversUpToId: string;
    data: unknown;
    /** Coverage-only empty close, flushed with this custom type. */
    customType?: typeof OM_OBSERVATIONS_COVERAGE;
}
export interface PendingReflection {
    coversUpToId: string;
    data: unknown;
}
export interface PendingDropped {
    coversUpToId: string;
    data: unknown;
}
/** Coverage-inert kept facts buffered in manual mode (no honest coverage point). */
export interface PendingUnanchored {
    data: unknown;
}
export interface PendingOMState {
    observation?: PendingObservation;
    reflection?: PendingReflection;
    dropped?: PendingDropped;
    observationBatches?: PendingObservation[];
    reflectionBatches?: PendingReflection[];
    droppedBatches?: PendingDropped[];
    unanchoredBatches?: PendingUnanchored[];
    cursors?: {
        observer?: {
            entryId: string;
            state: string;
        };
        reflector?: {
            entryId: string;
            state: string;
        };
        dropper?: {
            entryId: string;
            state: string;
            activePoolSignature?: string;
        };
    };
}
