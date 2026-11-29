/**
 * Observer tool schema, factored out of agent.ts so the consolidation stage
 * can measure the exact serialized schema as part of the worker prompt budget
 * (src/om/prompt-budget.ts) without importing the agent loop. Single source
 * of truth: the agent builds its tool from these same objects.
 */
import { Type } from "typebox";
import type { Static } from "typebox";
export declare const RelevanceSchema: Type.TUnion<[Type.TLiteral<"low">, Type.TLiteral<"medium">, Type.TLiteral<"high">, Type.TLiteral<"critical">]>;
export declare const OBSERVATION_TIMESTAMP_PATTERN = "^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}$";
export declare const RecordObservationsSchema: Type.TObject<{
    observations: Type.TArray<Type.TObject<{
        content: Type.TString;
        relevance: Type.TUnion<[Type.TLiteral<"low">, Type.TLiteral<"medium">, Type.TLiteral<"high">, Type.TLiteral<"critical">]>;
        sourceEntryIds: Type.TArray<Type.TString>;
        supersedes: Type.TOptional<Type.TArray<Type.TString>>;
    }>>;
    complete: Type.TOptional<Type.TBoolean>;
}>;
export type RecordObservationsArgs = Static<typeof RecordObservationsSchema>;
