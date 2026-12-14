# Instruction audit

Checkable rules taken from the repo's instruction files (`AGENTS.md` = `CLAUDE.md`, `apps/*/AGENTS.md`,
`apps/web/CLAUDE.md` = its `AGENTS.md`, `packages/*/AGENTS.md`, `evals/**/AGENTS.md`). `deprecated/` is
out of scope. Layering/import boundaries belong to the Abstraction police routine; test conventions to
the Test audit routine. Rule list rebuilt 2026-11-25 after the v1 retirement edits (#2887–#2908, `packages/harness` deleted);
R24 added 2026-11-30; R25–R26 added 2026-12-01; R27 added 2026-12-03; R28 added 2026-12-04; R29–R30 added 2026-12-07.
Checked unchanged 2026-12-08 (`evals/code-quality/AGENTS.md` deleted, `evals/AGENTS.md` trimmed: prose), 2026-12-09, 2026-12-10, 2026-12-11
and 2026-12-14.

## Rules

| #   | Rule                                                                             | Source                                     | Check                                                                              |
| --- | -------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------- |
| R1  | Max 300 lines per file (vendored `ui` files exempt)                              | `AGENTS.md:50`, `packages/ui/AGENTS.md:65` | `wc -l` over tracked `*.ts(x)` minus specs, fixtures, stories, generated, vendored |
| R2  | No `as any`, `@ts-ignore`, `@ts-expect-error`                                    | `AGENTS.md:46`                             | grep, ignoring generated, vendored and string fixtures                             |
| R3  | Value-union enums are `E`-prefixed                                               | `AGENTS.md:52`                             | grep `enum [^E]`                                                                   |
| R4  | No tsyringe decorators outside `apps/api`                                        | `AGENTS.md:58`                             | grep `@injectable(` / `@inject(`                                                   |
| R5  | No comments / no JSDoc on internal code                                          | `AGENTS.md:53`                             | grep `//`, `/**` in non-test source                                                |
| R6  | No npm/pnpm/yarn lockfiles                                                       | `AGENTS.md:100`                            | `git ls-files`                                                                     |
| R7  | `apps/api` app code never reads `process.env` (except `auth.server.ts`, loaders) | `apps/api/AGENTS.md:256`                   | grep                                                                               |
| R8  | Every `.prisma` model file starts `// use prisma-8`, one model per file          | `packages/db/AGENTS.md:13`                 | head/grep                                                                          |
| R9  | Every lexical language has `languages/__tests__/<ft>.spec.ts`                    | `packages/syntax/AGENTS.md:5`              | file listing                                                                       |
| R10 | Every `ui` component / AI pattern has a sibling `.stories.tsx`                   | `packages/ui/AGENTS.md:73`                 | `story-coverage.spec.ts`                                                           |
| R11 | `apps/api` has no tsconfig path aliases                                          | `apps/api/AGENTS.md:171`                   | grep `"paths"` in tsconfig                                                         |
| R12 | No `db.prisma`, no P2002/P2025 handling; queries go through `db.orm.public`      | `packages/db/AGENTS.md:88`                 | grep                                                                               |
| R13 | No raw hex or arbitrary Tailwind value in `apps/web` screens                     | `packages/ui/AGENTS.md:53`                 | grep `#[0-9a-f]{3,8}` and `-\[` in `className`                                     |
| R14 | Only `lucide-react` icons, no Radix                                              | `packages/ui/AGENTS.md:140`                | grep deps                                                                          |
| R15 | Stories import from `@storybook/react`, never a framework package                | `packages/ui/AGENTS.md:135`                | grep `*.stories.tsx`                                                               |
| R16 | TUI: no inline `content={new StyledText(` ; clickables use `useClickRegion`      | `apps/tui/AGENTS.md:5,20`                  | grep                                                                               |
| R17 | Every `packages/*`, `plugins/*`, `commands/` has a template `README.md`          | `AGENTS.md:43`                             | `bun scripts/check-package-readmes.ts`                                             |
| R18 | Mobile: native stack header, no custom `header`, no JS back button on iOS        | `apps/mobile/AGENTS.md:9,17`               | grep `header:`, `BackButton`, `router.back()` in `apps/mobile/src`                 |
| R19 | Mobile: no hard-coded status bar or notch size                                   | `apps/mobile/AGENTS.md:29`                 | grep numeric `top`/`paddingTop` insets                                             |
| R20 | Every `apps/api` env schema key has a line in every tier file                    | `apps/api/AGENTS.md:287`                   | `apps/api/test/env-alignment.spec.ts` (schema keys vs tier keys)                   |
| R21 | No `.prisma` contract file declares the `v1_archive` schema                      | `packages/db/AGENTS.md:110`                | grep `v1_archive` in `*.prisma`                                                    |
| R22 | Mobile: loading uses `Spinner`, never `ActivityIndicator`                        | `apps/mobile/AGENTS.md:7`                  | grep `ActivityIndicator` in `apps/mobile/src`                                      |
| R23 | Mobile: bar colours only via `barHeaderOptionsOf`, no plain `headerStyle` colour | `apps/mobile/AGENTS.md:56`                 | grep `headerStyle` outside `src/navigation/glass-header.ts`                        |
| R24 | Mobile: every `ScrollView`/`FlatList`/`SectionList` sets `scrollsToTop={false}`  | `apps/mobile/AGENTS.md:39`                 | `apps/mobile/src/__tests__/scroll-to-top.spec.ts`                                  |
| R25 | Mobile: `#available` guards only APIs newer than iOS 26                          | `apps/mobile/AGENTS.md:98`                 | grep `#available`/`@available` in `apps/mobile/modules/**/*.swift`                 |
| R26 | Mobile: no `SideInsetFrame` around a `Stack`, `SessionsDrawer` or `NativeTabs`   | `apps/mobile/AGENTS.md:81`                 | grep `SideInsetFrame` in `apps/mobile/src`                                         |
| R27 | Artifacts: only `create` mints a subdomain (`createArtifact`)                    | `apps/api/AGENTS.md:115`                   | grep `createArtifact(` in non-spec `apps/api/src`                                  |
| R28 | Mobile: MathJax loads on the first formula, never at import                      | `apps/mobile/AGENTS.md:126`                | grep `@mathjax` in `apps/mobile/src` (only `mathjax-engine.ts`, `require`d lazily) |
| R29 | `packages/db/migrations/app/refs/db.json` keeps a non-empty `invariants` list    | `packages/db/AGENTS.md:50`                 | `src/__tests__/db-ref-tip.spec.ts`                                                 |
| R30 | The API holds no AI key of its own; dictation uses the caller's gateway key      | `apps/api/AGENTS.md:48`                    | grep `AI_GATEWAY`/provider key names in `apps/api/src` and tier files              |

R3, R4, R6, R8–R12, R14–R16 measured clean 2026-11-20. R17 clean 2026-11-24 (45 packages). R19 clean 2026-11-24.
R21 clean 2026-11-25. R18, R22, R23 clean 2026-11-27. R24 clean 2026-11-30. R25 (only `iOS 27.1` guards), R26 clean 2026-12-01.
R27 clean 2026-12-03 (one caller, `artifact-library.service.ts:31`). R28 clean 2026-12-04 (`math-svg.spec.ts` also enforces it).
R20 clean 2026-12-07 (now a spec). R29 (9 invariants), R30 clean 2026-12-07.
R2, R3, R4, R7 re-measured clean 2026-12-08 (R2 hits are string fixtures only; R7 has no `process.env` read left).
R13 (2026-12-08): 0 raw hex; 73 arbitrary values in 58 `apps/web/src` files once variant selectors are excluded.

## Backlog (ranked)

1. R1 — 42 production source files over 300 lines (2026-12-14, `ui` `sidebar.tsx`/`chart.tsx` and `docs/research` excluded).
   Largest: `packages/control/src/control-plane.ts` (1208), `testing/conformance/conformance-sessions.ts` (1028),
   `postgres/postgres-store.ts` (983), `testing/memory/memory-tx.ts` (751), `packages/protocol/src/api.ts` (741). No pure
   `core` file left over 300 except the `packages/core/src/index.ts` barrel (417). Next small pure ones:
   `packages/agent/src/loop/retrying-step.ts` (337), `loop/tracked-turn.ts` (307). One split per run.
2. R13 — needs a type-scale decision first: 27 `text-[10px]`/`text-[11px]` hits (e.g. `sessions/panel/details/rows.tsx:32`,
   `sessions/terminal/terminal-strip.tsx:142`) have no `--text-*` token in `packages/ui/src/styles/theme.css`. Proposed to
   Dennis 2026-12-08: add `text-2xs`/`text-3xs` tokens there, then replace. Remaining 46 are layout values (grid, calc, dvh).
3. R5 — comment lines in ~430 package source files; pick per-file alongside R1 splits.
4. Dead code: `ESettingId.Sandbox{Image,Vcpus,MemoryGb,DiskGb}` and `CloudUrl` (`settings/setting-id.ts:37-41`) have no
   row and no reader; `registry-ids.spec.ts` lists them as rowless. Removing them is a separate cleanup.

## Ruled out

- R1 for `packages/db/migrations/**`, `packages/db/.agents/skills/**`, `*.generated.ts`, `contract.d.ts`,
  `apps/*/prototype/**`, `**/spikes/**`, `apps/*/scripts/**`: generated, vendored or throwaway.
- R2 hits in `packages/api-router/src/generated/**`, `packages/db/.agents/**`, JSON/string fixtures.
- R7 for `src/api/hydrate-env.ts` and `_core/config/env/validated-env.ts` (default source): they load or validate
  `process.env` before anything validated exists. `apps/api/AGENTS.md:256` lists the loaders.
- R7 for `src/agent/testing/*`: child-process test rigs configured through env by their specs.
- R7 for `src/api/hydrate-env.ts` returning `process.env`: the loader hands the hydrated source to both validators.
- R13 for variant selectors (`data-[…]`, `group-data-[…]`, `group-has-[…]`, `in-data-[…]`): they select state, not a value.
- `apps/tui` import list (`AGENTS.md:36`, `apps/tui/AGENTS.md:27`): a boundary rule, owned by Abstraction police and
  enforced by `apps/tui/src/__tests__/package.spec.ts`.

## Runs

### 2026-12-14

- Instruction edits since 2026-12-11: `apps/mobile` (search-bar patch note), `docs/core-contract.md` (`agent-spawned`
  `model`, `model-runtime` port path), `docs/architecture.md` (`model-runtime`, `sdk` rows): prose. Rule list unchanged.
- Fixed R1 for `packages/core/src/repair/repair-episode.ts` (324 → 56): `open-stop.ts` (types, repairable kinds),
  `failure-stops.ts`, `wait-stops.ts`, `repair-actions.ts`; `repair-episode.ts` keeps `repairOfStops`/`credentialRepairOf`
  and re-exports the old names only. New `repair-stops.spec.ts` (export list, stop order and grouping, wait stops, the
  delivery/missing-credential/quota actions) passed on main's file; 6 mutations (no sort, account-only group key, wait
  kind `Auth`, fallback agent type, no `Delivery` key repair, extra export) each failed, restored byte for byte.

### 2026-12-11

- Instruction edits since 2026-12-10: `docs/architecture.md` A2 (archive posts a stop, no epoch bump): prose. Rule list
  unchanged.
- Fixed R1 for `packages/core/src/events/body.ts` (385 → 244) and `events/schema.ts` (351 → 227): tool, pod and workspace
  bodies and schemas moved to `tool-*`, `pod-*`, `workspace-*` modules; service bodies to `shell-body.ts` beside their
  schemas. A scratch dump showed `z.toJSONSchema(eventBodySchema)` and `CORE_EVENT_TYPES` identical to main. New
  `event-body-groups.spec.ts` passed on main's schema; 5 mutations (required `input`, dropped `qualityReviews`, zero
  vcpus, non-null `remoteUrl`, dropped workspace schemas) each failed, restored byte for byte.

### 2026-12-10

- No instruction edits since 2026-12-09. Rule list unchanged.
- Fixed R1 (and its R5 JSDoc) for `packages/core/src/images/png.ts` (459 → 24 lines): `png-bytes.ts` (types, byte and
  chunk helpers), `png-decode.ts`, `png-encode.ts`, `rgba-downscale.ts`; `png.ts` keeps `downscalePng` and re-exports.
  New `png-formats.spec.ts` (colour types, packed depths, filters 0-4, refusals, encoder filter choice and sha256,
  fractional downscale) passed on main's file; mutations (byte-step unfilter, grey+alpha alpha, unsigned filter score,
  cover 1, interlace accepted) each failed, restored byte for byte.

### 2026-12-09

- No instruction edits since 2026-12-08. Rule list unchanged.
- Fixed R1 (and its R5 JSDoc) for `packages/core/src/assembly/rules/messages-from-events.ts` (542 → 219 lines):
  `tool-settlement.ts` (result parts, `UNSETTLED_CALL`, re-exported), `said-content.ts`, and `notice-row-text.ts` (one
  `switch` replaces 17 `if` blocks for the user-text notice rows). New `messages-from-events-notice-rows.spec.ts` passed
  on main's file; mutations (dropped OOM row, clean resume rendered, shell context dropped) each failed, restored.

### 2026-12-08

- Instruction edits since 2026-12-07: only the code-quality eval docs went away (#3576, #3579). Rule list unchanged.
- R13 moved below R1: its font-size hits need a design-system token first (proposed in the run reply).
- Fixed R1 for `packages/core/src/settings/registry.ts` (606 lines): rows moved to `general-rows`, `tool-rows`,
  `appearance-rows`, `model-page-rows`, `experimental-rows`, and `ESettingId` to `setting-id.ts` (which also ends the
  `model-role-rows`/`agent-type-rows` ↔ `registry` import cycle). A scratch spec showed every registry export JSON-equal
  to main. New `registry-ids.spec.ts` passed on main; mutations (dropped row group, reordered groups, wrong non-chat id)
  each failed, restored byte for byte.

### 2026-12-07

- Instruction edits since 2026-12-04: `packages/db` (ref `invariants`: added R29), `apps/api` (dictation holds no AI key:
  added R30; two-deploy column drops: process), root (`ci:local` before push), `docs/architecture.md`: prose. Both clean.
- Fixed R20: `env-alignment.spec.ts` now fails on any `envConfigValidation` key without a line in every tier. On main it
  listed the 7 backlog keys. Render's env holds only `APP_TIER`, `DOTENV_PRIVATE_KEY_PRODUCTION_ENC`, `BUN_VERSION`,
  `NODE_ENV`, so production runs on the Joi defaults: 6 keys got `<not-deployed>` lines in both tiers. `CHANGES_GC_GRACE_MS`
  was read nowhere in `apps/api` (the GC is `apps/trigger`'s), so it left the schema. Mutations (dropped tier line,
  re-added schema key) each failed; restored.

### 2026-12-04

- Instruction edits since 2026-12-03: `apps/api` (`apiVersion` through `EnvService`: last run's fix), `apps/mobile`
  (title pill cap, Hermes launch check, MathJax lazy load: added R28, clean). Rule list otherwise unchanged.
- Fixed R7 for `env.module.ts:15`: the `NODE_ENV === 'test'` switch and the second Joi pass are gone. `EnvModule.forRoot`
  binds the `EnvService` that `main.ts` validated (`createApp({ agentEnv, env })` → `AppModule` → `ApiModule.forRoot`).
  Pinned on main via `bun-di-probe` (served `PORT` number, Joi defaults); mutations (empty `EnvService`, unvalidated
  provider, string `PORT`) each failed, restored byte for byte. Specs now boot the module on a validated env too.
- Local services: `docker run` postgres:17 on 55441 and redis:7 on 55442 (`audit-pg`, `audit-redis`).

### 2026-12-03

- Instruction edits since 2026-12-02: `apps/api` (artifact data store, `create` alone mints a subdomain: added R27,
  clean), `apps/mobile` (session title in the native slot: prose), `docs/architecture.md` (wake runs beside the turn).
- Fixed R7 for `apiVersion`: `sections/deploy.ts` validates `ATLAS_APP_VERSION`, `RENDER_GIT_COMMIT`,
  `VERCEL_GIT_COMMIT_SHA` (tier lines `<set-by-platform>`, a new recognized reason), and `serverAnalytics(deploy)`
  takes them from `EnvService` (Nest, `main.ts`) or `process.env` in the sanctioned `auth.server.ts`. Pinned on main via
  `process.env` (`api-version-env.spec.ts`); 3 mutations (no `allow('')`, swapped key, `process.env` read) each failed.
- Local services: `docker run` postgres:17 on 55441 (db `atlas_test`) and redis:7 on 55442 run `bun-runtime.spec.ts`.

### 2026-12-02

- Instruction edits since 2026-12-01: root `AGENTS.md` (draft-PR process), `apps/mobile` (session title layouts),
  `evals` (`eval:jev-relabel`): prose, nothing new to measure. Rule list unchanged.
- Fixed R7 for the `readAgentHostEnv` default: `hydrateEnvFromTierFile()` returns the hydrated source, `main.ts` hands
  it to `validatedEnvService` and `bootableHostEnv` (`api/host-boot.ts`), and `createApp({ agentEnv })` takes the env
  it booted with, so the host env is read once. Pinned the probe boot (exit 0) on main first; mutations (`process.env`
  in `bootableHostEnv`, a copied record from either `hydrate-env` return, `createApp()` without env) each failed.

### 2026-12-01

- Instruction edits since 2026-11-30: `apps/mobile` (iOS 26 target: added R25; Duo side inset frames only screen
  content: added R26; both clean), `apps/api` (MCP icon and client-metadata routes, `CONTEXT_DEV_API_KEY` row: has its
  Joi rule and tier lines). Prose otherwise.
- Fixed R7 for `main.ts:25` loop watchdog: `sections/loop-watchdog.ts` validates the five `ATLAS_LOOP_WATCHDOG*` keys
  (strings, `''` allowed, so junk still boots on defaults), both tiers carry `<not-deployed>` lines, and `main.ts` reads
  them through `loopWatchdogEnvOf(validatedEnvService())`. `loop-watchdog-env.spec.ts` pinned on main via `process.env`
  first; 4 mutations (dropped key, dropped switch, `Joi.number()`, no `allow('')`) each failed, restored byte for byte.

### 2026-11-30

- Instruction edits since 2026-11-27: `apps/mobile` (`scrollsToTop={false}` on every scroll view: added R24, clean via its
  spec), `apps/api` (GitHub browser connect, 8 MB body cap, Render WAF), agent env table (Vercel rows gone), db, ui, evals:
  prose. New R7 hit: `main.ts:25` loop watchdog (#3233), ranked first.
- Fixed R7 for the plugin config ports: `instructionsPort`, `skillCloudPort` (`sessionDataOf`) and
  `mcpServerPort` take the host env; `configuredPodsOf(env)` (`agent/configured-pods.ts`) builds them in
  `composedPluginsOf`; `registeredPlugins` uses `EMPTY_POD`s for event schemas only. Pinned on main via `process.env` in
  `database-ports-env.spec.ts`; mutations back to `process.env` (shared lazy db, mcp reader) and a dropped plugin in
  `registeredPlugins` each failed; restored byte for byte. Fault rig now passes its own `DATABASE_URL`.
- Local Postgres/Redis via docker (ports 55441/55442) runs the config, plugin and fault specs here.

### 2026-11-27

- Instruction edits since 2026-11-26: root `AGENTS.md` (CI shards, ruleset ban: process rules, not code), `apps/mobile`
  (native bars, tabs, glass) and `packages/ui` (button disabled colours, measured clean). Added R22, R23 (clean).
- R18 backlog item gone: the JS `BackButton` was removed by the mobile tab work; `router.back()` now only closes modals.
- Fixed R7 for `operatorRequestRegistry` (`config/operator-control.ts`): it takes the host env, and `HostCallsModule`
  injects `AGENT_HOST_ENV`; the module-level cache is gone (the Nest factory is the single owner). Pinned on main via
  `process.env` in `database-ports-env.spec.ts`; 3 mutations (`process.env`, `readAgentHostEnv()`, literal URL) failed.
- `src/agent/{config,operator-input,host}`: the same 12 Postgres-only specs fail on clean main here.

### 2026-11-26

- Instruction edits since 2026-11-25 (`packages/db`, `evals`, `apps/mobile` AGENTS.md) are prose: access grants,
  project groups, `eval:jev-real`, Hermes source maps. Nothing new to measure; rule list unchanged.
- Fixed R7 for 5 of the 9 lazy `readAgentHostEnv()` callers: `accessSourceOf`, `cloudConfigStore`,
  `envSecretsReader`, `projectFilesSourceOf`, `mcpControlPort` now take the host env from `composeAgentHost`.
  `database-ports-env.spec.ts` pins that each opens the env's database (an insecure-URL error names the host);
  pinned on main via `process.env` first; 5 mutations back to `process.env` each failed, restored byte for byte.
- `src/agent/config` + `src/agent/__tests__`: the same 15 specs fail on clean main here (no Postgres/Redis).

### 2026-11-25

- Rebuilt the rule list after the v1 retirement edits: added R21 (`v1_archive` stays out of the contract, clean);
  dropped the deleted `packages/harness` prompt file; re-anchored R1/R7/R20. R1 down to 49 files.
- Fixed R7 for `JINA_API_KEY` (`agent/registered-plugins.ts:183`, added by #2852): `AgentHostEnv.jinaApiKey` carries
  it and `composedPluginsOf(env)` builds the web pod from it in `compose.ts` and `control.module.ts`. Pinned the
  bearer and the no-key answer on main first; 3 mutations failed, restored. Added the row to `src/agent/AGENTS.md`.

### 2026-11-24

- Rebuilt the rule list: added R18–R19 from the new `apps/mobile/AGENTS.md` and R20 (tier lockstep). Other edits
  since 2026-11-23 are the TUI boundary (Abstraction police) and deploy prose.
- Fixed R7 for `GITHUB_SWEEPS_IN_PROCESS`: `GithubSweepSchedulerService` reads it through `EnvService` and owns its
  `setInterval`s on bootstrap/shutdown, so `@nestjs/schedule` and the import-time gate are gone. Pinned cadence,
  gate, shutdown and error survival with fake timers on main first; 7 mutations each failed, then restored.
- Clean main and the branch both fail the same 57 `cloud/github` specs here (no Postgres on :55441).

### 2026-11-23

- Rebuilt the rule list: added R17 (package READMEs, clean). Other instruction edits since 2026-11-20 are prose
  (glossary names, Vercel platform account, Agent37 disk) with nothing new to measure.
- Fixed R7 for `DATABASE_URL` in `sandbox-principal-revocations.ts:20`: `SandboxesService` now takes `EnvService`
  and hands the URL to `PrincipalRevocations`. New revocation spec counts `pg_stat_activity` listeners; proved it
  fails with the URL read from `process.env` and with `undefined`, then restored.
- Clean main fails ~470 `apps/api` specs in this sandbox (no Redis); CI is the full-suite gate.
- Follow-up on Dennis's ask: `validatedEnvService()` (`_core/config/env/validated-env.ts`) replaces
  `validate-environment.ts` and `workerEnvService()`; `main.ts` reads `PORT` through it. Dennis approved listing the
  two loaders in `apps/api/AGENTS.md:293`.

### 2026-11-20

- Rebuilt the rule list (R11–R16 added) after #2425/#2467 rewrote the instruction files. `CLAUDE.md` and
  `apps/web/CLAUDE.md` are byte copies of their `AGENTS.md`.
- Fixed R7 for `GITHUB_API_URL`: no tier, deploy target or script set it; only `github-head-reads.spec.ts`
  did. The four GitHub read classes now use `GITHUB_API` from `github-user-http.ts`; the spec stubs `fetch`.
  Pinned URLs with `github-user-reads.base-url.spec.ts`; proved the pins fail by changing `GITHUB_API`.

### 2026-11-19

- Built the rule list (R1–R10) from all 12 instruction files. R3, R4, R6, R8, R9, R10 clean.
- Fixed R2: the only `as any` in the repo, `apps/tui/scripts/proto-shimmer.tsx:260`, now builds a typed
  `ToolCall` (its literal was a stale shape with `settled`/`failed` fields). Proved the type check bites
  by setting `state: 'ok'` (TS2322), then restored.
