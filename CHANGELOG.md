# Changelog

## 0.4.0 — unreleased (reusing the unpublished in-dev version; 0.4.0 was never published to npm)

Pi 1.7 host line migration (see docs/pi-1.7-migration-audit.md).

- **Breaking (host-driven)**: `@earendil-works/*` devDeps bumped 1.4.0 → 1.7.0;
  `Type` now imported from `typebox` (pi-ai dropped its re-export); `Context`
  imported from `@earendil-works/chord/context`; pi-durable env `WatchChange`
  renamed to the discriminated `FileChange` union. No semantic changes; all
  durable/extension surfaces survived unchanged.
- dist/ rebuilt under the rolldown + zshy layout (durable libraries now emit to
  `dist/extensions/<name>/` with `.d.ts`).
- **Blackhole Reopened** (`./dist/blackhole-reopened` local extension +
  `./blackhole-reopened/durable` library subpath): dual-mode port of
  pi-blackhole 0.5.19 (k0valik/pi-blackhole) — deterministic (zero-model-call)
  structural compaction plus observational memory (Observer/Reflector/Dropper
  workers, reflection-pool priority tiers, per-cause cooldowns). One codebase,
  two entrypoints: local `session_before_compact` for the Pi host and
  `CompactionHooks.beforeCompact` for pi-durable harnesses. Fail-open: any
  error or a manual `compact()` with instructions defers to the stock LLM
  summarizer. Durable hosts: OM models resolve from the harness registry only;
  pass `resolveModel` to scope billed OM calls (omitting it = unscoped).
  Local host: **disabled by default** — set `PI_BLACKHOLE_REOPENED=true` to
  enable.
- **Question Tool** (`./dist/question-tool` local extension +
  `./question-tool/durable` library subpath): `ask_human` as a native harness
  tool — the gkqa fold. Replaces the `gkqa-ask` binary + its second OIDC
  question grant: the tool rides the agent's own session / `agent:cloud`
  grant. Dual-mode: the local host blocks on a fail-soft abort-aware bounded
  poll; a pi-durable host PARKS via `ToolPark` (sleep + a per-batch
  `AnswerReceived` signal + checkpoint) so an evicted DO resumes the ask
  instead of losing it, and an unanswered-forever ask degrades to a tool
  error on its deadline rather than orphaning a parked task. Also ships the
  `present` tool (presentations stay a tool via an injected transport seam).
  Local host: **disabled by default** — set `PI_QUESTION_TOOL=true` to enable.

## 0.4.0 — 2026-10-27

pi-durable support across the package, plus the new durable-only env relay.

- **Durable entrypoints** for every extension, exported as library subpaths
  for pi-durable `Harness` registries (not Pi extensions; all opt-in):
  - `file-guard/durable`: `ToolTask` guard hooks with fail-closed blocking and
    a host `approve` hook; runtime-agnostic; view mode via `onView` sink.
  - `workers/durable`: native redesign — workers as durable conversations
    owned by background anchor tasks, background reporter tasks with
    requestId idempotency, restart-safe; same strict caller-model routing
    policy (maxDepth/maxWorkers/maxPerLineage).
  - `thinking-compression/durable`: `beforeRequest` rewriting of compressible
    thinking blocks via the harness's own `Models` (durable entries are
    immutable), with a process-lifetime content-hash cache.
  - `gondolin/durable`: `GondolinExecutionEnv` — a full durable
    `ExecutionEnv` over a live Gondolin VM — plus the sandbox prompt section.
  - `radare2/durable`: one-shot `r2_*` tools through the conversation's
    environment (`api.env`), so analysis runs local, in-VM, or relayed.
  - `tool-output-limit/durable`: `wrapTool` overrides of durable bash/read
    output limits.
- **Env Relay** (`env-relay`, `env-relay/node` subpaths): durable-only
  `ExecutionEnv` relay — `RelayedExecutionEnv` (Workers-safe client),
  `serveEnvRelay` (dev-box server with token auth, root jail, read-only
  mode), `FallbackExecutionEnv` (circuit breaker with half-open probing and
  namespace-honest id switching), WebSocket and in-memory transports. A
  Cloudflare Worker + Durable Object host example lives in
  `examples/env-relay-worker/`.
- **Toolchain: esbuild removed.** Extension bundles (`dist/<name>/index.js`)
  are now built with **rolldown**; the published libraries (all
  `*/durable` subpaths and `env-relay`/`env-relay/node`) are built with
  **zshy** — unbundled, typechecked `tsc` output with per-file `.d.ts`.
  Public exports subpaths are unchanged; the durable libraries' internal
  targets moved from `dist/<name>/durable.js` to
  `dist/extensions/<name>/durable.js` (zshy preserves repo-root-relative
  source structure), and `env-relay` subpaths now expose `types`
  conditions. `tsconfig.dts.json` is gone — zshy owns declaration emission.

## 0.3.0 — 2026-10-26

- Upgraded the host packages to Pi **1.4.0** (`pi-coding-agent`, `pi-ai`,
  `pi-tui`); they are now pinned `^1.4.0` devDependencies so builds are
  reproducible, and remain `*` peers for installs.
- Verified the Pi 1.2.0 `before_agent_start` event union (`messageType`
  `"user" | "custom"`) against File Guard and Gondolin; a regression test
  covers both variants.
- Completed the MCP purge: removed `docs/mcp-migration.md`,
  `examples/mcp.json.example`, `test/mcp-builtin.test.mjs`, and
  `fixtures/fake-mcp-server.mjs`. MCP is Pi's built-in feature; the purge-guard
  tests remain so the bundled client can never return.

## 0.2.0 — 2026-10-12

Breaking release. See `docs/mcp-migration.md` for the MCP migration.

- **Removed** the bundled `mcp-client` extension; use Pi's built-in MCP
  (`mcp.json`, `/mcp`, `pi mcp`). The custom in-VM MCP transport is retired.
- **Workers**: workers pin a stable Pi session path and can be replied to or
  resumed after finishing or erroring via `workers_reply`, extended
  `workers_steer`, and `/workers reply|steer|resume` — same worker id, same
  transcript, no transcript edits.
- **Workers**: supported RPC extension UI (dialogs, notifications, status,
  widgets, title, editor text) passes through from any worker depth with
  id-matched answers and cancellation at shutdown.
- **Workers**: `/workers dashboard` opens a live TUI screen for the worker
  tree with reply/steer/resume/abort/answer actions.
- Upgraded to Pi 1.1 host packages (Node >= 22.19.0).
- Renamed the package to `@gkgo/pi-packages` for scoped publishing.
