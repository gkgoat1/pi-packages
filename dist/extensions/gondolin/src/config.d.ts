/**
 * Configuration loading for the Gondolin sandbox extension.
 *
 * Authority model — who may set what (later layers win within their authority):
 *
 *   defaults → global file → repo file → environment
 *
 * - global (`~/.pi/agent/gondolin.json`): the user's machine-wide policy and
 *   the *ceiling* for every capability — which host folders may be mounted
 *   (and at what maximum access), which credentials exist, egress allowlists.
 * - repo (`.pi/gondolin.json`): trusted projects may override the whole
 *   surface *except mounts*: every repo — trusted or not — can only restrict
 *   mounts below the global ceiling (drop a mount, or downgrade rw → ro).
 *   Untrusted repos can additionally only restrict everything else: disable
 *   the HTTP proxy, narrow host allowlists / env passthrough / credential
 *   hosts. Nothing an untrusted repo writes can grant capability, because
 *   the agent itself can write that file.
 * - environment: `PI_GONDOLIN_ENABLED=force` / `dangerously-force-disable`
 *   and `PI_GONDOLIN_CONFIG` (JSON) are honored unconditionally — the user
 *   typed them when launching Pi, and a malicious agent cannot change the
 *   environment of the already-running process without being detected.
 *
 * Mounts: the host workspace is always mounted read-write at
 * `guestWorkspace`. Extra host folders come from the `mounts` config key
 * (`"<host path>": "ro" | "rw" | { "access": ..., "guestPath": ... }`,
 * `~` expanded, `"skills"` aliases the global skills directories). When no
 * config mentions `mounts`, the default is the global skills directories
 * (`~/.agents/skills` and `~/.pi/agent/skills`) mounted read-only and
 * nothing else.
 */
import { type ExtensionContext } from "@earendil-works/pi-coding-agent";
/** A credential the proxy may inflate. `envVar` reads the value from the host env. */
export interface SecretSpec {
    /** Host patterns this credential may be sent to (inflation only happens here). */
    hosts: string[];
    /** Host env var holding the real value. Defaults to the secret's key name. */
    envVar?: string;
}
export interface HttpProxyConfig {
    /** When false, no HTTP hooks run and the guest sees no stubs. */
    enabled: boolean;
    /** Auto-discover well-known API-key env vars present in the host env. */
    discoverKnownSecrets: boolean;
    /** Extra credentials keyed by guest env var name. */
    secrets: Record<string, SecretSpec>;
}
/** An extra host folder mounted into the guest (besides the workspace). */
export interface MountConfig {
    /** Absolute host path. */
    hostPath: string;
    /** Mount access. `ro` blocks every mutating operation with `EROFS`. */
    access: "ro" | "rw";
    /** Absolute guest path the host folder appears at. */
    guestPath: string;
}
export interface GondolinConfig {
    /** Explicit opt-in: installed package extensions start disabled. */
    enabled: boolean;
    /** QEMU acceleration backend. Defaults to "tcg" (software emulation, nested-VM safe). */
    accel: string;
    /** Guest mount point for the host working directory. */
    guestWorkspace: string;
    /** VM memory (qemu syntax). Omitted uses gondolin's default ("1G"). */
    memory?: string;
    /** VM cpu count. Omitted uses gondolin's default. */
    cpus?: number;
    /** Guest image selector (e.g. "alpine-base:latest") or directory. */
    image?: string;
    /** Guest readiness timeout in ms. Omitted uses gondolin's default. */
    startTimeoutMs?: number;
    /** Outbound host allowlist. Omitted = allow all; [] = deny all. */
    allowedHosts?: string[];
    /** Host env var names copied into the guest after secret scrubbing. */
    envPassthrough: string[];
    /** HTTP proxy + credential stub configuration. */
    httpProxy: HttpProxyConfig;
    /**
     * Extra host mounts, already restricted to the global ceiling. The
     * workspace itself is not listed here (it is always mounted read-write
     * at `guestWorkspace`).
     */
    mounts: MountConfig[];
}
/**
 * A partially-specified config as written by one authority. Only explicitly
 * set fields influence the layer; absence means "no opinion".
 */
export interface ConfigLayer {
    enabled?: boolean;
    accel?: string;
    guestWorkspace?: string;
    memory?: string;
    cpus?: number;
    image?: string;
    startTimeoutMs?: number;
    allowedHosts?: string[];
    envPassthrough?: string[];
    httpProxy?: {
        enabled?: boolean;
        discoverKnownSecrets?: boolean;
        /** `null` values are explicit removals (`{ "hosts": [] }`). */
        secrets?: Record<string, SecretSpec | null>;
    };
    /** Normalized mount requests; unmentioned ceiling mounts are dropped. */
    mounts?: MountConfig[];
    /** Whether the source spelled out a `mounts` key at all. */
    mountsExplicit?: boolean;
}
/**
 * Host directories treated as global skills, in ceiling order. The standard
 * cross-agent `~/.agents/skills` and the Pi-specific `~/.pi/agent/skills`
 * are both mounted by default, so skills installed by either convention are
 * visible in the sandbox.
 */
export declare function skillsHostPaths(home?: string): string[];
/**
 * Default guest mirror for a skills host dir: the host layout under the home
 * directory is replayed under the guest `HOME` (`/root`), so `$HOME`-relative
 * skill paths resolve naturally. Returns undefined for non-skills host paths.
 */
export declare function defaultSkillsGuestPath(hostPath: string, home?: string): string | undefined;
/** Default mount ceiling: the skills directories read-only, nothing else. */
export declare function defaultMounts(home?: string): MountConfig[];
/** Default config with fresh empty containers (avoids shared mutation). */
export declare function DEFAULTS_PLACEHOLDER(): GondolinConfig;
/**
 * Resolve a mounts-map key to absolute host path(s). `~` is expanded against
 * the home directory; the alias `skills` names both skills directories (the
 * standard `~/.agents/skills` and the Pi-specific `~/.pi/agent/skills`).
 * Returns undefined for keys that are neither absolute nor `~`-relative.
 */
export declare function normalizeHostKey(key: string, home: string): string[] | undefined;
/** Parse raw JSON into a layer of only the explicitly set, well-formed fields. */
export declare function parseLayer(value: unknown): ConfigLayer;
/** Which authority a layer speaks for. */
export type LayerAuthority = "global" | "env" | "trusted" | "untrusted";
/**
 * Restrict a mount ceiling by a repo's requests: only ceiling paths can stay
 * mounted, access can only be downgraded (rw → ro), and requests outside the
 * ceiling (or above it) fall back to the ceiling entry. Omitted mounts drop.
 */
export declare function restrictMounts(ceiling: MountConfig[], requested: MountConfig[] | undefined): MountConfig[];
/**
 * Apply a layer onto a config under the given authority:
 * - `global`/`env`: full override (env replaces the mount ceiling wholesale)
 * - `trusted`: full override except mounts, which only restrict the ceiling
 * - `untrusted`: restrict-only across the whole surface
 */
export declare function applyLayer(base: GondolinConfig, layer: ConfigLayer, authority: LayerAuthority): GondolinConfig;
/** Parse and validate raw JSON as a standalone config. Throws on malformed JSON input. */
export declare function parseConfig(value: unknown): GondolinConfig;
/** Merge two layered configs (trusted-project semantics; `next` wins, mounts restrict-only). */
export declare function mergeConfig(base: GondolinConfig, next: GondolinConfig): GondolinConfig;
/**
 * Read `PI_GONDOLIN_ENABLED` as an enablement override:
 * - `force` (aliases: true/1/yes/on) — force-enable the VM
 * - `dangerously-force-disable` (aliases: false/0/no/off) — disable the VM
 * - unset, empty, or unrecognized — no opinion (file config decides)
 */
export declare function parseEnablementEnv(value: string | undefined): boolean | undefined;
/** Config layer derived from `PI_GONDOLIN_*` environment variables. */
export declare function envLayer(): ConfigLayer;
/** Config derived from `PI_GONDOLIN_*` environment variables (defaults filled). */
export declare function envConfig(): GondolinConfig;
/**
 * Load and layer config: global ceiling ← repo (authority by trust) ← env.
 * The repo file is read even for untrusted projects — its restricting
 * choices are honored, nothing it says can grant capability.
 */
export declare function loadConfig(ctx: Pick<ExtensionContext, "cwd" | "isProjectTrusted">): GondolinConfig;
