# Pi 1.7 migration audit — pi-packages

Status: **DONE** (branch `migration/pi-1.7`; typecheck clean, 274/274 unit tests,
5/5 `test:pi` bundle-in-Pi tests green at 1.7.0).

Scope (from t-40cd's expanded-scope message): pi-coding-agent / pi-ai /
pi-durable **1.7.0** are out; audit every pi-packages extension for 1.7 survival
and reimplement what breaks. Probe had flagged two known breaks at 1.5.0:
pi-ai removed the typebox `Type` re-export; pi-durable env renamed
`WatchChange`.

## What actually broke (full list — 17 type errors, 3 mechanical causes)

1. **`Type` no longer re-exported from `@earendil-works/pi-ai`** (5 files).
   Fix: `import { Type } from "typebox"` (typebox is already a peerDep `"*"`).
   - `extensions/radare2/durable.ts`, `extensions/cloud-agent/interobject.ts`,
     `extensions/workers/durable.ts` (split off `type AssistantMessage`, which
     pi-ai still exports), `extensions/classifier-hooks/test/integration.test.ts`.
   - Already clean: `extensions/tool-output-limit/src/*`,
     `extensions/radare2/src/tools.ts`, `extensions/hub-pi/index.ts`,
     `extensions/workers/index.ts` already imported from `typebox` directly.

2. **`Context` no longer re-exported from `@earendil-works/chord` root** (9 files).
   Fix: `import type { Context } from "@earendil-works/chord/context"`.
   - All `extensions/*/durable.ts` entrypoints + `env-relay/src/{fallback,relay-env}.ts`.

3. **`WatchChange` renamed to `FileChange` in `@earendil-works/pi-durable/env`**
   (4 files). The shape is unchanged in meaning but now **discriminated**:
   `{kind:"paths",paths}` | `{kind:"overflow"}` | `{kind:"failed",error}`
   (was `{paths}` | `{overflow:true}` | `{error}`).
   - `env-relay/src/{fallback,relay-env,testing}.ts`, `extensions/gondolin/durable.ts`.
   - All four only pass the change through to the host callback — no field
     access — so a pure rename compiles and behaves identically. **Callers that
     pattern-match on the change (hosts consuming `watch()`) must update to the
     discriminated shape** — flagged for gkgoat-worker's relay host.

## What survived unchanged

- All `defineExtension` / `hook(ToolTask, …)` / `section(…)` durable surfaces —
  pi-durable 1.7.0 exports are a superset of the 1.4.0 ones we use
  (`defineExtension`, `defineTool`, `hook`, `hookTask`, `section`, `wrapSection`,
  `wrapTool`, `CompactionTask`/`CompactionHooks.beforeCompact` intact —
  the blackhole-reopened Phase 2 seam still holds at 1.7).
- `ExecutionEnv` interface shape (other than the rename above).
- Extension loading: rolldown bundles with `@earendil-works/*` externals still
  load under the installed Pi host (`test:pi`).
- Gondolin, radare2, file-guard, thinking-compression, tool-output-limit,
  workers, hub-pi, classifier-hooks, context-files, cloud-agent: **no
  reimplementation needed anywhere** — the audit found zero semantic breaks.

## Versioning decision (announced)

`@gkgo/pi-packages@0.4.0` is **not published** on npm (404) and has no other
published channel. Per the versioning policy: **reusing version 0.4.0** for
this migration batch (plus the pending blackhole-reopened extension from
t-40cd) — in-dev changes share one version number. peerDependencies stay `"*"`
so consumers on any 1.x host line resolve.

## Follow-ups

- gkgoat-worker bumps its pi-durable pin `^1.4.0 → ^1.7.0` after this branch
  lands; its relay host must adopt the discriminated `FileChange` shape.
- t-40cd's `extensions/blackhole-reopened` (targeting the 1.4.0 line) should
  rebase onto this branch and re-verify at 1.7.0 (expected: no changes needed —
  its `Type` comes from typebox already).
