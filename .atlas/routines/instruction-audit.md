# Instruction audit

Checkable rules taken from the repo's instruction files (`AGENTS.md` = `CLAUDE.md`, `apps/*/AGENTS.md`,
`apps/api/src/agent/AGENTS.md`, `apps/web/CLAUDE.md` = its `AGENTS.md`, `packages/*/AGENTS.md`, `evals/AGENTS.md`) and linked docs. `deprecated/` is
out of scope. Layering/import boundaries belong to the Abstraction police routine; test conventions to
the Test audit routine; README content to the Package README drift check. Rebuilt 2026-12-17 at `c957bafc0` (12 files, including two symlinks).

## Rules

| #   | Rule                                                                                                     | Source                                     | Check                                                                                                |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| R1  | Max 300 lines per file (vendored `ui` files exempt)                                                      | `AGENTS.md:51`, `packages/ui/AGENTS.md:65` | `git grep -c '^'` on tracked TS/TSX minus tests, fixtures, stories, generated, vendored and research |
| R2  | No `as any`, `@ts-ignore`, `@ts-expect-error`                                                            | `AGENTS.md:52`                             | grep, ignoring generated, vendored and string fixtures                                               |
| R3  | Value-union enums are `E`-prefixed                                                                       | `AGENTS.md:58`                             | grep `enum [^E]`                                                                                     |
| R4  | No tsyringe decorators outside `apps/api`                                                                | `AGENTS.md:64`                             | grep `@injectable(` / `@inject(`                                                                     |
| R5  | No comments / no JSDoc on internal code                                                                  | `AGENTS.md:59`                             | grep `//`, `/**` in non-test source                                                                  |
| R6  | No npm/pnpm/yarn lockfiles                                                                               | `AGENTS.md:120`                            | `git ls-files`                                                                                       |
| R7  | `apps/api` app code never reads `process.env` (except `auth.server.ts`, loaders)                         | `apps/api/AGENTS.md:293`                   | grep                                                                                                 |
| R8  | Every `.prisma` model file starts `// use prisma-8`, one model per file                                  | `packages/db/AGENTS.md:13`                 | head/grep                                                                                            |
| R9  | Every lexical language has `languages/__tests__/<ft>.spec.ts`                                            | `packages/syntax/AGENTS.md:5`              | file listing                                                                                         |
| R10 | Every `ui` component / AI pattern has a sibling `.stories.tsx`                                           | `packages/ui/AGENTS.md:73`                 | `story-coverage.spec.ts`                                                                             |
| R11 | `apps/api` has no tsconfig path aliases                                                                  | `apps/api/AGENTS.md:153`                   | grep `"paths"` in tsconfig                                                                           |
| R12 | No `db.prisma`, no P2002/P2025 handling; queries go through `db.orm.public`                              | `packages/db/AGENTS.md:100`                | grep                                                                                                 |
| R14 | Only `lucide-react` icons, no Radix                                                                      | `packages/ui/AGENTS.md:151-153`            | grep deps                                                                                            |
| R15 | Stories import from `@storybook/react`, never a framework package                                        | `packages/ui/AGENTS.md:146`                | grep `*.stories.tsx`                                                                                 |
| R16 | TUI: no inline `content={new StyledText(` ; clickables use `useClickRegion`                              | `apps/tui/AGENTS.md:6,21`                  | grep                                                                                                 |
| R17 | Every `packages/*`, `plugins/*`, `commands/` has a `README.md`                                           | `AGENTS.md:44`                             | `bun scripts/check-package-readmes.ts`                                                               |
| R18 | Mobile: native stack header, no custom `header`, no JS back button on iOS                                | `apps/mobile/AGENTS.md:13,53`              | grep `header:`, `BackButton`, `router.back()` in `apps/mobile/src`                                   |
| R19 | Mobile: no hard-coded status bar or notch size                                                           | `apps/mobile/AGENTS.md:79`                 | grep numeric `top`/`paddingTop` insets                                                               |
| R20 | Every `apps/api` env schema key has a line in every tier file                                            | `apps/api/AGENTS.md:284`                   | `apps/api/test/env-alignment.spec.ts` (schema keys vs tier keys)                                     |
| R21 | No `.prisma` contract file declares the `v1_archive` schema                                              | `packages/db/AGENTS.md:118`                | grep `v1_archive` in `*.prisma`                                                                      |
| R22 | Mobile: loading uses `Spinner`, never `ActivityIndicator`                                                | `apps/mobile/AGENTS.md:9`                  | grep `ActivityIndicator` in `apps/mobile/src`                                                        |
| R23 | Mobile: bar colours only via `barHeaderOptionsOf`, no plain `headerStyle` colour                         | `apps/mobile/AGENTS.md:71`                 | grep `headerStyle` outside `src/navigation/glass-header.ts`                                          |
| R24 | Mobile: every `ScrollView`/`FlatList`/`SectionList` sets `scrollsToTop={false}`                          | `apps/mobile/AGENTS.md:47`                 | `apps/mobile/src/__tests__/scroll-to-top.spec.ts`                                                    |
| R25 | Mobile: `#available` guards only APIs newer than iOS 26                                                  | `apps/mobile/AGENTS.md:105`                | grep `#available`/`@available` in `apps/mobile/modules/**/*.swift`                                   |
| R26 | Mobile: no `SideInsetFrame` around a `Stack`, `SessionsDrawer` or `NativeTabs`                           | `apps/mobile/AGENTS.md:88`                 | grep `SideInsetFrame` in `apps/mobile/src`                                                           |
| R27 | Artifacts: only `create` mints a subdomain (`createArtifact`)                                            | `apps/api/AGENTS.md:123`                   | grep `createArtifact(` in non-spec `apps/api/src`                                                    |
| R28 | Mobile: MathJax loads on the first formula, never at import                                              | `apps/mobile/AGENTS.md:131`                | grep `@mathjax` in `apps/mobile/src` (only `mathjax-engine.ts`, `require`d lazily)                   |
| R29 | `packages/db/migrations/app/refs/db.json` keeps a non-empty `invariants` list                            | `packages/db/AGENTS.md:50`                 | `src/__tests__/db-ref-tip.spec.ts`                                                                   |
| R30 | Dictation and read aloud use the caller's gateway key, no API-owned key                                  | `apps/api/AGENTS.md:47,52`                 | `gatewayKeyOf` in both services; grep key names in source and tiers                                  |
| R31 | Web: standalone Next router, no request-time APIs or async pages                                         | `apps/web/AGENTS.md:13-18`                 | `next.config.ts:35`, `no-server-behaviour.spec.ts`                                                   |
| R32 | Web: dynamic segments via `useRouteParam`                                                                | `apps/web/AGENTS.md:19`                    | trace `usePathname()` calls to segment reads                                                         |
| R33 | DB timestamps are `TimestamptzJsDate(3)`                                                                 | `packages/db/AGENTS.md:21`                 | `timestamp-wire.spec.ts`                                                                             |
| R34 | No chrome overrides on design system components                                                          | `packages/ui/AGENTS.md:68`                 | both `no-chrome-overrides.spec.ts` suites                                                            |
| R35 | Named parameters for two or more arguments                                                               | `AGENTS.md:56`                             | review multi-parameter declarations, excluding required callback signatures                          |
| R36 | Prefix event handlers with `handle`                                                                      | `AGENTS.md:57`                             | review named JSX handlers, not setters or passed-through callbacks                                   |
| R37 | Cloud guides: MDX, title/description/task, no H1; every guide once in `src/navigation.ts`, `index` first | `AGENTS.md:43`, `apps/docs/README.md:7,11` | `apps/docs/content/cloud` and SDK docs vs `apps/docs/src/navigation.ts`                              |
| R38 | SDK guides only in `packages/sdk/docs`: single H1, labelled fences, relative links, discovery labels     | `apps/docs/README.md:8-9`                  | grep Markdown, compare `src/sdk-labels.ts`, no tracked generated reference                           |
| R39 | Strict TypeScript with unchecked indexed access checks                                                   | `AGENTS.md:52`                             | `tsconfig.base.json:8-9` and overrides                                                               |
| R40 | Upsert conflict targets must be primary or unique constraints                                            | `packages/db/AGENTS.md:27`                 | compare `conflictOn` targets to schema                                                               |
| R41 | JSON cap 8 MB, artifact value 1 MiB, Codex cache 300 s, archive grace 6 h                                | `apps/api/AGENTS.md:32,39,119,160`         | trace body parser, artifact writes, catalogue TTL and orphan sweep                                   |
| R42 | One `spec.ts` per native command                                                                         | `docs/architecture.md:276`                 | compare folders with `commands/src/index.ts:23`                                                      |
| R43 | `tsc` does every typecheck; the SDK emits its published types with `tsc6`                                | `AGENTS.md:124-126`                        | grep `typecheck` in `package.json` files; `packages/sdk/scripts/build-types.ts:16-17`                |

2027-01-01: re-measured R1–4, R6–9, R11, R12, R14–17, R21–28, R37, R38: only R1 has violations. R29, R33 and R43 were last checked on 2026-12-31, the others on 2026-12-17. `AGENTS.md:82-86` (pre-push checks) is process, not code.

## Backlog (ranked)

1. R1 — 33 files over 300 lines (34 before this run). The count leaves out tests, fixtures, stories, scripts, generated and vendored files, and includes `testing/`. Next: `apps/tui/src/ui/components/entry-view.tsx:301` (388), where `DerivedEntryView` (`:40`) is one component for every row kind. `apps/web/src/features/sessions/session-view.tsx:301` (561, 19 commits since 2026-12-01): `ActiveSessionView` (`:133`) is one component of 429 lines; its hooks and its layout can part. `apps/api/src/api/platform/sessions/sessions.service.ts:301` (766) mixes reads, messages, pod power, MCP tasks and subscriptions; the reads (`:461-546`) can go first. `apps/api/src/api/cloud/skills/skills.service.ts:301` (510) can lose its built-in summaries (`:266-286`) and row helpers (`:62-83`). Largest: `packages/control/src/control-plane.ts:301` (1321): every method is a thin transaction wrapper on one class, so it needs a facade design first. `apps/api/src/agent/runtime/session-runtime-factory.ts:301` (557) is one closure. `packages/host/src/holder/crew/child-run.ts:301` (592) needs a state design first: the end machine (`ending`, `endedAt`, `pendingEnd`, `closing`, `waiting`, `end`/`endOnce`/`shellsOutliveEnd`), and `failure` was write-only on 2026-12-31. Split one responsibility per run.
2. R35 — 46 single-line `function` candidates under apps/packages `src` (TS, no destructured first arg). Five positional helpers at `packages/core/src/speech/player-state.ts:45,78,92,119,124`. Check callback and public signatures first.
3. R5 — 1,333 comment starts in 570 source files across packages, apps, plugins and commands. Check exceptions before counting violations. Multi-line narration at `packages/client/src/transcript/tools/kinds.ts:1,19,84,92` and `packages/agent/src/loop/retry-ledger.ts:120`.
4. R36 — 22 direct JSX references without `handle` or `on` for click, press, change, submit, select or key up/down (apps/packages). Exclude forwarded callbacks and setters. `apps/web/src/features/settings/parts/reauth-dialog.tsx:73,93,175` also runs from an effect.

[Measured paths and lines](https://github.com/dennisofficial/atlas/pull/3728) at `488907f8e`. R5/R35/R36 are candidate counts, not confirmed totals.

## Ruled out

- R1 for `packages/db/migrations/**`, `packages/db/.agents/skills/**`, `*.generated.ts`, `contract.d.ts`,
  `apps/*/prototype/**`, `**/spikes/**`, `apps/*/scripts/**`: generated, vendored or throwaway.
- R2 hits in `packages/api-router/src/generated/**`, `packages/db/.agents/**`, JSON/string fixtures.
- R7 for `src/api/hydrate-env.ts` and `_core/config/env/validated-env.ts` (default source): they load or validate
  `process.env` before anything validated exists. `apps/api/AGENTS.md:293` lists the loaders.
- R7 for `src/agent/testing/*`: child-process test rigs configured through env by their specs.
- R7 for `src/api/hydrate-env.ts` returning `process.env`: the loader hands the hydrated source to both validators.
- R13: `packages/ui/AGENTS.md:54` does not govern `apps/web`. Its 116 arbitrary values (38 font sizes) are advisory until the rule lives in an ancestor or web instructions.
- R13 for variant selectors (`data-[…]`, `group-data-[…]`, `group-has-[…]`, `in-data-[…]`): they select state, not a value.
- `apps/tui` import list (`AGENTS.md:36`, `apps/tui/AGENTS.md:27`): a boundary rule, owned by Abstraction police and
  enforced by `apps/tui/src/__tests__/package.spec.ts`.

- R32 for shared navigation, not route pages: `apps/web/src/features/shell/active-route.ts:12,22,32`, `notifications/use-in-app-notices.ts:49`, `settings/shell/settings-breadcrumb.tsx:25` and `scope-switcher.tsx:117` must handle absent IDs. `src/lib/route-param.ts:18` throws on absence. Clarify the rule for optional navigation state.
- R12 applies to ORM queries, not an outright ban on SQL. `apps/api/src/agent/config/access-statement.ts:31` is outside the DB instructions' directory.
- Rowless `packages/core/src/settings/setting-id.ts:40-44` are intentional in `registry-ids.spec.ts:7-11`; no instruction requires a row.
- `apps/api/AGENTS.md:14,83` REST lists omit intentional endpoints under `apps/api/src`: `agent/browser-return/controller.ts:16`, `agent/http/daemon-bundle.controller.ts:19`, `api/platform/desktop-auth/google-link.controller.ts:9,41`, `api/cloud/agent37/agent37-webhook.controller.ts:31`.
- `apps/api/AGENTS.md:163,306`: `MAX_USER_LAYER_FILE_BYTES` exists only in that prose. Redis singleton wording excludes pre-DI auth and dedicated agent transports in practice (11 constructors; paths in #3728).
- `docs/architecture.md:276-283` per-command handler/UI files are not universal: `commands/src/index.ts:40,47` registers four holder handlers and a control handler. Do not create empty modules.

## Runs

### 2027-01-01

- Instruction edits since 2026-12-31: `CONTEXT.md` (Backlog and Claim), `docs/architecture.md` (command output on demand; its 15 s lease and 5 s renewal match `leased-frames.ts:5,7`), `docs/mac-browser-pane.md`, `docs/transcript-attachments.md`, two slices: prose. Rule list unchanged.
- Fixed R1 at `apps/mobile/src/thread/rows.ts:301` (342 → 175). `rowsOf` was one function with five closures over shared variables. The message rows moved to `message-rows.ts` (114), the open work row and the anchor time to `row-ledger.ts` (56), the thoughts and tool runs to `work-entries.ts` (71). `rows.ts` re-exports every old name, so no importer changed.
- Two new specs (36 cases) passed on main's file (sha256 `29fc978e`). 60,000 random transcripts gave equal rows from main's builder and the new one.
- 296 mutants, each restored by sha256: 261 failed a new case, 26 more failed the thread suite. Nine are equivalent, such as `open` on a browser card, which `withBrowserOpen` always sets. Every new case failed at least once.
- Mobile passes 2102 tests on main and 2138 on the branch. tsc and Biome are clean.

### 2026-12-31

- Instruction edits since 2026-12-30: `docs/mac-browser-pane.md` (#4001) and `docs/slices/03-agent-host.md` (#4000): prose. The read-only op list in the second matches `packages/protocol/src/ops/read-only.ts:3-12`. Rule list unchanged.
- Fixed R1 at `packages/client/src/transcript/transcript-model.ts:301` (399 → 69). The kinds moved to `entry-kinds.ts` (35), the tools row and its builder to `tools-ran-entry.ts` (23), and the other entry types to `said-` (61), `background-` (101), `session-` (107) and `request-entry-types.ts` (44). The code moved without an edit. `transcript-model.ts` re-exports every old name, so no importer changed.
- A TypeScript checker dump of every export shows the same resolved types on main and on the branch; only the internal order of the union differs.
- Two new specs (13 cases) passed on main's file (sha256 `f3c5ece7`). 538 mutants, each restored by sha256: all failed a pin. A changed type fails `tsc`, not `bun test`. Every new case failed at least once.
- Client passes 2287 tests on main and 2300 on the branch. tsc is clean in client and its 14 consumers.

### 2026-12-30

- Instruction edits since 2026-12-29: one sentence in `docs/slices/07-plugins.md` (#3977): prose. Rule list unchanged.
- Fixed R1 at `apps/web/src/features/threads/data/transcript-turns.ts:301` (414 → 171). The turn and segment types moved to `transcript-turn-types.ts` (115); the work, message and browser segments moved to `transcript-turn-segments.ts` (167). The code moved without an edit. `transcript-turns.ts` re-exports every old name, so no importer changed.
- Two new specs (70 cases) passed on main's file (sha256 `383bb218`). 124 mutants, each restored by sha256: 122 failed a test. Two are equivalent: the browser branch of `workStartAfter` is unreachable, because `withRunningTail` returns early on a browser tail, and a copied browser segment has equal content. Every new case failed at least once.
- Web passes 3395 tests on main and 3465 on the branch. tsc and Biome are clean.

### 2026-12-29

- Instruction edits since 2026-12-28: one sentence in `docs/architecture.md` (`WakePrompts`, #3956): prose. Rule list unchanged.
- Fixed R1 at `apps/web/src/features/threads/data/transcript-items.ts:301` (461 → 165). The row types moved to `transcript-item-types.ts` (83), the entry-to-row switch to `transcript-entry-item.ts` (127), the tool rows to `transcript-tool-rows.ts` (58) and the durable part to `durable-transcript.ts` (49). The code moved without an edit, less one JSDoc line (R5). `transcript-items.ts` re-exports every old name, so no importer changed.
- Four new specs (34 cases) passed on main's file (sha256 `007d123e`). 72 mutants, each restored by sha256: 71 failed a test. The survivor is equivalent: `foldedThought` already trims a thought. Every new case failed at least once.
- Web passes 3373 tests on main and 3407 on the branch. tsc and Biome are clean.

### 2026-12-28

- Instruction edits since 2026-12-25: one table row in `docs/architecture.md` (MCP tasks, #3945): prose. Rule list unchanged.
- Fixed R1 at `packages/control/src/session-view-read.ts:301` (434 → 222). The status, sandbox and pod output moved to `session-status-output.ts` (132), the pull request output to `session-pull-requests.ts` (45) and the live view to `live-view.ts` (51). The functions moved without an edit. Public exports did not change.
- New `session-view-output.spec.ts` (9 cases) reads the view through `ControlPlane` on the in-memory store and passed on main's file (sha256 `d2fe15c5`). `pod-shape-view.spec.ts` gained one case: a recorded memory wins where the cpu implies another. 60 mutants each failed a pin and were restored by sha256.
- Control passes 1081 tests on main and 1090 on the branch. tsc is clean in control and its seven consumers.

### 2026-12-25

- Instruction edits since 2026-12-24: root `AGENTS.md` only (#3920): two TypeScript versions (added R43, clean) and the pre-push commands (process).
- Fixed R1 at `packages/control/src/session-ops.ts:301` (376 → 274). The seven pod size and wait operations moved to `pod-size-ops.ts` (103) without an edit. Only the imports of `control-plane.ts` changed (+2 lines). Public exports did not change.
- New `pod-size-ops.spec.ts` (9 cases) runs the operations through `ControlPlane` on the in-memory store and passed on main's file (sha256 `3056586b`). It compares the answer, the changed fields of the session row, the wakes and the announcements. 29 mutants each failed a pin and were restored by sha256.
- Control passes 1030 tests on main and 1039 on the branch. tsc is clean in control and its seven consumers.

### 2026-12-24

- No instruction edits since 2026-12-21. Rule list unchanged. `docs/mac-browser-pane.md:48` (new: subscribe to every bridge event through `desktop-bridge.ts`) is not linked from an instruction file; all 10 subscriptions in `apps/web/src` comply.
- Fixed R1 at `packages/control/src/postgres/postgres-session-writes.ts:301` (445 → 285) and `packages/control/src/testing/memory/memory-sessions.ts:301` (337 → 232). The seven pod size and wait writes moved to `postgres-pod-size.ts` (116) and `memory-pod-size.ts` (106); the three park writes moved to `postgres-pod-park.ts` (48), beside the existing `memory-pod-park.ts`. The functions moved without an edit. Public exports did not change.
- New `pod-tx-writes.spec.ts` runs the same 10 cases on both stores and passed on main's files (sha256 `550d3896`, `2ce03c4f`). It compares the changed fields of the whole row, the wakes and the announcements. 46 mutants each failed a pin and were restored by sha256.
- Control passes 1004 tests on main and 1024 on the branch. tsc is clean in control and its seven consumers; the host and pods suites pass.

### 2026-12-23

- No instruction edits since 2026-12-21. Rule list unchanged.
- Fixed R1 at `packages/control/src/testing/memory/memory-tx.ts:301` (754 → gone; largest new file 152). The `MemoryTx` class became `controlTxOf` in `memory-control-tx.ts`, which spreads one builder per port part, as `postgres-control-tx.ts` does. `memory-digest-views.ts` owns the digest and mark-read reads that crossed parts. `memory-tx-views.ts` is gone. Public exports did not change.
- New `memory-control-tx.spec.ts` (11 cases) and `memory-control-tx-views.spec.ts` (6) passed on main's file (sha256 `90fe375a`). 40 mutants each failed a pin and were restored by sha256. `postgres-control-tx.spec.ts` no longer skips `clock`, which the class leaked as a field; adding it back fails that spec.
- Control passes 982 tests on main and 999 on the branch. tsc is clean in control and its seven consumers; the host and pods suites pass.

### 2026-12-22

- No instruction edits since 2026-12-21 (`ba0f132a4` was already in that run). Rule list unchanged.
- Fixed R1 at `packages/control/src/postgres/postgres-store.ts:301` (989 → 121). The `PostgresTx` class became `controlTxOf` in `postgres-control-tx.ts`, which spreads one builder per port part: `postgres-session-tx.ts`, `-thread-tx.ts`, `-content-tx.ts`, `-checkpoint-tx.ts`, `-tracking-tx.ts` (pull requests and subscriptions), plus leases, inbox, routines and receipts. `postgres-store.ts` keeps `PostgresControlStore`. Public exports did not change.
- New `postgres-control-tx.spec.ts` (7 cases, Postgres) passed on main's file (sha256 `ec8454a3`). Each of these mutants failed a pin: a dropped part, the empty-digest clock fallback, an always-written disk, the genesis seq, the ensure conflict skip, the thread `createdAt`, the held-lease order, the replayed result and the shared-lease read. Every file was restored byte for byte. The `null` receipt check is an equivalent mutant: `readEffectReceiptIn` already maps `null` to `undefined`.
- The control suite passes 982 tests on main and on the branch. tsc is clean in control, github, pods, plugins/github, trigger and api.

### 2026-12-21

- Instruction edits since 2026-12-18: `apps/api/AGENTS.md:20` (artifacts-host credential route: prose), `apps/docs/README.md:9` (one reference page per entry point: R38 clean). Rule list unchanged.
- Fixed R1 at `packages/control/src/port.ts:301` (655 → 145). `ControlTx` now extends `SessionTx`, `ThreadTx`, `ContentTx`, `CheckpointTx`, `PullRequestTx`, `SubscriptionTx`; each part has its own `*-port.ts` file with its row types. `port.ts` re-exports them and keeps leases, inbox, hosts, routines, receipts and `ControlStorePort`.
- A TypeScript checker dump of all 80 `port.ts` exports shows the same resolved shapes on main and on the branch. The only new exports are the six parts. tsc is clean in control and its seven consumers.
- New `control-port-surface.spec.ts` (5 cases) passed on main's file. Each of these failed a pin: a dropped `CheckpointTx`, a required `readEventsByBytes`, an extra subscription method, a `#`-prefixed selector key, a renamed error, an extra runtime export and a dropped store method. Each file was restored byte for byte (sha256).
- Local Postgres: the `test-postgres` service (55441). With it, the control suite has 969 passing tests.

### 2026-12-18

- Only instruction edit since 2026-12-17: `AGENTS.md:82` pre-push checks (#3777): process. Rule list unchanged. `plugin-pod.ts` is already 126 lines.
- Fixed R1 at `packages/protocol/src/api.ts:301` (747 → 30). `api.ts` re-exports `session-inputs`, `session-summary`, `session-status`, `session-pod`, `session-view`, `session-changes` and `routines`, and keeps the host port and account schemas. A scratch dump of every export (JSON Schema in and out, function source, values) is byte-identical to main.
- New `api-outputs.spec.ts` (7 cases) passed on main's file. A dropped row `power`, an extra pod phase, a non-strict view, a renamed refusal, a dropped `skipped-busy`, a dropped spend field and a dropped pod `sizing` each failed a pin. Restored byte for byte (sha256).

### 2026-12-17

- Rebuilt R37 after `apps/docs/README.md:11` moved guide order to `src/navigation.ts`; clean. Other edits since 2026-12-16 are design docs (Mac runner, browser pane, roadmap): prose.
- Fixed R1 at `packages/host/src/holder/record/record-cache.ts:301` (377 → 293). `record-hydration.ts` (68) owns the history below the window; `record-values.ts` (71) owns blob values, fact reads and their fetch count; fold key and context-log data moved to `record-cache-parts.ts`.
- New `record-cache-hydration.spec.ts` (10 cases) passed on main's file. Dropping the generation guard, the hydrated push, the reload reset or the shared run; views overriding the fold version; unrounded laps; a dropped `blobs` field; logging blobs when none were fetched; and a wrong blob count each failed one pin. Restored byte for byte.

### 2026-12-16

- Rebuilt after the new public guide rule at `AGENTS.md:43`. Added R37–42 and corrected R13 scope. No instruction edits.
- Fixed R1 at `packages/agent/src/loop/tracked-turn.ts:301` (307 → 278). `take-turn-step.ts` (47) handles the empty-reply retry and checks both attempts for blocked admission and handoff.
- Four turn tests passed before and after. Dropping first-call usage, leaving the retry available, returning idle for a block and losing the interrupted reply each failed its pin. Restored the original blob byte for byte.

### 2026-12-15

- Rebuilt rules after `apps/api/AGENTS.md:52` extended R30 to read aloud. Both services use `gatewayKeyOf`. Added R31–36 from existing instructions.
- Fixed R1 at `packages/agent/src/loop/retrying-step.ts:301` (337 → 290) by moving one attempt into `step-attempt.ts` (42). Removed the two JSDocs at :81 and :117. No retry state or public export moved.
- Pinned five cases before the split. Replacing the thrown object, changing the stream cause, losing either nested admission block and ignoring clock jumps each failed the corresponding test. Restored byte for byte.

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
