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
/** In-memory storage for tests and the local extension's ephemeral session scope. */
export function createMemoryStorage() {
    const map = new Map();
    return {
        async get(key) {
            return map.get(key);
        },
        async set(key, value) {
            map.set(key, value);
        },
        async delete(key) {
            map.delete(key);
        },
        async approxBytes() {
            let total = 0;
            for (const [k, v] of map)
                total += k.length + JSON.stringify(v).length;
            return total;
        },
    };
}
