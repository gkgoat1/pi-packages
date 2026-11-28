/**
 * Read/write/edit/bash tool operations backed by a live Gondolin VM.
 *
 * Adapted from pi-gondolin: the host working directory is mounted read-write at
 * the guest workspace, and every file or command operation is translated into a
 * guest path / guest exec. Environment handling differs from upstream: the
 * guest never inherits the host environment. It gets a minimal guest base env
 * plus credential *stubs*, and only explicitly configured passthrough names
 * (scrubbed of real credential values).
 */
import { type BashOperations, type EditOperations, type ReadOperations, type WriteOperations } from "@earendil-works/pi-coding-agent";
import type { VM } from "@earendil-works/gondolin";
import type { GondolinConfig } from "./config.js";
import type { DiscoveredSecret } from "./secrets.js";
export declare const GUEST_PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";
export declare function shQuote(value: string): string;
export declare function toGuestPath(localCwd: string, localPath: string, guestWorkspace: string): string;
export interface GuestEnvOptions {
    /** Env passed by pi's bash tool (defaults to the full host env). */
    hostEnv?: NodeJS.ProcessEnv;
    /** Discovered credentials (used to scrub passthrough values). */
    secrets: DiscoveredSecret[];
    /** Host env var names allowed into the guest. */
    passthrough: string[];
}
/** Minimal guest base env; no host values leak in here. */
export declare const GUEST_BASE_ENV: Record<string, string>;
/** Build the env passed to a guest exec. */
export declare function buildGuestEnv(options: GuestEnvOptions): Record<string, string>;
/**
 * The sandbox section appended to the system prompt. Pure over the config,
 * so the wording (including the host↔guest mount mapping the agent needs to
 * resolve skill paths) is unit-testable without a VM.
 */
export declare function buildSandboxPromptAddendum(config: GondolinConfig, localCwd: string): string;
export declare function createGondolinReadOps(vm: VM, localCwd: string, guestWorkspace: string): ReadOperations;
export declare function createGondolinWriteOps(vm: VM, localCwd: string, guestWorkspace: string): WriteOperations;
export declare function createGondolinEditOps(vm: VM, localCwd: string, guestWorkspace: string): EditOperations;
export declare function createGondolinBashOps(vm: VM, localCwd: string, guestWorkspace: string, envOptions: Omit<GuestEnvOptions, "hostEnv">): BashOperations;
