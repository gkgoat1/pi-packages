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
const TOKEN_PREFIX = "gkgoat-env";
const HEX_64 = /^[0-9a-f]{64}$/;
function base64url(bytes) {
    const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let binary = "";
    for (const byte of view)
        binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha256hex(text) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function storageKey(tokenId) {
    return `envtoken:${tokenId}`;
}
/** Mint one scoped env token. Returns the token exactly once; only its hash
 *  and metadata persist. */
export async function mintEnvToken(storage, options) {
    const tokenId = base64url(crypto.getRandomValues(new Uint8Array(12)));
    const secret = base64url(crypto.getRandomValues(new Uint8Array(24)));
    const token = `${TOKEN_PREFIX}.${tokenId}.${secret}`;
    const record = {
        tokenId,
        envId: options.envId,
        readOnly: options.readOnly === true,
        ...(options.jailRoot !== undefined ? { jailRoot: options.jailRoot } : {}),
        createdAt: Date.now(),
        hash: await sha256hex(token),
    };
    await storage.put(storageKey(tokenId), record);
    return { tokenId, token };
}
/** Revoke by token id; false when the id is unknown or already revoked. */
export async function revokeEnvToken(storage, tokenId) {
    const record = await storage.get(storageKey(tokenId));
    if (!record || record.revokedAt !== undefined)
        return false;
    await storage.put(storageKey(tokenId), { ...record, revokedAt: Date.now() });
    return true;
}
/** Metadata for every minted token (hashes are stored but never listed). */
export async function listEnvTokens(storage) {
    const entries = await storage.list({ prefix: "envtoken:" });
    return [...entries.values()].map(({ hash: _hash, ...meta }) => meta);
}
/** Verify a presented bearer token against the store. Returns the live
 *  record's metadata on success (revocation checked), undefined otherwise —
 *  never throws on malformed input. */
export async function verifyEnvToken(storage, token) {
    const parts = token.split(".");
    if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX)
        return undefined;
    const tokenId = parts[1];
    if (!/^[A-Za-z0-9_-]{8,32}$/.test(tokenId))
        return undefined;
    const record = await storage.get(storageKey(tokenId));
    if (!record || record.revokedAt !== undefined)
        return undefined;
    const presented = await sha256hex(token);
    if (!HEX_64.test(presented) || presented !== record.hash)
        return undefined;
    const { hash: _hash, ...meta } = record;
    return meta;
}
