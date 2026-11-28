/**
 * Scoped env-relay bearer tokens (cloud-agent R-15). Tokens are per-(agent,
 * envId) scoped, minted with readOnly/jail-root options, stored hashed
 * (SHA-256), and revocable. The client receives them out-of-band; they never
 * ride URLs or logs.
 *
 * The storage is typed structurally (a minimal KV get/put/list) so the module
 * is runtime-agnostic — a DurableObjectStorage satisfies it, as does any KV
 * with the same shape.
 */
/** The minimal KV surface the token store needs (satisfied by DurableObjectStorage). */
export interface KVStorage {
    get<T>(key: string): Promise<T | undefined>;
    put(key: string, value: unknown): Promise<void>;
    list<T>(options: {
        prefix: string;
    }): Promise<Map<string, T>>;
}
export interface EnvTokenMeta {
    tokenId: string;
    envId: string;
    readOnly: boolean;
    jailRoot?: string;
    createdAt: number;
    revokedAt?: number;
}
/** Mint one scoped env token. Returns the token exactly once; only its hash
 *  and metadata persist. */
export declare function mintEnvToken(storage: KVStorage, options: {
    envId: string;
    readOnly?: boolean;
    jailRoot?: string;
}): Promise<{
    tokenId: string;
    token: string;
}>;
/** Revoke by token id; false when the id is unknown or already revoked. */
export declare function revokeEnvToken(storage: KVStorage, tokenId: string): Promise<boolean>;
/** Metadata for every minted token (hashes are stored but never listed). */
export declare function listEnvTokens(storage: KVStorage): Promise<EnvTokenMeta[]>;
/** Verify a presented bearer token against the store. Returns the live
 *  record's metadata on success (revocation checked), undefined otherwise —
 *  never throws on malformed input. */
export declare function verifyEnvToken(storage: KVStorage, token: string): Promise<EnvTokenMeta | undefined>;
