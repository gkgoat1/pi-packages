/**
 * Dropper tool schema, factored out of agent.ts so the consolidation stage
 * can measure the exact serialized schema as part of the worker prompt budget
 * (src/om/prompt-budget.ts) without importing the agent loop. Single source
 * of truth: the agent builds its tool from these same objects.
 */
import { Type } from "typebox";
import type { Static } from "typebox";
export declare const DropObservationsSchema: Type.TObject<{
    ids: Type.TArray<Type.TString>;
    reason: Type.TOptional<Type.TString>;
}>;
export type DropObservationsArgs = Static<typeof DropObservationsSchema>;
