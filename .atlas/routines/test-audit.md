# Test-suite audit

A daily routine audits the live spec suite. The backlog and ruled-out list below are rewritten
each run. Each run then adds one dated entry of at most 10 lines, dated in America/New_York.
`deprecated/` is out of scope.

## The standard

A spec earns its place by failing when the behaviour it names breaks. A good unit spec:
1. **Asserts observable behaviour**: a return value, published output, thrown error or persisted
   record. It does not assert call order or private state.
2. **Never mocks the unit under test**, and mocks only what cannot be real: a model, a clock or a
   network.
3. **Cannot pass when the behaviour is broken**: no literal compared with itself, no unread
   snapshot, no `await` without an assertion.
4. **Is deterministic**: no real sleeps, wall-clock races, file-order dependence or module-level
   mutable state.
5. **Fails for one reason**, and its name says which behaviour broke.
6. **Runs fast**: unit specs take milliseconds. A spec over 1s is integration-shaped or pays for a
   fixable cost.
7. **Sits where its subject lives**: `*.spec.ts(x)` in a sibling `__tests__/`.

## Backlog

Ordered by value. Rechecked 2027-01-01.
1. **A new entry in a package's `exports` reruns every project that links the package.** 53132777379 added
   `./backlog` to `packages/client` and reran 3,122 specs. 7 main commits since 12-01 changed only `exports`.
   In scope, no production change. Next: leave `exports` out of the key of `manifest-digest.ts`, and give each
   record a dependency on the entries its trace (and its child scripts) resolve: the value of the exact
   subpath, or every `*` pattern when there is none. Preloads keep theirs in the global key.
2. **Two product delays of 10s; both need Dennis.**
   - A drain during a rotation waits out `DRAIN_STREAM_ABORT_CAP_MS`: `reliefOutcomeOf` in
     `agent/src/loop/step-open.ts` gives the rotation only the turn's signal, so `pause.abortModelStep()` never reaches its model call.
     Listening to `pause.onModelAbort` there (4 lines, tried 12-28) took the drain case of
     `handoff-mid-turn-rotate` from 16.6 to 7.5s. Five drain cases pay it.
   - A take-over while the pod wakes waits 10s before its first step. `readHeldAction`
     (`host/src/holder/held-snapshot.ts:191`) awaits `countRunningShells`, which cannot answer until the
     pod is up and gives up at `SHELL_COUNT_DEADLINE_MS`. It costs ~10s per case in `handoff-wake`,
     `-prepared-reuse`, `-prepared-instance-changed`, `-pod-replaced` and the new
     `-prompt-during-wake` (tried 12-29 with a 500 ms deadline: 63.6 → 30.2s).
3. **Each model catalogue regeneration reruns ~1,140 specs.** `models/src/generated/*.json` changed in
   24 of 223 main commits from 12-15 to 12-25: 27,336 of the 111,927 spec reruns a static replay counts,
   the largest single source left. 51391074521 reran 1,117 specs for it (slowest shard 377s, ~100s when
   cached). Every importer reaches it through `generated-catalogue.ts`,
   mostly from `control/src/session-view-pricing.ts` (753 specs) and `model-runtime` (3 files, 277).
   `sideEffects: false` on `models` does not help (1,132 before and after). It needs a production
   seam (Dennis): pass the catalogue in at `composeAgentHost` instead of importing it in both packages.
4. **`core/src/settings/general-rows.ts` has 1,851 dependent specs** (898 reruns on 51257048114);
   2 commits in two weeks. Find which core module reads the settings catalogue at import.
5. **The api shards are uneven.** Files are dealt round-robin, so the api part of one run took 81s on
   shard 7 and 213s on shard 4 (52657847106; mean 129s), and shard 4 or 3 set the job time on most
   runs. Deal the files by their last recorded time in `scripts/ci-test-shard.ts` instead. CI
   sharding is outside this routine's scope, so it needs Dennis.
6. **A manifest dependency change reruns whole projects.** The project key holds its lockfile
   closure, so a new linked workspace or dependency moves the key: 1,478 `no cached result` on
   50766035913 (new `packages/tool-view`: api 316, web 258, host 195, tui 190, client 139), 1,853 on
   52266543964 (`plugins/mcp` gained the MCP client: api 563, web 460, host 345, tui 335) and 493
   on 50731430749 (`packages/artifacts/package.json`: api 473). Next: key each spec on the packages
   its trace resolves instead of the project's whole closure.
7. **More packages can declare `sideEffects: false`.** Client and wire do since 2026-12-25. The same
   static replay of 223 commits: today 111,927 reruns; with `host`, `control` and `agent` too 101,387;
   with `models`, `protocol`, `plugin-sdk` and `session-details` as well 93,658; every package and plugin
   89,250. Commits that rerun the fault specs stay at 118–122, so these save only fast specs. Check
   each for import-time effects; `scripts/__tests__/side-effect-free-packages.spec.ts` then guards it.
   A manifest flag is a production change, so it needs Dennis.
8. **Never cached on every run.** 17 files, about 3s in total per run, so low value. New 12-22:
   web `tool-row-motion` (`agent-browser`), mac `stdio-channel` and daemon `ops/mcp/request`
   (`bun`). 4 SDK specs (`sandbox-uid-files`, `prebuilt-file-tools`,
   `sandbox-symlink-escapes`, `model-text-replay`) spawn `sh -c 'command -v -- "$1"' sh rg`;
   teach `spawn.ts` that this is a PATH lookup. Older: `process-exit` (up to 7.8s), daemon `cat`
   ×2, `read-deadline`, SDK `mcp-stdio` (missing command), `remote-durable-review-027b` (`bun -e`),
   mac payload `tar` ×2. Mac `panes-authority` reads web code outside its closure; keep that guard.
9. **Env reads leak across files of one process.** Old code, `packages/host/src/calls` run twice
   with a new `GOROOT_1_27_X64`: 32 of 33 reran, only the first file was reused; alone each file is
   reused. Some shared module spreads `process.env` once and every later file records it.
10. **Handoff and lease faults time out (flaky).** Red on main 50197895025 shard 5
    (`handoff-context-restore` "survives the pod restarting mid-work", 63.7s, "timed out waiting for
    the restore to consume the marker"); bd65ae2 ("wait for a running context restore") may fix it.
    Earlier: 48976449822 shard 4 (same case, same `FencedError … closed
   its daemon link` at `context-restore.ts:45`, timeout at `handoff-suite.ts:270`) and 49113072380
    shard 2 (F36 "answers the late message within a tick", 33.5s, `lease-fault-support.ts:23`).
    F36 is fixed (2027-01-01). Panel holds of every rig travel on one Redis channel, so check the host log
    for `unknown session` first when another fault spec flakes.
    Earlier: the SIGKILL case failed 4 main runs (48010273789, 48405768900,
    48606217724, 48686476195), each ~64s. Likely a product race, not a slow shard. Also F24 stalled pool
    (`lease-fault-support.ts:23`), `handoff-resume`, the MCP case of `handoff-mcp-call` and
    `agent-host.e2e.spec.ts:193`. For the latter try nesting `e2e-support.ts:25`'s workspace:
    `runtime/git-watch.ts:70` discovers sibling repos in `/tmp`; a peer saw 100+ unrelated branch events.
    The fault specs' `afterAll` has the default 5s limit: on a loaded machine F37's `rig.stop()`
    (0.2s alone) ran past it (12-30). Give the rig teardown one shared 60s limit.
11. **Handoff fault specs are the slowest files.** Mean per file on main: `handoff-prepared-reuse`
    54s, `-pod-replaced` 53s, `-prompt-during-wake` 53s, `-wake` 52s, `-forced-rotate` 43s,
    `-prepared-instance-changed` 35s. `-bash-deadline` (43s) waits out a real 8s deadline in four cases.
    F50 (20s) waits out `HOST_DEADLINE_GRACE_MS` (15s), a product constant, so a knob needs Dennis.
    `mcp-tasks/link-flow.spec.ts` takes 24s; not measured yet.
    Next: look for more fault rows that a `describeHandoff` case repeats, as F21 did (compare F11 and
    F12 with `handoff-bash`). A new drain case whose work never settles sets `drainAbortCapMs`
    (since 2027-01-01); only `handoff-drain-wedge` needs the real 10s. Also SDK `runtime-faults` and
    `lifecycle-workers`: 66.1s combined locally under load, including four 3.25s lease waits.
    Expire the killed worker's SQLite lease in the fixture; don't shorten the live status window.
12. **5s timeouts on a first test.** `mcp-icon-brand.spec.ts:9` "refuses a cross-origin icon" took
    7.1s on main 48306780739 shard 3 (normally 0.36–0.97s: the file's cold start). Also
    `github-subscriptions` "heartbeat pushes the expiry out five minutes" (PR run 47277346704).
13. **`follow-live.spec.ts` "resumes after reconnect" hit `deadlock detected` (40P01)** on main run
    45988514717, shard 6: two specs share tables in the test database. Find the spec that truncates
    or drops while it reads.
14. **Real-clock upper bounds (flaky).** SDK `long-message-projection.spec.ts` (<3s, <5s), `wake-wait-span.spec.ts:83-85` (1 ms slack on real
    `performance.now()`), `use-shimmer-clock.spec.tsx:81`, `plugin-resources-turn-start-ready.spec.ts:76,120,173`,
    `follow-live.spec.ts:169` (<1s), `transaction-deadline.spec.ts:67`, `crew-takeover.spec.ts:228`,
    `live-model-port.spec.ts:186-188`, `quality/deadline.spec.ts:139-146`,
    `plugin-resources-turn-start.spec.ts:105,136`, daemon `service-ready-exit.spec.ts:36`,
    `ops/services/__tests__/port-probe.spec.ts:67`, `fold-key.spec.ts:90-97` (<100 ms budget, min of 5),
    SDK `controls-stop.spec.ts:93` (25 ms sleep), `refresh-lost-reply.spec.ts:46` (<3s). New 2027-01-01, all <1s:
    `mac-link/registry-return.spec.ts:112,124`, `mac-link/session-route.spec.ts:159`, `host/shutdown-sequence.spec.ts:172`. Same shape: a fixed tick budget against an
    async decode or load (fixed in `tool-image.spec.tsx` on 2026-12-04); grep `pass < 8` siblings.
15. **Daemon `conformance.spec.ts` still takes ~45s on CI:** 103 cases each start a daemon process
    (~250 ms). Fixed waits left: `calls.ts:150`, `services.ts:81,127,142,204`, `git.ts` quiet windows (1.5s ×2).
    Next: share one daemon between the cases that never restart it or change its epoch.
16. **Dead wait:** TUI `use-session-attachments-multipart.spec.tsx:156-172` intercepts upload
    before recording it, then waits 400 × 5ms for that record and silently continues (2.44s local).
    Signal the pending fetch and assert its signal aborts. Other sleeps:
    `handoff-context-files.fault.spec.ts:107,211`, `workspace-setup.spec.ts` (23s; 15s poll helpers),
    `agent-tools/bash.spec.ts:106-121` (3.3s), `use-preview-origins.spec.tsx:102` (5.7s),
    `agent37-wake-abort.spec.ts:183,199`, `handoff-bash-deadline.fault.spec.ts:74` (2s),
    `f20b-stop-then-handoff.fault.spec.ts:122` (1.5s), `exec-deadline.spec.ts:77` (1.2s),
    `handoff-pod-resize-idle.fault.spec.ts:139` (1s), `crew-takeover.spec.ts:354` (600 ms),
    `pg-host-watch.spec.ts:158-219`, daemon `quiet()` 900 ms in `ops/watch/tree.spec.ts:16` and
    `ops/git/git.spec.ts:47`, `previews.spec.ts:332` (1.4s), `context-mirror.spec.ts:209-228`,
    `held-observation-context.spec.ts:95`, TUI `mcp-task-running.spec.tsx:105` (1.1s). Production seam: `sign-in-flow.spec.tsx:63` (6.1s).
17. **Duplicates.** `registered-plugins.spec.ts` in api, mobile, web and `packages/pods/src/control`;
    `passes prisma db verify --strict` byte-identical in `drop-v2-views.spec.ts:177` and
    `move-v2-tables.spec.ts:221` (180s budgets); eight shared case names in web/client `turn-fold`
    (keep adapter coverage); `bash-paths.spec.ts:8` and `session-paths.spec.ts:156` scratch prose (keep the env constant check).
18. **Gaps, two-week commits × importers:** `postgres-digests.ts:12` literal `%`, `_` and `\`
    parity in list and bucket search (5 × 2 callers), `holder/staged-log.ts` drain mapping (1 × 9).
    `postgres-session-writes.ts:207` (4 commits): isolate `podRetiredAt` from status `deleted`.
19. **Drift:** specs outside `__tests__/` in `apps/web/.../data/use-pod-power{,-stop}.spec.ts` and
    the `packages/github/src` top-level specs; unreset `let pathname` in `in-app-notices.spec.tsx:35`;
    `prose-stream.bench.spec.tsx` is an assertion-free bench. `code-block.spec.ts:149` checks JSX
    text, not rendered breaks. SDK `runtimes-postgres` and `lifecycle-sql` silently skip without a DB.
20. **Over-300-line specs** (~120 files). Split as touched, from `remote-delta-channel.spec.ts`.
21. **The rest of CI setup is 45–70s per shard.** The bun download cache is 1,030 MB and takes 18–40s
    to restore; try the job without it. A `ci.yml` change, so it needs Dennis.
22. **The call simulation explorer** (`record/calls/__tests__/sim-explore.ts`) now spends its
    time in `JSON.stringify` of `stateHash` (29%) and the `seen` set (9%); 8.4s locally.
23. **Misleading MCP task specs** (12-28): TUI `mcp-tasks-section.spec.tsx:71` finds its count `1` in
    the elapsed time `2m 14s`; `mcp-task-running.spec.tsx:83` never checks the duration it names; mobile
    `mcp-tasks-model.spec.ts:61` repeats the input of `:54`, and `mcp-tasks-wiring.spec.ts:9` reads source text.

## Ruled out — do not re-investigate

- **Saving only a shard's own records** (checked 12-31): runs overlap, so 123 of the last 195 CI runs restored archives
  of different runs, and a new spec moves files between shards. A replay of those restores finds 65 runs
  that would rerun specs for a lost record (median 43 files, at most 242). Restores now take 7–30s per shard,
  so it saves too little. Reopen only if restores pass about 60s again.
- **The 6s wake hold in the pod-restart case of `handoff-wake`** is needed: it is the only case that
  goes red when the pod gate gets a 5s limit. The two other cases need no hold.
- **The two real backoffs in F37** (1s, 2s) stay; `holder-claim-loop.spec.ts:112` and the control
  conformance cover the rest of the schedule.
- **`apps/api/src/agent/agent-tools/__tests__/*`** are not dead clones; the fork is live
  (`apps/api/src/agent/runtime/tools.ts:18-25`).
- **No `expect`, but asserts:** `lockstep-stream.spec.ts`, `packages/control/__tests__/memory.spec.ts`,
  `ssrf.spec.ts` (`blocked` throws), `sessions.service.archived.spec.ts:77`, `fixture-run.spec.ts:234`,
  `port-registry.spec.ts` (type-level `Expect`), the `packages/syntax` lexical specs, and bodies that
  wait with throwing `waitFor`/`until`/`frameWhen`/`expectUntil` helpers.
- **Not duplicates:** the `classifier` jev/openai pairs and the `purity-guard` pair. The 91
  `toHaveBeenCalledTimes` sites assert collaborators beside a state assertion.
- **`apps/daemon/src/__tests__/conformance-bundle.spec.ts:14`** `it.skip` guards an unbuilt bundle.
- **The 13 `adapter.available ? describe : describe.skip` gates** in
  `packages/harness/src/shells/__tests__/` are a deliberate platform seam.
- **No vault KDF cost in `packages/harness/src/cloud/__tests__/`.** It was retry backoff.
- **AWS-vs-Azure env reruns were `SGX_AESM_ADDR`** (set on Azure runners only; AWS shards land in
  us-east-1 and us-west-2). Ignored since 2026-12-02. Recheck weekly.
- **Runner image Go and Gradle env reruns** are ignored since 2026-12-17; 0 env reruns in the 5
  main runs to 50766035913. Recheck weekly for new tool paths.
- **Main reds of 2026-11-30 are fixed or infra:** `projects-api.spec.ts:69` and the happy-dom
  unregister in `thread-transcript-footer.spec.tsx` were fixed in #3246; shard 2 of 46370415811
  failed before tests on a Docker port bind (55442 in use).
- **`agent-boundary.spec.ts`** is green on main since 2026-11-23.
- **The overlay stale-frame guard** is checked twice (`overlay-watcher.ts:98,146`); a single-guard
  mutation stays green by design, both broken turns `overlay-ordering.spec.ts` red.
- **`describe.skipIf(REDIS_URL === undefined)`** in the api fault and redis specs is an env gate.
- **Caller-abort in `runModelStream`** has three guards (`ai-sdk-model-port.ts:143,163`,
  `stream-ended-without-finish.ts:22`); a single-guard mutation stays green by design.
- **Shimmer teardown is triple-guarded** (effect cleanup on unmount, null ref, `isDestroyed` in
  `shimmer-line.tsx:31`); `renderer.destroy()` unmounts first, so a single-guard mutation stays green.
- **Postgres specs failing with `no test Postgres at localhost:55441`** are environmental. Run
  `bun run --cwd packages/db db:test:up` first.
- **Not untested:** `ranQueuedCommand` has `ran-queued-command.spec.ts`; `threads-api.ts` has a spec; `overlay-stack.tsx` was deleted in #2791;
  `control-plane.module.ts`, `holder.module.ts`, `sessions.module.ts` are DI wiring only.
- **No snapshots exist** (`toMatchSnapshot` has no use), so there are no unread snapshots.
- **Convention drift:** no `.test.ts(x)`, no Vitest outside `evals/`, `noFocusedTests` blocks
  focused tests. Specs outside `__tests__/` are sanctioned by `apps/api/AGENTS.md`.
- **Bun.Glob patterns that climb out of their root** (`../x/**`) are not traced; no spec does it.
- **Daemon conformance caching is sound**: `bun apps/daemon/src/index.ts` traces 761 files; a
  one-line edit of `branch-set.ts` or `checkpoint-git.ts` reruns the spec (checked 2026-12-07).
- **Main reds of 2026-12-08 outside tests:** `mac-release` and `release` jobs failed on 4 of 5
  main runs (`mirror-release.ts`: install.byatlas.io lags the tag); every test shard passed.
- **Unreachable call mutations:** with `PERFECT_FLAGS` the simulator never sends a stale `hello`
  (`daemonRun` checks the epoch first) or an ack without a recorded result, so breaking those
  branches of `step.ts` keeps the exhaustive cases green by design.
- **The ed25519 type check in `openssh-key.ts:92`** is backed by the 32-byte public key check at
  `:94`; an rsa key fails both, so dropping one stays green by design.
- **Any edit under `packages/db` reruns the specs that ran prisma** (`.agents/` docs included): the
  CLI's inputs are the whole project tree by design; narrowing it to the config's globs is not worth it.
- **48606217724's full rerun was not a lost cache**: `bun.lock` changed, so the global key did
  (fixed 2026-12-14). The CI cache key has no `hashFiles('bun.lock')`, so a lock change keeps the cache.
- **Phantom deps under the lockfile closure**: a package importing an undeclared dependency gets
  the hoisted `node_modules/.bun/node_modules` copy, which a project's closure does not see. No
  name list can cover an undeclared import; failures are never cached and the nightly forces.
- **Expired archive reads and shared pod restore** have coverage in `sessions.recovery.spec.ts`,
  `sessions.blob.spec.ts` and `session-soft-delete.spec.ts:209`.
- **SDK reference timeout** on 49738637449 shard 3 (5.30s) already raised to 30s in #3720; its
  `reference-from` sibling (5.43s, main 50900640996 shard 6) got 30s in #3855.
- **Main 50007037652 "failure"** is `mac-release` cancelled after 15 min without a macOS runner;
  all 8 test shards passed.
- **Main runs marked failed with only `mac-release` cancelled** (5 on 12-22 and 12-23): the job got no
  macOS runner in 15 min. Every test shard passed.
- **51391074521 shard 5 at 635s was a slow network, not tests**: 388s of cache restores at 2–6 MB/s.
- **Main 51751317864 reran all 4,171 specs** because #3920 swapped the root `typescript`, which every
  project resolves. One root dependency change since 12-01, so narrowing the root closure is not worth it.

## 2027-01-01

- **F36 `f36-late-post` was flaky** (main 53132777379 shard 1, 52752137790, probably 49113072380). Another rig's panel
  hold reached its host over the shared Redis, and that unknown session used up the one-time revoke fault.
  The revoke faults now count per session. With a foreign hold every 300 ms: old red after 31.7s, new green in 2.0s.
- **Ten drain cases no longer wait 10s for work that never settles.** The `drainAbortCapMs` rig knob scales that
  cap; the timers start it only once the drain began. F04 and F50 cut the half-open socket when the outage ends.
  Local, 11 files on two workers: 128 → 94s, the ten cases 138 → 57s. 9 breaks red (#4051).
- Main slowest shards: 53133861273 296s, 53132777379 315s (red: F36), 53130174376 319s, 53127945815 331s, 53126934714
  312s, 53125982287 368s, 53112538733 316s, 53108733599 310s, 53108391335 333s, 53107675072 146s, 53106757530 326s.
  0 env, 18 never cached. Shard archives hold at 7 MB, so the 12-31 cache fix works. Screened 232 changed specs.

## 2026-12-31

- **The shard caches no longer grow with every run** (former backlog 1): two records per spec and two keys per
  project. Client on 4 merged shards, 8 edits: before 14.2 MB and growing, after 4.7 MB from edit 3 on.
- **The port of a test service is no longer an input.** Docker bound 32769 instead of 32768 on
  52752393153 shard 3, which reran 74 specs. Three daemon specs with a new port: before 0/3 reused, after 3/3.
  16 breaks red (#4010). Screened 14 changed specs: no new skips, tautologies or clock bounds.
- **Three flaky specs, two of them red on main** (#4010, #4012). `handoff-session-spawn` read the peer's record too early.
  `reap` (52969340015) read a child's command line before its exec. `handoff-mcp-task-link` (52967955151)
  waited for a take-over that had already finished. Each cause reproduced; 7 breaks red.
- Main slowest shards: 52903634234 298s, 52890215049 350s, 52822475202 125s, 52756230702 444s, 52755357102 369s,
  52752770746 422s, 52752393153 373s, 52752137790 387s (red: F36), 52751898054 234s. 74 env, 17 never cached.

## 2026-12-30

- **A script edit in a project's own manifest no longer reruns the project** (former backlog 5). The key
  holds `scripts.test`, the scripts it runs and their hooks. 16 commits since 12-01 changed only the
  `scripts` of `apps/mac/package.json`, and each reran every mac spec. `apps/mac` after that edit: before 0/141 reused
  (29.5s), after 137/141 (0.7s).
- **Duplicate and idle fault specs, ~150s less per api rerun.** `handoff-long-wake` and F21 repeated
  `handoff-wake`, which now holds their checks; F10 3b repeated F48. F48 streams 4s, not 15s; F37 ends
  three of five backoffs; F47 drops two unchecked sleeps and awaits its last assertion. 16 breaks red.
- Main slowest shards: 52694023717 311s, 52657847106 389s, 52631016916 413s, 52624653972 383s,
  52527721350 399s, 52525741597 376s, 52525254545 410s. All green. 0 env, 17 never cached.

## 2026-12-29

- **Control specs await Postgres notifications instead of sleeping 150 ms per read** (former backlog 15).
  `__tests__/session-notifications.ts` sends a marker and waits for it; Postgres delivers in commit
  order. Four specs share it. Interleaved local pairs: 33.2/36.1s → 21.5/23.6s.
- **Daemon conformance:** the branch burst case stops 1.5s after the full set arrives, not after 10s
  (10.4 → 2.4s); the terminal kill case polls for the death (3.4 → 0.4s). 10 breaks red (#3982).
- `byte-bounded pages` (2.0–2.4s on CI) hit its 5s timeout on a loaded machine; it now has 20s.
- Screened 113 changed specs: no new skips, no tautologies, no new clock bounds.
- Main slowest shards: 52488475804 179s, 52488306100 355s, 52487979933 417s, 52485947799 179s, 52467764576
  374s, 52427826962 178s, 52403780972 342s, 52400779617 354s. All 64 green. 0 env, 17 never cached.

## 2026-12-28

- **`handoff-mcp-task` was the slowest file on main (138s, new in #3945)**: two cases waited out the 60s
  lease of the killed poller. The rig now ends it, after checking one was held and none after a drain.
  `poller` (15s) and `modern-edge` (10s) use fake timers. MCP task specs of api, local: 206 → 38s.
- New `check-cancel.spec.ts` covers the cancel of a stopped or input-required task. 13 breaks red (#3952).
- `user-files.service.spec.ts` leaked a spy that overflowed the stack in `revisioned-files.spec.ts` when
  both ran in one process. Screened 78 changed specs: no new skips.
- Main slowest shards: 52270520088 367s, 52270016282 326s, 52266543964 348s, 52242638344 353s (254s of
  it checkout; next 124s), 52229278216 291s, 52190586242 287s. All 48 green. 0 env, 17 never cached.

## 2026-12-25

- **The handoff specs rerun only for code their host uses.** A spawned script was keyed on its files'
  bytes; it is now keyed like an import (`j:`, `x:`), and the rig bundles the host in a child process,
  because bundling in the spec's process recorded every source as text. Client and wire declare
  `sideEffects: false` (358 modules checked), which needs Dennis. Replay of 223 main commits since 12-15:
  commits that rerun the fault specs 141 → 124 (keys alone 140, flags alone 136); static replay of all
  4,552 specs: 139,954 → 111,927 reruns. A new star line in `client/src/stream/index.ts`: before 2 of 2
  fault specs reran, after 0 of 2. 10 breaks red, listed in #3926.
- **`agent37-daemon-deadline` was flaky** (PR run 51785480277 shard 8): three real retries had to fit in
  30 ms. The deadline now starts at the third request. Retries slowed by 25 ms: old red, new green.
- Main slowest shards: 51762755973 244s, 51751317864 367s, 51748671578 331s, 51743001883 158s,
  51741502691 328s. All 40 green. 0 env reruns, 13–17 never cached per run.

## 2026-12-24

- **Fault-rig hosts start from one bundle.** A handoff spec starts six hosts, and each loaded ~3,850
  source files. The rig now bundles `host-process.ts` once per test process, with `import.meta` kept at
  each source file. Host start: 2.2 → 1.1s, 4.0 → 2.1 CPU-s. Four handoff specs on two workers, three
  interleaved pairs: 65.8/53.3/77.9s → 61.2/45.4/48.6s. The spawn names the source entry, so a
  host-only edit still reruns the spec and a second run reuses it. 9 breaks red (#3910).
- Main slowest shards: 51404237621 352s, 51395546899 165s, 51391074521 635s (384s without the slow
  network), 51341119211 332s, 51339478472 357s. All 40 green. 0 env reruns, 17 never cached per run.

## 2026-12-23

- **Emptying the test database before each test: ~170 ms → ~9 ms.** `TRUNCATE` recreates the files of
  81 tables; `truncateAll` now deletes from the tables that hold rows, then vacuums them. Same lock,
  same empty files. Local before → after: github 82 → 21s, control 114 → 48s, `apps/api/src/api`
  170 → 48s, previews 11.5 → 4.8s.
- **Main 51061610975 shard 7 went red on `render-baseline`**: a fixed 400 ms wait lost to a slow
  highlight. Markdown and diff specs now wait for the highlights in flight. With 600 ms added per
  highlight: old 4 red, new 0. Normal speed: 24.7 → 6.1s. 7 breaks red (#3889).
- Main slowest shards: 51283294937 164s, 51280637491 126s, 51269896356 377s, 51259462076 130s,
  51257531162 349s, 51257048114 496s. All 48 green. 0 env reruns.

## 2026-12-22

- **A type-only or comment-only edit to an imported module no longer reruns its importers.** An
  import is keyed (`j:`) on Bun's transpiled output, with decorator metadata kept for Nest; the
  spec and fs reads stay on bytes. Main 50903999119 (#3855, one `label?:` in `tool-view` types)
  reran 798 specs. Client, second run after that edit: before 208/278 reused, after 278/278.
  135 of 2,048 modified script files on main since 12-08 kept their output. 7 breaks red (#3868).
- Main slowest shards: 50956693224 129s, 50904954414 329s, 50903999119 289s, 50902243021 139s,
  50900640996 318s. 39 of 40 green; 50900640996 shard 6 red on `reference-from` (fixed in #3855).

## 2026-12-21

- **A core barrel edit no longer reruns every core importer** (former backlog 1). All 15
  `core/src/index.ts` commits since 12-07 added or removed a star re-export, and each reran
  every importer: 1,550 on 50731430749, 794 on 50751537694. A re-exporting module of a
  `sideEffects: false` package is now keyed (`x:`) on its own code, its impure re-exports and the
  supplier of each imported name. Client, a new star line in core: before 50/277 reused, after
  277/277; a clashing `recordEventSchema` reran the 55 that import it. 9 breaks: 8 red, one hit a
  dead entry guard (removed). Listed in #3849.
- Main slowest shards: 50766035913 399s, 50751537694 350s, 50731430749 415s, 50715770778 300s,
  50704605918 108s. All 40 green. 0 env reruns; 4–13 never-cached per run (backlog 3).

## 2026-12-18

- **A core-only edit no longer reruns every core importer** (former backlog 1). In a package whose
  manifest sets `sideEffects: false` (now core), the tracer follows only the re-exports that supply
  the imported names. Static trace of 4,224 specs: `core/src/github/next-due.ts` dependants
  2,731 → 215, traced files 2.84M → 1.66M, 0 files gained. Main 50197895025 (a `next-due.ts`
  edit) reran 2,593 files. Client, second run after that edit: before 52/292 reused, after 292/292.
- A `nestPeers` break still reran the 3 specs that use it, and `sidebar-groups` went red. 8 tracer
  breaks, each red; listed in #3805. Needs Dennis: `packages/core/package.json` gains the flag.
- Main slowest shards: 50245281012 421s, 50236671341 413s, 50219689985 348s, 50217329399 162s,
  50213372722 182s. 0 env reruns, 8–12 never-cached per run (backlog 3).

## 2026-12-17

- **Root manifest scripts and metadata no longer rerun every spec** (former backlog 3; 6 of 9 root
  `package.json` commits since 11-17 were scripts or version only). Other workspaces' manifests drop
  `scripts`, `version` and metadata from the key; a project's own manifest stays whole (`scripts.test`
  sets flags). `packages/protocol`, second run after a root script change: before 0/31 reused, after 31/31.
- **Runner image Go and Gradle paths** join `SESSION_ONLY_ENV`. `packages/host/src/calls`, second
  run with a new `GOROOT_1_27_X64`: before 1/33 reused, after 33/33. 7 breaks red, listed in #3769.
- Main slowest shards: 50007037652 383s, 50001784909 431s, 49996483727 153s, 49995043046 379s,
  49989170305 410s. All 40 green. API peaked at 262s. 1,619 file, 348 env, 1 dir reruns, 0 no result.

## 2026-12-16

- **Cache data reads across workspaces** (#3726). Core GitHub second run: 6/14 → 14/14 reused.
  Control, prototype, web and ui-native scans also reused; imports and child scripts still guarded.
- **Host ready failure:** 49738637449 shard 4 took 105ms against a 100ms cap. A gate now proves
  concurrency. Both red shards passed on retry. Five deliberate breaks failed as expected.
- Main slowest shards: 49734525591 396s, 49738637449 397s, 49739410086 329s, 49743149091 106s,
  49746655086 106s. API peaked at 199s. Final attempts: 3,258 file, 9 directory, 0 env, 3,380 no result.
- Not cached: 83 outside closure (58 fixture, 20 scan, 5 import), 40 spawn. Screened 166 changed specs.

## 2026-12-15

- **Cache daemon preview specs.** Fake `cloudflared` now inherits an empty temp cwd. Both files
  missed on all five runs (7.2–7.5s and 9.9–10.1s on separate shards). Local second incremental
  run: 18.56s → 55ms, both reused. The PATH test now puts the decoy first. Four breaks red (#3697).
- Main slowest shard, oldest first: 49444139777 97s, 49452597881 108s, 49464255864 312s,
  49471664618 401s, 49472789497 355s. All 40 green. API peaked at 211s; daemon led both small runs.
- 5,750 file-triggered reruns, 0 env, 118 no result; 50 uncacheable spawns, 55 outside lockfile closure.
- Reviewed 122 changed spec/fixture files: one dead upload wait, no new focused tests.

## 2026-12-14

- **A `bun.lock` change no longer reruns every project** (former backlog 1). `lockfile-closure.ts`
  keys each project on the lock entries it can resolve (walked up each key path), the manifests of
  its linked workspaces and their patches. Replay of the 25 main commits since 12-01 that touched a
  lock or manifest: api stays cached on 12, core on 22, client on 19; mobile-only bumps no longer
  rerun api, web, tui or core. A spec that reads a workspace outside its closure is never cached.
- 10 mutations, each red; listed in #3668. Main 48976449822 (bun.lock + root package.json) reran all 3,718.
- Main test job, last 5 runs: 3m16s–5m38s per shard. Reds: 48976449822 (`handoff-context-restore`
  pod restart), 49113072380 (F36). 0 env reruns.

## 2026-12-11

- **The prisma CLI no longer makes a spec uncacheable** (former backlog 2, 60 of 110 `not
  caching` lines). `spawn.ts` reads `prisma`/`bunx prisma`/`bun x|run prisma` in a directory with
  `prisma.config.ts` as reading every file below it plus its listing. Local `packages/db`, fresh
  template: second incremental run before 5 run (31.3s), after 0 run (0.2s). A new file under
  `migrations/` reran the 5; a `README.md` edit reran the 4 that ran prisma in that pass.
- 5 mutations, each red; listed in #3636.
- Main test job, last 5 runs: 128–209s per shard when api is cached, 225–440s when it reruns
  (api 120–196s). Reds: 48606217724, 48686476195, both `handoff-context-restore` SIGKILL. 0 env reruns.

## 2026-12-10

- **The 6 ssh-keygen specs are now cached** (former backlog 2). `ssh-keygen` ran with the repo as
  its cwd, which the spawn classifier cannot rule out as an input. `ssh-key.fixtures.ts` and
  `signing.e2e.spec.ts` now run it in the key's temp dir. Local: 11.0s, then a second incremental
  run reused 5 of 6 (the sixth paid the per-process `prisma db sign`, backlog 2).
- 3 mutations; 2 red (all 19 fixture users, both signing.e2e cases), 1 ruled out. Listed in #3622.
- Main test job, last 5 runs: 2.6–6.8 min per shard; api slowest in every shard (96–187s).
  0 env reruns. Reds: 48405768900 (`handoff-context-restore` SIGKILL), 48306780739 (`mcp-icon-brand`).

## 2026-12-09

- **`simulation.spec.ts` "exhaustive 2 calls": 54s → 8.6s** (former backlog 3; 103s on CI against
  a 120s timeout). 80% was `structuredClone` of 2.46M child states. `cloneSim` now copies the
  containers and shares the values, which `Sim` types as readonly. Same 2,458,072 paths and
  300,071 states as before. Timeout 120s → 60s.
- Mutations: double spawn in `step.ts` run and "done → run" in `recover.ts`, each red; listed in #3606.
- Main test job, last 5 runs: 114–424s per shard, all shards green; api slowest (87–185s) except
  on the cached run 48104226437. 0 env reruns.

## 2026-12-08

- **10 specs that spawn through the sandbox workload prelude are now cached.** `spawn.ts` reads
  `sh -c '<prelude>…exec "$@"' sh cmd` as `cmd` (only the exact cgroup, oom and nice steps),
  `sh -c` of plain words as those words, `git -C <dir>` as running in `<dir>`, and `ln`, `mkdir`,
  `touch`, `cp` by the paths they name. `scan.spec.ts` clones with a temp cwd.
- Local proof, second incremental run reused: daemon git, checkpoint, search-files, changes read
  and scan, reap, process-stale-boxes; sandbox workload-priority; artifacts select-files, walk-tree.
- 6 breaks in 5 mutation runs, each red; listed in #3593. 0 env reruns in 5 main runs.
- First `ci:local` went red only on the core simulation timeout (backlog 3); alone it passes.
- Main test job, last 5 runs: 1m45s–7m07s per shard; api slowest in 36 of 40 shards (105–207s).

## 2026-12-07

- **518 reruns in 5 main runs were one runner variable**, `value changed: HCA_CLOUD_PROVIDER`
  (Azure vs AWS runners), read by specs that spread `process.env`. It is in `SESSION_ONLY_ENV`.
  Proof on `sse-compression.spec.ts`: recorded with `aws`, run with `azure`: before rerun, after reused.
- **`apps/daemon/.../conformance.spec.ts` (53–77s per run) was never cached**: the git helpers
  in `protocol/src/testing/conformance` used Bun shell. They now `Bun.spawn` git in the temp
  repo. Local: 4 daemon specs 80s → second incremental run 6.6s, conformance reused.
- 3 mutations, each red; listed in #3572. All 40 test shards green; release jobs red (not tests).
- Main test job, last 5 runs: 79s–409s per shard; api is 114–201s of each shard.
## 2026-12-04

- **Main 47279679276 went red on `tool-image.spec.tsx:92`**: the picture decodes asynchronously,
  and the spec waited a fixed 8 ticks. It now waits for the paint (3s bound); the collapse case
  first proves the open image paints. A picture decoded 40 ms late: old spec 2 red, new spec green.
- **An env value miss now names the variable** (`value changed: X`) from an 8-bit tag per read
  variable; a tag cannot recover a secret, and a collision keeps the count message.
- 8 mutations, each red; listed in #3502. Split `fixture-run` and `store` specs under 300 lines.
- Main test job, last 5 runs: 2m35s–6m10s per shard. Reruns per run: 460–1,207, mostly one
  shared file (backlog 1).

## 2026-12-03

- **Scan specs went stale on a new file** (former backlog 7). `Bun.Glob` `scan`/`scanSync` was
  not recorded, so ~15 scan specs (no-chrome-overrides, purity, boundary, package) stayed
  reused when a file was added under their root. The scan root is now a recursive-tree input.
- Proof on `apps/web/.../no-chrome-overrides.spec.ts`: new `src/zz-audit-probe.tsx`, before:
  reused; after: run, then reused on the next incremental run.
- 5 mutations, each red; listed in #3448.
- Main test job, last 5 runs: 1m26s–5m32s per shard, all green; api is 75–178s of each shard.

## 2026-12-02

- **The AWS/Azure env reruns were one variable.** In the last 5 main runs, 515 of 705 `changed:
  env` reruns named `SGX_AESM_ADDR`: `now unset` ×435 on 6 AWS shards, `now set` ×80 on Azure.
  It is now in `SESSION_ONLY_ENV`. Local proof on `trpc-error-formatter.spec.ts`: recorded
  without it, rerun with it set, before: `run (changed: env (now set: SGX_AESM_ADDR))`, after: reused.
- The other 190 env misses follow a runner image rollover (backlog 2).
- 2 mutations, each red; the `setEnvNames` filter had no coverage before. Listed in the PR.
- Main test job, last 5 runs: 1m12s–5m36s per shard. 46824933119 red on F24 (backlog 3).
- Audit of 359 specs changed since 12-01: no skips, tautologies or empty bodies; 2 clock bounds.

## 2026-12-01

- **Env reruns follow the runner's cloud.** Of 40 shard jobs in the last 5 main runs, the two on
  AWS (`Region: us-east-1`, no `Cloud: Azure`) reran 46 and 73 specs on `changed: env`; Azure
  shards reran 0–5. The miss said only "one of 69 variables", so the variable was unknown.
- **Fix:** a record now stores the names (never values) of the variables set when it passed, and
  an env miss says `now set: X`, `now unset: Y` or "a value of one of N variables". Old records
  keep the count message. 6 mutations, each red; listed in #3319.
- Main test job, last 5 runs: 2m32s–4m53s per shard. 46585888145 red on a flaky MCP handoff
  SIGKILL case (backlog 3); the other 4 green.

## 2026-11-30

- **Every tui spec reran on every core change.** The tui preload `test-home-setup.ts` imported
  `ATLAS_HOME_ENV` from the core barrel, so all 545 core files sat in the tui project's cache key:
  0 of 328 tui files reused on 7 of the last 8 main runs. It now names the variable itself. Local
  proof, one-line edit of `core/src/record/index.ts`: before 0/329 reused, after 56/329 (~3s).
- New `test-home-setup.spec.ts` checks the throwaway home through core's `atlasHomeFrom` and keeps
  the preload free of workspace imports. 3 mutations, each red. Listed in the PR.
- Main test job, last 4 runs: 2m28s–4m24s per shard, slowest package api (92–109s per shard).

## 2026-11-27

- **Only shard 8's records survived in CI.** Each shard restores all eight caches in order, and
  shard 8's archive holds a stale copy of every record file, so it replaced what shards 1–7 wrote:
  62% of api files reran (7,130 of 11,507 in 4 runs); 59 dependants of one change reran every run.
- **Fix:** one record per file, named by its content (`store.ts`). A miss names the pass it compared
  to. A PR rerun reused all files on 4 shards; the other 4 still rerun ~90 `env` specs (backlog 1).
- Main test job, last 4 runs: 3m27s–4m18s per shard. Main 45988514717 red on a follow-live deadlock.
- Audit of 135 specs changed since 11-26: no new skips or assertion-free bodies, 2 new clock bounds.
- Mutation checks: 4 store breaks, each turned `store.spec.ts` red. They are listed in the PR.

## 2026-11-26

- **`shimmer-line.spec.tsx`:** the teardown case asserted nothing; it now asserts no paint after
  `renderer.destroy()`. "stops drawing once the line is gone" asserted the opposite (frames keep
  growing); it now unmounts the line and asserts no paint and no text. Tick waits replace 400 ms
  sleeps (2.0s → 1.0s). 10 reruns green.
- **`mcp-oauth-per-server.spec.ts:116`:** dropped `expect(servers).toBeDefined()` on a fixture.
- Audit of 382 specs changed since 11-25: no new skips, no assertion-free bodies, 10 sleeps ≥100 ms,
  one new flaky real-clock bound (backlog 2).
- Mutation checks: leaking the ticker plus painting past the ref guard turns both cases red; each
  single guard alone stays green (ruled out). Listed in the PR.

## 2026-11-25

- **`FollowRig.settled()`: a 30 ms `Bun.sleep` → a macrotask drain** that returns after 3 quiet
  turns of the rig's counters. `apps/api/src/agent/stream/__tests__` (17 files, 126 calls):
  13.2s → 1.85s; the overlay race case 5.8s → <0.2s. 10 reruns green.
- **`boot-reporter.spec.ts:28`** now asserts report returns while the sink is blocked; before, a
  regression showed only as a 5s timeout.
- **`holder-claim-loop.spec.ts:165`:** dropped `expect(THREAD_ID).toBeDefined()` and two dead constants.
- Audit of 539 specs changed since 11-24: no new skips, no new assertion-free bodies, ~95 sleeps.
- Mutation checks: 5 product breaks, each turned the owning spec red. They are listed in the PR.
- The overlay stale-frame guard is doubled (`overlay-watcher.ts:98,146`); only both broken goes red.

## 2026-11-24

- **`use-pod-metrics.spec.ts`: 9.9s → 0.34s.** Fake timers replace four 2.2s sleeps. The specs
  now pin the exact 2s resubscribe edge and the 4s second backoff (which was not asserted before).
- **Deleted the duplicate in `ending-hold.spec.ts:140`**, a byte copy of `:73`.
- **`support-modules.spec.ts:69`:** dropped `expect(THREAD).toBeDefined()` on a module constant.
- Tried fake timers in `use-process-log.spec.tsx`; the fixture's `mount` never renders. Reverted.
- Audit of the 1,230 specs changed since 11-23: no new skips, no assertion-free bodies, 10 new sleeps.
- Mutation checks: 6 product breaks, each turned the owning spec red. They are listed in the PR.

## 2026-11-23

- **`no-chrome-overrides.spec.ts` was red on main since #2645** (`rotation-divider.tsx:21`
  `<Collapsible> gap-2`); CI stayed green (backlog 1). Allowlisted with a reason: Collapsible has no layout.
- **`stream-ended.spec.ts:80`** now asserts the empty result of a caller-aborted stream.
- Mutation checks: 5 product breaks, each turned the owning spec red. They are listed in the PR.
- Audit of the 980 specs changed since 11-20: no tautologies, no new skips, no order assertions.

## 2026-11-20

- **`routine-service.spec.ts` was red on main from 09:00Z** (hard-coded next run). It now pins
  the clock with `setSystemTime`, and the re-enable case asserts the exact next Monday.
- **`sessions-subscription.spec.ts` was red after #2466** made Agent37 the default provider.
- Main CI stayed green: its last run (08:56Z) beat the 09:00Z date, and `--changed` selection
  did not pick `sessions-subscription` up. Unit specs must never read the real clock.
- **`mark-read-scheduler.spec.ts`:** replaced `expect(true).toBe(true)` with a check that a
  failed send leaves the scheduler sending later heads.
- **Deleted `apps/tui/.../zz-debug.spec.tsx`**, a 2.6s `console.log` frame dump with no assertion.
- Mutation checks: 6 product breaks, each turned the changed spec red. They are listed in the PR.

## 2026-11-19

- **`cloud-user-settings-store.spec.ts`: 2.2s → 0.3s** (former backlog item 3).
  - The `settled()` helper used to wait out `50 × Bun.sleep(5)`. Now it counts open fetches and
    returns once none has been open for 3 macrotask turns. It throws if the chain never settles.
  - The sign-in-change case now awaits the gated PUT arriving.
  - Six product mutations each made the spec fail:
    1. Drop `onChange` after a failed write.
    2. Ignore the token check.
    3. Never delete dropped keys.
    4. Forget `lastSeen` mid-refresh.
    5. Skip `writeRemote`.
    6. Return local-only keys.
- **Deleted `apps/tui/.aspect/a.spec.tsx`.** It was a 2025 scratch probe that `bun test` never
  discovers (dot-directory). It had no assertions and read an image from `$HOME`.
- **Date fix.** Both earlier entries were dated in UTC. In New York time both ran on 2026-11-18.

## 2026-11-18 (second run)

- Added `register-tools.spec.ts` (6 tests) and `compose-serve.spec.ts` (5 tests). Each was
  mutation-checked.
- `packages/harness/src/cloud/__tests__/*` went from 39.6s to 23.1s. The cost was real retry
  backoff, not a KDF. The fix threads the existing `sleep` seam of `createRetryingFetch` through
  the cloud clients.
- Replaced polling with awaited signals in `lockstep-stream`, `shell-registry-release` and
  `turn-wiring`. The `turn-wiring` presence case was converted. Its two absence cases keep a
  400 ms wait.

## 2026-11-18

- Baseline: 3,695 spec files, ~233k lines. `packages/core` has 336 files and 3,537 tests and runs
  in 86s.
- Deleted the duplicate `harness/execution/serve-priority.spec.ts` and the empty skipped
  `app-cloud-birth-preflight.spec.tsx`.
- Fixed the tautological "names every entry" test in `port-registry.spec.ts`. It now uses
  `satisfies` plus a type equality check.
- Added `turn-wiring.spec.ts` (9 tests).
