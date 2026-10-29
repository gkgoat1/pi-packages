/**
 * Credential discovery and guest-env sanitization for the HTTP proxy.
 *
 * The agent running inside the VM must never see real API keys. Instead we
 * discover credentials present in the host environment, hand the guest opaque
 * *stubs* (placeholders), and let gondolin's HTTP hooks inflate the stubs back
 * into the real values in outbound headers — but only for each credential's
 * allowed hosts. Any request that does not carry a known stub (including one
 * that carries a real, non-stub key) passes through untouched.
 */
import type { GondolinConfig, SecretSpec } from "./config.ts";
export interface DiscoveredSecret {
    /** Guest-visible env var name (the stub is exposed under this name). */
    name: string;
    /** Host env var the real value was read from. */
    envVar: string;
    /** Host patterns this credential may be inflated for. */
    hosts: string[];
    /** Real credential value, held host-side only. */
    value: string;
    /** Guest-visible placeholder substituted into outbound requests. */
    placeholder: string;
}
/**
 * Well-known API-key environment variables and the hosts their credentials are
 * valid for. Used only when `httpProxy.discoverKnownSecrets` is true; values are
 * always read from the host environment, never from config.
 */
export declare const KNOWN_SECRET_HOSTS: Record<string, string[]>;
/** A value worth treating as a credential: non-trivial, whitespace-free, not a sentinel. */
export declare function looksLikeSecretValue(value: unknown): value is string;
export interface RandomSource {
    /** Return `length` hex characters of randomness. */
    hex(length: number): string;
}
/** Default random source backed by `crypto.randomBytes`. */
export declare const cryptoRandomSource: RandomSource;
/**
 * Discover credentials from the host environment and assign each a stub.
 * Returns entries in a stable (catalog-then-config, alphabetical) order.
 */
export declare function discoverSecrets(env: NodeJS.ProcessEnv, config: GondolinConfig, random?: RandomSource): DiscoveredSecret[];
/** Gondolin `secrets` map: real values + stubs, keyed by guest env var name. */
export declare function buildSecretDefinitions(secrets: DiscoveredSecret[]): Record<string, {
    hosts: string[];
    value: string;
    placeholder: string;
}>;
/** Guest env exposing only stubs (never real values). */
export declare function buildStubEnv(secrets: DiscoveredSecret[]): Record<string, string>;
/**
 * Replace every occurrence of a real credential value with its stub. Used on
 * host env that is otherwise passed through to the guest, so an embedded key
 * (e.g. in a URL or `_authToken` config var) is scrubbed before the guest sees it.
 */
export declare function scrubValue(value: string, secrets: DiscoveredSecret[]): string;
/**
 * Build the per-exec guest env from a host env: only `passthrough` names are
 * copied, and each copied value is scrubbed of any discovered credential.
 */
export declare function sanitizeGuestEnv(hostEnv: NodeJS.ProcessEnv | undefined, secrets: DiscoveredSecret[], passthrough: string[]): Record<string, string>;
/** Re-export for config-driven callers. */
export type { SecretSpec };
