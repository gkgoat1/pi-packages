/**
 * Portable provider-stream — the durable-worker replacement for pi-blackhole's
 * om/provider-stream.ts custom-provider registry bridge.
 *
 * The upstream bridges streamSimple through a Symbol.for() global registry so
 * jiti-loaded consolidation agents can reach custom providers registered by
 * other extensions. The durable worker has NO custom-provider registry (per the
 * approved plan: OM models resolve through the harness's Models registry only),
 * so the bridge collapses to a direct streamSimple wrapper plus a fetch
 * idle-timeout. An explicit `streamFn` injection still wins (host-provided).
 */

import { streamSimple } from "@earendil-works/pi-ai/compat";

export type ProviderFetchOption = { fetch?: typeof fetch };

/**
 * A fetch with a body-idle timeout, or undefined when no timeout is requested.
 * Uses AbortSignal.timeout (available in Node 18+ and workerd).
 */
export function createProviderFetch(
	providerIdleTimeoutMs?: number,
): typeof fetch | undefined {
	if (!providerIdleTimeoutMs || providerIdleTimeoutMs <= 0) return undefined;
	if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function")
		return undefined;
	const base = globalThis.fetch;
	if (typeof base !== "function") return undefined;
	return ((input: RequestInfo | URL, init?: RequestInit) => {
		const timeout = AbortSignal.timeout(providerIdleTimeoutMs);
		// Compose with a caller-provided signal when present.
		const signal = init?.signal
			? AbortSignal.any([init.signal, timeout])
			: timeout;
		return base(input, { ...init, signal });
	}) as typeof fetch;
}

/**
 * Wrap a stream function so a synchronous throw becomes a rejected promise
 * instead — pi's agent loop is fire-and-forget, and a sync throw would hang an
 * open event stream. Failures arrive as an error stream the completion check
 * classifies like any provider error.
 */
export function neverThrow<T extends (...args: any[]) => any>(
	fn: T,
): (...args: Parameters<T>) => Promise<ReturnType<T>> {
	return (...args: Parameters<T>) => {
		try {
			return Promise.resolve(fn(...args));
		} catch (error) {
			return Promise.reject(error);
		}
	};
}

/**
 * The default stream function: pi-ai's streamSimple, direct (no registry
 * bridge). The host's Models registry already resolved the model, so this is
 * the standard stream for a registry model.
 */
export function defaultStreamFn(): typeof streamSimple {
	return streamSimple;
}
