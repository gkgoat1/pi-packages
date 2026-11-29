/**
 * Reflector tool schema, factored out of agent.ts so the consolidation stage
 * can measure the exact serialized schema as part of the worker prompt budget
 * (src/om/prompt-budget.ts) without importing the agent loop. Single source
 * of truth: the agent builds its tool from these same objects.
 */
import { Type } from "typebox";
import type { Static } from "typebox";
export declare const RecordReflectionsSchema: Type.TObject<{
    reflections: Type.TArray<Type.TObject<{
        content: Type.TString;
        supportingObservationIds: Type.TArray<Type.TString>;
        relevance: Type.TOptional<Type.TUnion<[Type.TLiteral<"low">, Type.TLiteral<"medium">, Type.TLiteral<"high">, Type.TLiteral<"critical">]>>;
    }>>;
    complete: Type.TOptional<Type.TBoolean>;
}>;
export declare const RecordReflectionsWithSupersedesSchema: Type.TObject<{
    reflections: Type.TArray<Type.TObject<{
        supersedes: Type.TOptional<Type.TArray<Type.TString>>;
        content: Type.TString;
        supportingObservationIds: Type.TArray<Type.TString>;
        relevance: Type.TOptional<Type.TUnion<[Type.TLiteral<"low">, Type.TLiteral<"medium">, Type.TLiteral<"high">, Type.TLiteral<"critical">]>>;
    }>>;
    complete: Type.TOptional<Type.TBoolean>;
}>;
export type RecordReflectionsArgs = Static<typeof RecordReflectionsWithSupersedesSchema>;
