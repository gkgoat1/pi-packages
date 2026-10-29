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

/** The minimal KV surface the token store needs (satisfied by DurableObjectStorage). */
export interface KVStorage {
	get<T>(key: string): Promise<T | undefined>;
	put(key: string, value: unknown): Promise<void>;
	list<T>(options: { prefix: string }): Promise<Map<string, T>>;
}

export interface EnvTokenMeta {
	tokenId: string;
	envId: string;
	readOnly: boolean;
	jailRoot?: string;
	createdAt: number;
	revokedAt?: number;
}

interface EnvTokenRecord extends EnvTokenMeta {
	/** SHA-256 hex of the full bearer token; the token itself is never stored. */
	hash: string;
}

function base64url(bytes: ArrayBuffer | Uint8Array): string {
	const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	let binary = "";
	for (const byte of view) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function storageKey(tokenId: string): string {
	return `envtoken:${tokenId}`;
}

/** Mint one scoped env token. Returns the token exactly once; only its hash
 *  and metadata persist. */
export async function mintEnvToken(
	storage: KVStorage,
	options: { envId: string; readOnly?: boolean; jailRoot?: string },
): Promise<{ tokenId: string; token: string }> {
	const tokenId = base64url(crypto.getRandomValues(new Uint8Array(12)));
	const secret = base64url(crypto.getRandomValues(new Uint8Array(24)));
	const token = `${TOKEN_PREFIX}.${tokenId}.${secret}`;
	const record: EnvTokenRecord = {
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
export async function revokeEnvToken(storage: KVStorage, tokenId: string): Promise<boolean> {
	const record = await storage.get<EnvTokenRecord>(storageKey(tokenId));
	if (!record || record.revokedAt !== undefined) return false;
	await storage.put(storageKey(tokenId), { ...record, revokedAt: Date.now() });
	return true;
}

/** Metadata for every minted token (hashes are stored but never listed). */
export async function listEnvTokens(storage: KVStorage): Promise<EnvTokenMeta[]> {
	const entries = await storage.list<EnvTokenRecord>({ prefix: "envtoken:" });
	return [...entries.values()].map(({ hash: _hash, ...meta }) => meta);
}

/** Verify a presented bearer token against the store. Returns the live
 *  record's metadata on success (revocation checked), undefined otherwise —
 *  never throws on malformed input. */
export async function verifyEnvToken(storage: KVStorage, token: string): Promise<EnvTokenMeta | undefined> {
	const parts = token.split(".");
	if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) return undefined;
	const tokenId = parts[1]!;
	if (!/^[A-Za-z0-9_-]{8,32}$/.test(tokenId)) return undefined;
	const record = await storage.get<EnvTokenRecord>(storageKey(tokenId));
	if (!record || record.revokedAt !== undefined) return undefined;
	const presented = await sha256hex(token);
	if (!HEX_64.test(presented) || presented !== record.hash) return undefined;
	const { hash: _hash, ...meta } = record;
	return meta;
}
