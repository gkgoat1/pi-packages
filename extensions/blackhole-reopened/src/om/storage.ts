/**
 * Injected storage interface for the OM ledger.
 *
 * The durable worker (workerd) has no filesystem. The OM ledger, pending
 * cursors, and per-cause cooldowns persist through this interface — the
 * worker backs it with the CloudAgent DO's transactional storage (per the
 * approved plan: projection + cursor as the read model, folded events pruned,
 * per-cause cooldowns as more keys of the same shape). The local Pi extension
 * backs it with ~/.pi/agent files. Implementations are per-conversation.
 */

export interface OmStorage {
	/** Read a JSON value by key, or undefined when absent. */
	get<T>(key: string): Promise<T | undefined>;
	/** Persist a value under key. */
	set(key: string, value: unknown): Promise<void>;
	/** Remove a key. */
	delete(key: string): Promise<void>;
	/** Approximate total stored bytes (for the byte backstop). */
	approxBytes?(): Promise<number>;
}

/** In-memory storage for tests and the local extension's ephemeral session scope. */
export function createMemoryStorage(): OmStorage {
	const map = new Map<string, unknown>();
	return {
		async get<T>(key: string): Promise<T | undefined> {
			return map.get(key) as T | undefined;
		},
		async set(key: string, value: unknown): Promise<void> {
			map.set(key, value);
		},
		async delete(key: string): Promise<void> {
			map.delete(key);
		},
		async approxBytes(): Promise<number> {
			let total = 0;
			for (const [k, v] of map) total += k.length + JSON.stringify(v).length;
			return total;
		},
	};
}
