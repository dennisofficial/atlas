# Package README drift routine record

## Ruled-out claims

- `packages/schedule`: `minimumGapMinutes` gives 60 for a once-a-day cron. The gap is cyclic (`src/gap.ts:5-17`).
- `packages/previews`: two concurrent `expose` calls make one tunnel (`pg_advisory_xact_lock`, `src/preview-rows.ts:26-33`).
- `plugins/skills`: "six built-in skills" matches `plugins/skills/skills` and `src/pod/builtin.generated.ts` since #3811.
- `plugins/sessions`: "32 files, 2 MB each, 4 MB in all" are decimal units (`packages/core/src/paths/context-files.ts:1-3`).
- `plugins/memory`: description "at most 200 characters" is the tool limit (`src/pod/write.ts:21-22`). The zod schema allows 300.
- `plugins/mcp`: `mcpServerPort()` in the example is the real caller (`apps/api/src/agent/configured-pods.ts:41`).
- `plugins/crew`, `packages/host`: the grouped sub-agent wake text is correct (`packages/core/src/agents/ending-hold.ts:47-65`).
- `packages/core`: "the nine phases" matches `EHookPhase` (`src/hooks/hooks.ts:16-26`).
- `packages/plugin-sdk`: `composePlugins` drops `entryFolds`, so "collect them yourself" is correct.
- `packages/pods`: `@dltech/atlas-pods/sandbox/sandbox-provider` resolves through the `./*` export.
- `packages/db`: `.agents/skills/prisma-8/SKILL.md` is relative to `packages/db/`.

- `packages/pods`: the six-hour grace: `planPods` measures from `archivedAt`, `planRetiredInstances` from `atlasRetiredAt` (#3613, `src/pods/pod-sweep-retired.ts:30-33`).
- `plugins/crew`: "names its group size" counts the step's `agent_spawn` calls (`src/pod/spawn-group.ts:18-22`).
- `plugins/services`: "one for each port" is the newest row per port (`src/client/index.ts:59-69`).
- `packages/notifications`: presence TTL 90 s (`packages/core/src/notify/presence.ts:5`).
- `packages/memory`: "the edit path checks it" is right; only `editMemory` checks the body limit (`src/memories.ts:187`).
- `packages/host`: the boundary spec still greps `@dltech/atlas-harness` after v1 deletion (`__tests__/boundary.spec.ts:16-20`).
- `packages/notifications`: the presence key `atlas:v2:presence:<userId>` keeps `v2` on purpose (`src/presence-store.ts:11`).
- `@dltech/atlas-native-commands` is the name of `commands/` (`commands/package.json:2`), not a stale rename.
- Decision links named `docs/decisions/00NN-v2-*.md` are real file names.
- `packages/sandbox`: "cgroup v2 or v1" and `CGROUP_V2_CPU_STAT` name the Linux cgroup versions.
- `packages/schedule`: "uses it in the API" holds through `packages/control/src/routine-service.ts:71`.
- `plugins/instructions`: a group instruction reloads through the `PersonalInstructions` version (`apps/api/src/agent/control/settings-versions.ts:84-90`).
- `plugins/web`: "the daemon keeps it alive between bash calls" is deliberate text from #2951.
- `packages/classifier`: the usage example's `classifierCredentialOf` result is assignable to `ClassifierCredential`.
- `packages/protocol`: the 64 KiB service-log tail lives in `apps/api/src/api/platform/sessions/services.service.ts:7`.
- `packages/previews`: "`expose` takes a per-pod advisory lock" covers the row writes, not the Cloudflare create; the claim is still true.
- `packages/sandbox`: "the v1 serve reserve" names the legacy reserve on purpose.
- `packages/ui-native`: "a `selectable` Text on iOS is a `UITextView`" holds; the peer uses `UITextView` only when `selectable` is set.
- `packages/ui-native`: the web `Spinner` `Loader2Icon` is lucide's alias of `LoaderCircle`.
- `packages/client`: "the last 8 closed follows" is `WARM_FOLLOW_LIMIT` (`src/stream/warm-follows.ts:1`).
- `packages/protocol`: the 18 ops in 10 groups match `src/ops/index.ts:17-30`.
- `packages/core`: "a mirrored file has no size limit" holds; the spawn limits apply only to spawn attachments.
- `packages/agent`: `ETurnEntry` in the `traceTurn` line comes from `@dltech/atlas-observability`.
- `packages/ui`: "the shipped graphite (`#eaeaea`) accent" is `graphite[100]` and the settings default (`packages/core/src/settings/registry.ts:290-292`).
- `plugins/shells`: an ending for an unknown shell parks in `state.unclaimed` (`src/pod/ending.ts:17-20`).
- `plugins/services`: only the starting sub-agent gets the ending notice; the mirrored main-thread row has `agentId` (`src/pod/frames.ts:84`).
- `plugins/mcp`: `mcpRosterRows` is the pod export `rowsOf` (`src/pod/index.ts:104`).
- `plugins/instructions`: project instructions share the `PersonalInstructions` version (`apps/api/src/agent/control/settings-versions.ts:72-100`).
- `packages/host`: checkpoint rows keyed by `SessionHolderArgs.foldVersion` agree with `RecordCache`'s `foldKeyOf({views})`; both default to core `sha256Hex` (`packages/core/src/record/checkpoint/key/fold-key.ts:181,191`).
- `packages/host`: "a failed wake records `inboxHead`" still holds after #3279 (`src/holder/held-inbox.ts:101`).
- `packages/pods`: the `SandboxProvider` abstract set (`wake`, `stop`, `keepAlive`, `resize`, `delete`, `list`) is right; the other members have base answers.
- `packages/models`: `CodexModelsCatalogue.readCached()` is left out on purpose; only specs call it.
- `packages/schedule`: "no occurrence within five years" is exact (`SEARCH_DAYS = 5 * 366`, `src/search.ts:6`).
- `plugins/instructions`: "100 KiB per file, at most 64 files" (`src/pod/sources.ts:11`, `src/pod/resources.ts:11`).
- `packages/host`: the drain constants 1000/10000/20000/260000 (`src/holder/drain-cap.ts:1-9`) and the 10-minute disk grow throttle (`disk-full-observer.ts:10`).
- `plugins/sessions`, `plugins/routines`: "immediately callable" tools hold; no session or routine tool is `deferred`.
- `plugins/mcp`: the `retry: true` carry is on the pod snapshot (`src/pod/snapshot.ts:98`), not on `McpServerRow`.
- `plugins/mcp`: `McpBridgeTool` stays deferred (`src/pod/bridge-tool.ts:49`); only `operator_mcp_sign_in` lost `deferred`.
- `plugins/operator`: a bare `session` reason falls back to the status copy (`src/client/request-copy.ts:18,31`).
- `packages/plugin-sdk`: `SessionRoster.projects` holds only the projects the listed sessions name (`packages/host/src/holder/plugin-sessions.ts:105`).
- `packages/core`: `WAKE_FAILURES_BEFORE_HOLD` is 1 (`src/record/workspace.ts:109`); "seventeen incremental folds" ends at `f18-tool-selection`.
- `packages/pods`: `sleepAgeMsOf` is `undefined` when awake or never slept (`src/sandbox/agent37/agent37-lifecycle.ts:27-35`).
- `packages/artifacts`: data-store keys under `artifacts/<subdomain>/_data/` are right; callers pass `id: subdomain` (`apps/artifacts-host/src/data-http.ts:98`).
- `packages/protocol`, `plugins/services`: the five-minute redial hold is `REDIAL_RETAINED_MS` (`apps/daemon/src/ops/previews/tunnel-supervisor.ts:19`).
- `packages/protocol`: `git.checkpoint.*` ops need no own line; the ops list covers the `git.*` group.
- `packages/host`: `holder.release`, `.release.prepare`, `.cleanup`, `.wake-wait` spans are `ETraceSource` members (`packages/observability/src/trace/trace.port.ts:22-27`).
- `packages/plugin-sdk`: "the last 200 inbox entries" is `INBOX_IDEMPOTENCY_LOOKBACK` (`packages/control/src/inbox-ops.ts:18`).
- `plugins/crew`: there are seven built-in agent types since #3753 added `designer`; `teammate` is a reserved name only (`src/core/agent-types.ts:45-81`).
- `plugins/routines`: "more often than every five minutes" is `MINIMUM_ROUTINE_GAP_MINUTES` (`packages/control/src/routine-service.ts:28`).
- `plugins/skills`: `SKILL_LISTING_BUDGET_CHARS` moved into the plugin (#3387); the README names no package, so it holds.
- `packages/host`: `RecordCache.loadMeasured` is a static (`src/holder/record/record-cache.ts:95`).
- `packages/commands`: `source` "`builtin` or `plugin`" holds; only `skillEntryOf` sets `ECommandSource.Skill` (`src/entry.ts:67-74`).
- `packages/models`: a `CODEX_VERSION` bump is not drift; the README names the constant, not the version.
- `packages/observability`: the per-session tracer scope lives in `apps/api/src/agent/runtime/session-trace.ts:10`.
- `packages/session-details`: `POD_METRICS_WINDOW_MS` (900 000 ms) equals `POD_SPARK_WINDOW_MS` (`src/pod-metrics-series.ts:4`).
- `plugins/github`: the usage example's `client: { hooks: [] }` is right; the API composes no client slot.
- `packages/control`: exports with no consumer outside the package (`routineOf`, `readPromptsIn`, `subscribeIn` and the like) stay unlisted.
- `packages/core`: pins render "after the latest compaction or rotation"; `latestReliefSeq` counts `rotated` and `history-compacted` (`src/record/rotation.ts:25-28`).
- `packages/media`: "seven methods" of `MediaStore` (`src/media-store.ts:8-33`); 5 MiB and 8000 px are `MAX_INLINE_BYTES`, `MAX_API_EDGE` (`packages/core/src/images/limits.ts:13,16`).
- `packages/ui`: image zoom "100% to 800%" is `MIN_SCALE = 1`, `MAX_SCALE = 8` (`src/ai/image-zoom-model.ts:13-14`).
- `packages/session-details`: the `failed` rule for a sleeping or stopped pod with a reason lives in core (`packages/core/src/pod/pod-power.ts:40-50`).
- `packages/session-details`: `CHECKS_INCOMPLETE`, `PULL_REQUEST_STATE_UNKNOWN`, `CheckCountPart`, `PullRequestStatus` have no outside consumer; they stay unlisted.
- `packages/ui`: `lib/markdown-fences` has no consumer outside the package; it stays unlisted.
- `packages/pods`: `retireAgent37Instance`, `Agent37StillAttributedError`, `agent37RetiredNameOf`, `AGENT37_RETIRED_POD_SESSION_KEY` have no outside consumer; they stay unlisted.
- `packages/host`: `ThreadCheckpoint` is the database table name, not an export (`packages/control/src/postgres/postgres-checkpoints.ts`).
- `plugins/web`: without a reader key `web_fetch` reads the page directly (`src/pod/read/jina-reader.ts:15`, `src/pod/fetch-tool.ts:263`).
- `packages/api-router`: the `follow` input list omits `protocolVersion`; the transport sets it (`src/stream.ts:133`).
- `packages/core`: the long `HostState` line names only exports, `FOLD_CASES` and `ADVANCED_BY_EVERY_EVENT` included.
- `packages/pods`: the retired sweep never sleeps or deletes a linked pod, and sleeps a running retired instance before a later delete (`src/pods/pod-sweep-retired.ts:38,96-114`).
- `plugins/mcp`: "three transports" counts `ProxyClient` (`proxy: true`, `src/pod/clients.ts:87-96`); spec kinds are only `stdio` and `http`.
- `packages/host`: the six step-keyed artifact calls are `create`, `beginPublish`, `commitPublish`, `delete`, `data.set`, `data.delete` (`src/holder/pod-artifacts.ts:23-67`).
- `plugins/crew`: a stop of a child that already ended is `done` (`packages/host/src/holder/crew/crew-room.ts:134-135`).
- `packages/control`: `CheckpointHeader`, `CheckpointKey` and `describeControlPlaneSessionArchiveStop` stay unlisted; only the host consumes the types, and `/testing` does not re-export the conformance.
- `packages/host`: `ARCHIVE_SETTLE_CAP_MS` (`src/holder/drain-cap.ts:6`) is not exported; the README drain list is complete.
- `plugins/sessions`: "its turn stops" on archive holds since #3629 (`src/pod/archive-tool.ts:20-21`).
- `plugins/github`: `githubCoreSlots` declares no views while the plugin owns the `subscriptions` fold; this is the open `SUBSCRIPTIONS_VIEW` item, not drift.
- `packages/model-runtime`: `createProviderModel` omits `accountId` from its listed args on purpose; `onFastRefused` has its own section. `UnsupportedProviderError` is not a package-entry export.
- `packages/sdk`: the first line `@dltech/atlas-sdk` is the workspace `name`; `@byatlas/agent-sdk` is the publish name (`scripts/write-dist-manifest.ts:44`). Lane labels (user, agent, notice, untrusted) name `ELane` members.
- `packages/core`: `envelopeOf`, `untrustedEnvelope`, `encodeEnvelopeBody`, `decodeEnvelopeBody` have no outside consumer; they stay unlisted.
- `packages/agent`: `resultDraft`, `parkedDraftOf`, `draftsFor`, `DiscoveryToolsRegistry`, `deferredListingTextOf` have no outside consumer; they stay unlisted.
- `packages/observability`: `PosthogTracer`, `PosthogTelemetry`, `serverTraceOptions`, the `ATLAS_TELEMETRY*_ENV` constants have no outside consumer; they stay unlisted.
- `packages/control`: `/testing` re-exports only the five conformance suites the README names (`src/testing/index.ts`).
- `plugins/web`: `web_fetch` timeout 30 s, 90 s with `render`, at most 120 s (`src/pod/read/jina-reader.ts:7,27`, `src/pod/fetch-page.ts:24-26`).
- `packages/models`: `CodexModelsCatalogue` takes a `CredentialPort` directly; only `codexCatalogueFor` builds one from `login` (`src/listing/codex-models-catalogue.ts:41–48`, `src/listing/codex-login.ts:13–36`).
- `packages/protocol`: tunnel stop and registration use monotonic time (`apps/daemon/src/ops/previews/tunnel-clock.ts:25–26`, `tunnel-supervisor.ts:265–280`).
- `packages/client`: `BrowserGrouping`, `browserTabOf`, `BROWSER_TOOL`, `coalesceBrowserRuns`, `NO_TOOL_OUTPUTS` have no outside consumer or entry point; they stay unlisted.
- `packages/client`: the `designer` agent type needs no line; roles come from `PAGE_ROLES` (`src/settings/model-roles.ts:26`).
- `packages/host`: exec delivery 10 s grace and resume from the last byte (`src/calls/exec-delivery.ts:5,35-40`).
- `packages/control`: a page with `onlySeqs` or `onlyTypes` skips `extendPastCommit` (`src/read-events.ts:185-188`).
- `packages/core`: `FileChangeCounter.add` returns `true` for a new path with no line change; the totals still change (`src/diff/files-changed.ts:22-33`).
- `packages/models`: "the five `CatalogueSource` entries" holds after catalogue regenerations (`GENERATED_MANIFEST.providerCount` is 5).
- `packages/model-runtime`: the Kimi K3 Fast deadline runs only from the first reasoning chunk to the first text or tool call (`src/first-output.ts:33-40`).
- `packages/github`: "up to four commits in one GraphQL call" is `RECENT_COMMIT_COUNT` (`src/github-recent-commits.ts:11`); `ECommitChecks`, `RecentCommitAuthor` have no outside consumer.
- `packages/host`: without `SessionRuntime.filesReadyGate` the resource refresh waits on `workspaceGate` by design (`src/holder/plugin-contexts.ts:110`); the idle-release wait ignores a failed restore (`src/holder/context/context-restore-gate.ts:61-66`).
- `packages/previews`: a `Creating` row older than the 120 s claim lifetime is retried (`src/preview-claim.ts:4,17-30`).
- `packages/client`: `succeeded` in `transcript/tool-runs.ts` has no outside consumer; it stays unlisted.
- `packages/protocol`: the new `browserViewportSchema` and `browserFrameLoadSchema` are covered by the tab-workspace line.
- `packages/tool-view`: `succeeded` is `true` for an open call on purpose; it means "not known to have failed" (`src/tool-runs.ts:73-74`).
- `packages/ui`: `VIEWPORT_PRESETS`, `formatViewportParam`, `rotateViewport` and `IconArt` have no outside consumer; they stay unlisted.
- `packages/client`: `OverlayBlock`, `ThreadPublisher` are imported only by specs; they stay unlisted. (`FollowedSessionList` now has product consumers and is listed.)
- `packages/core`: about 900 exports with outside importers stay unlisted on purpose; list only what a consumer needs (Keep it lean).
- `packages/host`: `POD_RESTART_TIMEOUT_MS`; `packages/plugin-sdk`: `EMPTY_POD_RESOURCES`; `packages/github`: `EGithubHttpStatus`, `EGithubHttpCategory` have no outside non-spec consumer.
- `packages/control`: `readCheckpoints` gives up to three headers while `writeCheckpoint` keeps a fourth deep row (`src/checkpoint-ops.ts:48`).
- `packages/host`: "`record*Ms` times" holds; the tracer appends `Ms` (`packages/observability/src/trace/trace.port.ts:211,238`).
- `plugins/skills`: the usage example's unimported `skillCloudPort({ env: hostEnv })` is the real caller (`apps/api/src/agent/config/skills.ts:117`).
- `packages/tool-cards`: the default group summary strips a leading `", "` from `formatter.measure(views)` (`src/tool-group-card.tsx:29-30`); the claim stands.
- `packages/protocol`: the README leaves `button` off `drag` on purpose. The schema accepts it (`src/browser-action-applies.ts:88-92`), but the Mac app always drags with the left button (`packages/browser-engine/src/browser-action-drag.js:73-98`).
- `packages/bun-test-incremental`: the `run` command is documented on purpose; the code is broken, not the README.
- `packages/client`: `workIntervalsOf`, `coveredMsOf`, `spawnWorkIntervalsOf`, `WorkInterval`; `packages/core`: `contextNudgeDue`, `contextNudgeText`, `contextReminderText` have no outside consumer; they stay unlisted.
- `commands`: `rewind` and `summarise` are not exported by name; a consumer reads them from `nativeCommands`.
- `packages/agent`: the `Interrupted` flag `committed` comes from `committedSinceLastPrompt`, which calls `committedSinceLastMessage` (`src/loop/turn-reads.ts:15-22`).
- `packages/agent`: `TurnPlacements` records one `upload-placement` fact per answered file, `Missing` included (`src/loop/turn-placements.ts:203-210`).
- `packages/client`: `EStepEnd` and `ETurnStatus` live in `/channel` since #3888 (`src/channel/signal.ts`, `src/channel/turn-outcome.ts`); wire no longer has them.
- `packages/client`: `sessionLogDeletionsOf` still selects by session after the thread keys of #3891; `sessionOfLogKey` maps a key back (`src/stream/session-log-gc.ts:19,59`).
- `packages/protocol`: "rename" of a terminal is an API input (`terminalRenameInputSchema`), not a daemon op (`src/terminal.ts:59`).
- `packages/control`, `packages/host`: #3885, #3886, #3892 and #3893 change no README claim.
- `packages/api-router`: the `GET` deadline covers the body read; the signal stays on the request (`src/client.ts:98-103`).
- `plugins/instructions`: "declares no views" holds; the two host views are a separate slot (`src/core/index.ts:8-14`).
- `plugins/mcp`: `themedIconOf` returns `undefined` only when no variant exists, so "always fills both slots" holds (`src/core/icon-contrast.ts:81-95`).
- `packages/client`: about 35 row and port types with outside consumers (`ArrivingStep`, `BootStepView`, `McpServerDraft` and the like) stay unlisted (Keep it lean).
- `packages/wire`: `createBootReporter`, `bootStepsPostSchema`, `foldBootSteps`, `bootAttemptsOf`, `podStatusSchema`, `podResize*Schema` and wire's own `EPodState` have no consumer outside wire; they stay unlisted.
- `packages/bun-test-shims`: only `stubGlobal` and `unstubAllGlobals` have importers; the other shims stay listed, because each spec can use them.
- `packages/ui`: the blank `Import` cells under `@dltech/atlas-ui/lib/*` continue that row.
- `packages/session-details`: the types its functions return stay unlisted; the signatures name them.
- `packages/core`: `mcpTaskEndedBlock`; `packages/control`: `McpTaskDraft`; `packages/protocol`: `CallLedger` are not exported; do not name them.
- `packages/client`: hydration is bounded at six seconds, a restore that never settles included (`src/stream/follower-hydrate.ts:10,27-42`).
- `packages/protocol`: the long browser action line stays; `docs/mac-browser-pane.md` lacks its locator, `offset` and `files` facts.
- `packages/plugin-sdk`: "seven slots" is right; `hostViews` is an optional eighth (`src/plugin.ts:14-22,39-47`).
- `packages/pods`: it still owns the cloud `SandboxProvider`; #3922 moved only the SDK contract (`src/sandbox/sandbox-provider.ts:62`).
- `packages/protocol`: `writeFile` runs its remove in a `finally`, but after a rename no staged file is left, so "when the write or the rename fails" stands (`apps/daemon/src/ops/files/write-file.ts:33-38`).
- `packages/protocol`: a client below stream version 7 gets one MCP task link, and below 6 the words in `statusMessage` (`src/stream-constants.ts:10-13`, `apps/api/src/agent/stream/view-frame.ts:18-39`).
- `packages/client`: the names under "Read a tool call" and the fold names come from `/transcript`, which re-exports `@dltech/atlas-tool-view` (`src/transcript/index.ts:1`).
- `packages/core`: the automatic summary limits (70% of the window, 5% or 50k growth, batches of eight, one retry) match `src/budget/summary-policy.ts:1-24` and `src/compaction/split-decision.ts:36`.
- `packages/pods`: `seedStatus` is a method of the exported `Agent37InstanceIds` type (`src/sandbox/agent37/agent37-instances.ts:21-29`).
- `packages/db`: the importer list omits `plugins/github`; only its spec imports the package.
- `commands`: `ROTATE_TIMEOUT_MS` covers every attempt; one timeout signal is made before the retry loop (`src/rotate/pod.ts:26,138`).
- `packages/plugin-sdk`: `sandboxReady` is the refresh round's resolve-only `planned` promise, so "absent" and "settles" are exact (`packages/host/src/holder/plugin-resource-sync.ts:167-203,276`).
- `packages/protocol`: "the caller also routes an `invoke` again" after `EPodCallFailure.TimedOut` is right (`packages/host/src/holder/pod-route/pod-router.ts:194-204`). `diedWithin` and `branchSetsUntil` are not exported from `/testing`.
- `packages/client`: "a new store gets a new ID after eviction" means the browser dropped the whole database; a schema upgrade keeps the ID since #3983.
- `packages/host`: `PodCallTimeoutError` has no importer outside the package; it stays unlisted.
- `packages/github`: the reconcile, fold, tally, claim and run-poll helpers have no outside consumer; `buildPrApplyWiring` and `GithubPollSweeperService` run them, so they stay unlisted.
- `packages/control`: `readEventsByBytes`, `EventSegment`, `ReadEventsByBytesParams` stay unlisted; only the Postgres store implements the hook. "One page in one statement" (#3995) is the store read; `extendPastCommit` can add one.
- `packages/host`: the shared commit covers only `tool-dispatched` and `fact-recorded` appends (`src/holder/record/append-lane.ts:11-17`), as the README says.
- `packages/protocol`: the other `STREAM_*` limits, `EChangeFileStatus`, `EChangeSide`, `EWithdrawRefusal` and `ECommandState` stay unlisted (Keep it lean).
- `packages/tool-view`: "parallel calls never wait for each other" holds; such a call waits only for a call that runs alone (`src/tool-starts.ts:12-24`).
- `plugins/crew`: "a stop the operator asked for wakes you at once" holds; only a stop by the model counts as clean and is held (`packages/core/src/agents/ending-hold.ts:21-29`).
- `packages/wire`: `BOOT_STEP_EVENT_TYPE` has no producer left; recorded v1 threads still carry it (`packages/client/src/transcript/events-from-wire.ts:12`).
- `packages/wire`: `wireThreadSchema` and `wireSessionNodeSchema`; `packages/ui`: `canSend`; `packages/agent`: `STOP_GRACE_MS` have no outside non-spec consumer; they stay unlisted.
- `packages/core`: `coverageOf`, `isPolled` and `installUrlOf` are members of the repo tracking reader, not exports (`src/github/repo-tracking.ts:38-40`).
- `packages/protocol`: "any file up to 100 MB" for a download is `SINGLE_PUT_BYTES` (`packages/core/src/uploads/limits.ts:1`).
- `packages/client`: `CommandOutputText`, `NO_COMMAND_OUTPUT`, `SummaryWrittenEntry`, `PlacedSummaries`, `boundaryIdOf`; `packages/github`: `renewBacklogPullTargets` have no outside consumer; they stay unlisted.
- `packages/host`: a `foreground` window needs no capability check since #4032 (`src/calls/ports/process.ts:128-133`).

## Runs

### 2026-11-23

- Window: 74 h (Monday). All 45 in-scope READMEs changed. Rotation: `packages/media`, `packages/memory`.
- Corrected 30 READMEs. Most fixes: names that no longer exist (`GithubEventFilter`, `GithubPrStreamRouter`, `graphOf`), usage examples that did not compile, and omitted public exports.
- `/rotate` added to `commands/README.md`. Pod-call routing and read holds added to `packages/host/README.md`.
- Possible bugs: `plugins/github` `SUBSCRIPTIONS_VIEW` has no registration; `plugins/memory` description limits 200 and 300 disagree.

### 2026-11-24

- Window: 26 h. 31 changed READMEs. Rotation: `packages/models`, `packages/notifications`.
- Corrected 27 READMEs. Most fixes: omitted public exports, two usage examples that did not compile (previews, protocol) and one that cited a deleted file (observability).
- Removed names that no longer exist or are not exported: `CONTEXT_MIRROR_MAX_BYTES`, `ContextMirror`, `describeControlPlaneContextFiles`, `buildRoutineGraph`.
- Possible bugs: `plugins/github` `SUBSCRIPTIONS_VIEW` still unregistered; `operator.input` fragment reaches sub-agents that cannot call the tool; `composePodCommands` returns no commands without `ctx`.

### 2026-11-25

- Window: 26 h. 40 changed READMEs (v1 deletion, `v2` prefix removal, `apps/trigger` flatten). Rotation: `packages/observability`, `packages/plugin-sdk`.
- Corrected 28 READMEs. Most fixes: paths under the deleted `apps/trigger/src/trigger/` and `apps/api/src/trigger`, omitted public exports, and `v2` wording.
- Usage examples that did not compile: previews (`livePreviewPeersOf`), web (`jinaKey` is a function), classifier, wire. Removed `takeBack`, `serve-env`.
- Possible bugs: `SUBSCRIPTIONS_VIEW` still unregistered; github subscribe reasons name a `subscribe` tool; `applyServePriority` has no caller; `SessionStreamOlderPage` is not exported.

### 2026-11-26

- Window: 26 h. 38 changed READMEs. Rotation: `packages/pods`, `packages/previews`.
- Corrected 16 READMEs. Most fixes: omitted public exports (`readPodStopBusy`, `sealPreviewTunnel`, `parkPod`, `sessionBootViewOf`, `validateMediaBytes`, quick-stop restores, core retention and shell names) and the new project group layer (skills, mcp, wire).
- Removed names a consumer cannot import: host `readKey`, `planStep`, `stepDigestOf`, `crashSettleOf`; previews `PreviewTunnelClaims`.
- Possible bugs: `SUBSCRIPTIONS_VIEW` still unregistered; `applyServePriority` and `SERVE_MEMORY_RESERVE` have no caller; `putMemory` skips the body limit; api-router does not export `ApiCredentials`.

### 2026-11-27

- Window: 26 h. 9 changed READMEs. Rotation: `packages/protocol`, `packages/sandbox` (no drift).
- Corrected 10 READMEs. Most fixes: omitted public exports (core boot steps and `contextWindowLabel`, host `trace` and `timings`, protocol `/testing`, models `CatalogueProvider`).
- Wrong claims: protocol usage `age` and egress projection, services `publicUrl` starts its service, observability `featureForTool` class.
- Removed services `serviceHandlerOf` and `src/pod/commands.ts`, observability `src/ports.ts`.
- Possible bugs: host `PrepareSpan.timingsOf` lets host timings overwrite a runtime timing of the same name.

### 2026-11-30

- Window: 74 h (Monday). 29 changed READMEs. Rotation: `packages/schedule`, `packages/syntax`.
- Corrected 30 READMEs (`packages/db` had no drift). Most fixes: omitted public exports (client settings scopes, core browser-return and naming, control `/postgres` and `/s3`, wire boot and sign-in schemas, pods sandbox names) and wrong signatures (`traceTurn`, `serverObservability`, `mcpServersInputOf`, `createPkcePair`).
- Wrong claims: host disk grow throttle (10 min), sessions spawn limits (2 MB, 4 MB), instructions `project` option, pods `uniqueScopes`, client `pollUntilSettled`, wire sandbox wrapper.
- Possible bugs: services `previews-ready` has no producer; services resume can start a `needs` service twice; `SUBSCRIPTIONS_VIEW` still unregistered.

### 2026-12-01

- Window: 26 h. 37 changed READMEs. Rotation: `packages/models`, `packages/notifications` (no drift).
- Corrected 23 READMEs. Most fixes: omitted public exports (core agent37 disk caps, protocol cloud-changed bus, wire MCP icon schemas, client tool-call readers and `ECapability`, ui `McpServerMark`, control row types) and host view slots (instructions, services, shells, skills).
- Wrong claims: skills suggestion on the first step, mcp `data:` icon rule, wire OAuth `surface`, control title-only search, operator events nothing records, crew worktree drafts, plugin-sdk optional count.
- Removed host `RecordLoadReport`, `ERecordLoadPath`, `CheckpointWriter` and crew `CrewRoom`.
- Possible bugs: `SUBSCRIPTIONS_VIEW` still unregistered; `skillSuggestionStateOf` has no caller; host `SessionRuntime.cloudChanged` is set by the host on a factory-built runtime; `previews-ready` has no producer.

### 2026-12-02

- Window: 26 h. 29 changed READMEs; skipped `plugins/github` (#3385) and `plugins/skills` (#3387). Rotation: `packages/observability`, `packages/plugin-sdk`.
- Corrected 18 READMEs. Most fixes: omitted public exports (core diff and GitHub PR areas, `filesChangedOf`, `programNameOf`; github `buildPrApplyWiring`, `GithubFillTokens`; protocol session browser; ui preview and image exports) and main-thread-only fragments (crew, memory, sessions).
- Wrong claims: host `HeldObservation` methods not exported, mcp `signInResolutionsOf` result, operator tool classes tier, ui `lib/shiki-core` reader, core `announces`.
- Possible bugs: web `web_fetch` cache hit drops the selector `note`; github run selector encoding defined three times; api-router `ApiCredentials` not exported; `previews-ready` has no producer.

### 2026-12-03

- Window: 26 h. 38 changed READMEs; skipped `packages/client` (#3444). Rotation: `packages/db`, `packages/github`.
- Corrected 20 READMEs. Most fixes: omitted #3410 rewind surface (core, commands), #3429 artifacts surface (artifacts, wire, plugin), mcp reconnect and sign-in wake, `CREW_TOOLS`/`MEMORY_TOOLS` tier.
- Wrong claims: artifacts tools "deleted with v1", host `SessionHolder` example without `foldVersion`, commands surface profiles, `tracedTurnDeps` `firstToken`. Left the core `skills` line to #3451.
- Possible bugs: a second mcp sign-in for one server overwrites the open card; `POD_START_FAILED_TITLE` defined twice (ui, session-details); `ApiCredentials`, `previews-ready` still open.

### 2026-12-04

- Window: 26 h. 27 changed READMEs; skipped `packages/client` (#3495, #3498). Rotation: `packages/host`, `packages/jobs` (no drift).
- Corrected 17 READMEs. Most fixes: omitted #3471 pod power and status-refresh exports (core), #3483/#3484 `EToolChoice` and `ToolOutcome.usage` (core), #3490 terminal exit and socket env exports (protocol, pods), stream `writeError`/`hydrateError` (wire, api-router), rail `jumpToId`/`topInset` (ui), mcp `McpCloudRow`, `MCP_VIEW`.
- Wrong claims: previews reconcile always writes ingress, session-details lease fallback, `/summarise` default boundary, `runningAgents()` count, hook budget per phase, host provider owner.
- Possible bugs: github ci-watch refusal names a `subscribe` tool (`plugins/github/src/pod/ci-watch-hook.ts:22`); `SUBSCRIPTIONS_VIEW`, `ApiCredentials` still open; `filteredToolRegistry` `maxEffect` unused.

### 2026-12-07

- Window: 74 h (Monday). 20 changed READMEs. Rotation: `packages/schedule` (no drift), `packages/session-details`.
- Corrected 9 READMEs. Most fixes: omitted exports (agent `TracedClassifier`, core `currentContextEvents`, `RotationSettings`, `activeStartFailure`, `DEFAULT_CONTEXT_TONE_THRESHOLDS`, ui `ai/context` tone, `lib/mermaid-*`, `hooks/use-color-scheme`, media `/sharp` `assertPhotoInput`), and rotate `context-loaded` carry (commands).
- Wrong claims: memory `memoryIndexHook` not exported, github `prStreamFrames` merged with mailbox steps, session-details `sandbox` optional.
- Removed bloat: api-router web-internal skills client and history, github filter history, session-details reason line.
- Possible bugs: `ApiCredentials` and `SessionStreamOlderPage` still not exported from api-router.

### 2026-12-08

- Window: 26 h. 20 changed READMEs (`plugins/quality` deleted). Rotation: `packages/syntax` (no drift), `packages/ui`.
- Corrected 3 READMEs: agent after-tool capture removed with the quality plugin, protocol `EStreamBrowser` source and reason clause, ui `lib/shiki-core` entry point.
- No possible bugs found.

### 2026-12-09

- Window: 26 h. 10 changed READMEs. Rotation: `packages/ui-native`, `packages/wire` (no drift).
- Corrected 3 READMEs: client prompt rail exports, ui-native `TextSpan` props, web `web_fetch` render timeout (90 s).
- Left to #3603 (claims the README): api-router `follow` input omits `cacheStore?` (`src/stream.ts:20`).
- Possible bugs: `ApiCredentials` and `SessionStreamOlderPage` still not exported from api-router.

### 2026-12-10

- Window: 26 h. 12 changed READMEs; skipped `packages/core` (#3616). Rotation: `plugins/artifacts` (no drift), `plugins/crew`.
- Corrected 9 READMEs. Most fixes: #3607 routine form exports (client), `follow` `cacheStore?` (api-router), #3612 additional-repo touch and two host views (instructions), `SessionArchive` `refused` (plugin-sdk).
- Wrong claims: pods retired grace from `archivedAt`, wire `EConfigLayer` `repo` layer, models `defaultMainModelOf` fallback, crew example named a built-in type, mcp `rowsOf` tier.
- No drift: control, host, artifacts, ui-native, web. No new possible bugs.

### 2026-12-11

- Window: 26 h. 15 changed READMEs plus `plugins/sessions` (#3629 archive). Rotation: `plugins/github`, `plugins/images` (no drift).
- Corrected 2 READMEs: core `EConfigLayer` order ends at `project`, #3629 `ARCHIVE_STOP_PAYLOAD`/`isArchiveStopPayload`, #3616 text clips (`clipCodePoints`, `clipText`, `oneLine`, `codeSpanRanges`); github `TRACKING_TARGET_TTL_MS`, `labelOf`/`runLabelOf`.
- Removed github `PULL_REQUEST_NOTICES` (not exported from `/pod`). Dropped `packages/client` from the claim for #3635 (no drift).
- Possible bugs: github ci-watch refusal still names a `subscribe` tool; `SessionStreamOlderPage` still not exported from api-router.

### 2026-12-14

- Window: 74 h (Monday). 17 changed READMEs. Rotation: `packages/media`, `packages/memory` (no drift).
- Corrected 10 READMEs. Most fixes: #3648 envelopes (core `ToolOutcome.envelope`, lane section; web intro), #3644 model-runtime (`tracedLanguageModel` args, fast refusal, credential, media exports), client #3654/#3659/#3662 (`lifecycle?`, routine search and groups), sdk `webPlugin` options.
- Omitted exports added: agent `RetryDeps`, `ModelWaitObserver`, `ThreadTreeSpend`; control routine row types; host link frame types; observability `recordsOutsideTrace`, `POSTHOG_KEY`/`POSTHOG_HOST`.
- Open: about 120 `@dltech/atlas-client` exports with outside consumers are still unlisted (stream staged outcomes, crew subagent helpers, settings constants, transcript live steps). Check them in a rotation run.
- Possible bugs: `ModelWaitObserver.blocked` has no caller; model-runtime "reads no clock" but `src/auth-repair.ts:8` and `src/providers/codex-turn-state.ts:27` call `Date.now`.

### 2026-12-15

- 26 h, 26 commits, 17 changed directories. Rotation: `packages/model-runtime`, `packages/models`. Skipped core (#3690). Sent the wire example and other findings to #3695.
- #3698 corrects 15 READMEs. Client: held endings, SQLite, speech settings, send outcomes, live steps and settings helpers. UI: brand fallback, group state and divider labels.
- Corrected host keys and spans, model ownership, transport limits and plugin contracts. Trimmed option lists, duplicate facts, private paths and extra examples.
- Possible bug: `bun-test-incremental run` passes `run` to `modeFromEnv`, which refuses it (`src/bin.ts:22–27`, `src/config.ts:5–34`).

### 2026-12-16

- 26 h, 30 commits, 30 changed directories plus `plugins/memory`. Rotation: `packages/notifications`, `packages/observability`.
- #3730 corrects 23 READMEs: archive pages, failure actions, turn results, plugin contributions, notification transports and telemetry.
- Left `core` to #3725, `bun-test-incremental` to #3726 and `control` to #3729.
- Possible bugs: `bun-test-incremental run` still fails. `web_fetch` may omit the selector miss on a cache hit (`plugins/web/src/pod/fetch-tool.ts:213–216`).

### 2026-12-17

- 26 h, 36 commits, 22 changed directories (left out README-only #3730). Rotation: `packages/plugin-sdk`, `packages/pods`.
- #3765 corrects 10 READMEs: sdk plugin list and `close()`, core prompt context and `awaited` hooks, pods Agent37 client, run rows and the singleton rule, web Mac pane browser fragment.
- Also: agent core-owned types, client `working` on `assembleTranscript`, ui `BrowserActionView`, plugin-sdk `PARENT_ADDRESS`, crew `agent-say:` client id, mcp `/core` tier.
- No drift: commands, host, control, protocol, model-runtime, models, bun-test-incremental, github, instructions, memory, services, shells, skills.
- Possible bugs: `bun-test-incremental run` still fails; `web_fetch` cache hit drops the selector note; sdk `engines.node` is `>=20` but needs 22 (`packages/sdk/scripts/write-dist-manifest.ts:82`).

### 2026-12-18

- 26 h, 36 commits, 19 changed directories. Rotation: `packages/previews`, `packages/protocol`. Left `core` to #3800 and `wire` to #3799.
- #3802 corrects 12 READMEs: github `liveUntil` grace, workflow poll reads and `readRepoTracking`; control and pods `meterMany`; ui sub-agent group default open and `RunCollapse`; host `filesReadyGate`.
- Also: client `settled`, protocol routine schemas and presence TTL, sdk `snapshot()`, session-details PR `title`, bun-test-incremental inert manifest fields; removed commands `fallbackBriefOf` and a previews file path.
- No drift: model-runtime, models, ui-native, plugins/github, plugins/web.
- Possible bugs: `bun-test-incremental run` still fails; sdk `engines.node` `>=20` still open.

### 2026-12-21

- 74 h (Monday), 47 commits, 24 changed directories. Rotation: `packages/classifier` (no drift), `packages/client` (N is 50 with the new `tool-view` and `tools`).
- #3845 corrects 13 READMEs. New `tool-view` and `tools` READMEs named APIs that do not exist (`ReadFileTool`, `AtomicWrite`, `PathLock`) and examples that did not compile.
- Also: pods SDK sandbox provider and control plugin list, core artifact AI credential and compaction, agent `endsTurn`/billed cost, client unlisted exports (closes the 2026-12-14 item), observability `otelTracer`, model-runtime settings, sdk `close()`.
- No drift: protocol, wire, api-router, host, plugin-sdk, models, bun-test-incremental, crew, skills, web, plugins/artifacts.
- Possible bugs: `bun-test-incremental run` still fails; `web_fetch` cache hit drops the selector note; api-router `ApiCredentials`, `SessionStreamOlderPage` not exported; sdk `engines.node` `>=20`.

### 2026-12-22

- 26 h, 15 commits (left out README-only #3845), 12 changed directories. Rotation: `plugins/skills`, `plugins/web` (N is 51 with `tool-cards`).
- #3862 corrects 10 READMEs: client #3850 error codes and `prepare()`, ui `WorkSummary` `title` and `languageOfPath`, tool-cards props, formatter and three smoke variants, tool-view hooks, protocol batch steps, wire `cacheStore` and the 0017 link.
- Also: skills write refusals and `skills-changed` rows, web tool schemas, core Cloud setting codec, wire `EStepEnd` and rotation state, sdk `stop()`; removed sdk `LoopTurnRunner` and core `SESSION_VIEW_VERSION`.
- No drift: control, host, models, bun-test-incremental.
- Possible bugs: `bun-test-incremental run` still fails; `web_fetch` cache hit drops the selector note; sdk `engines.node` `>=20`; protocol allows `button` on `drag`, but the Mac app always drags with the left button.

### 2026-12-23

- 26 h, 21 commits (left out README-only #3862), 15 changed directories. Rotation: `commands`, `packages/agent` (N is 51).
- #3887 corrects 9 READMEs: sdk `node:sqlite` store, sink cursor condition and store exports; host `NotifyDispatch` moments; commands turn wait; control `threadOwnerOf` handle; wire `surface`; agent `TurnDeps.dispatch` and the 5000 ms hook budget.
- Bloat: client and core helpers with no outside consumer, the second list of command names, the second sessions client-slot rule, sdk mirror-script details. Split the long sdk Owns bullet.
- No drift: protocol, models, model-runtime, bun-test-incremental, crew, memory, routines.
- Possible bugs: `bun-test-incremental run` still fails; protocol `button` on `drag` has no effect; a bare `/rename` with no suggestion throws a plain `Error` (`commands/src/rename/control.ts:16`); sdk `engines.node` `>=20`.

### 2026-12-24

- 26 h, 17 commits (left out README-only #3887), 17 changed directories. Rotation: `packages/api-router` (no drift), `packages/artifacts` (N is 51).
- #3909 corrects 10 READMEs: protocol `fetchToFile` temporary file and `MAX_TERMINALS`; db `truncateAll` schemas; artifacts `selectFiles` (no publish calls it); wire `/web` contents and enum owners; agent `TurnDeps.uploads`.
- Also: client Cloud group wording and row types, instructions nested helpers, mcp `mcpSpecSchema` and `McpServerIcon`, skills `SkillListRow`. Bloat: the second "Chrome stays open" fact (web), the dead-host reason (agent).
- No drift: core (sampled, all names resolve), control, host, observability, models, model-runtime, plugins/artifacts, services.
- Possible bugs: `bun-test-incremental run` still fails; bare `/rename` plain `Error`; sdk `engines.node` `>=20`; `@dltech/atlas-artifacts/node` has no caller outside its specs.

### 2026-12-25

- 26 h, 19 commits (left out README-only #3909), 20 changed directories. Rotation: `packages/bun-test-incremental` (no drift), `packages/bun-test-shims` (N is 51). Left `sdk` and `pods` to #3922.
- #3927 corrects 11 READMEs: tools ports (`AgentFileSystemPort`), tool-cards and client text for a call that waits (#3917), core `latestCheckAttempts` and `pullStateOfSample` (#3906), github fail-fast verdict, model-runtime `card` and `auth`, ui tab `favicon`, mcp `mcpTransportSchema`, wire `/web` contents, shims example.
- Bloat: the wire boot reporter and pod status exports that nothing imports; `ThreadTx.readOpenCallSeqs` (control).
- No drift: agent, api-router, db, host, models, tool-view, plugins/artifacts, images, skills.
- Possible bugs: `bun-test-incremental run`, bare `/rename` and sdk `engines.node` still open; `ToolEditCard` ignores `defaultOpen` and `onDecision`; `fake-timers.ts` in `apps/api/test` and `packages/github` copies the shims.

### 2026-12-28

- 74 h (Monday), 26 commits, 19 changed directories. Rotation: `packages/classifier`, `packages/client` (N is 51).
- #3955 corrects 15 READMEs. Wrong claims: host `checkpoint()`, control `STATUS_EVENT_LIMIT`, client pod phases, classifier key lifetime and refusals, mcp 401 retry and `modernServerOf`, pods `error` seed, protocol `tabs`, sdk live `error` chunk, sessions files-only spawn, session-details example.
- Bloat: the enum and field dumps of the #3945 MCP task lines (core, client, protocol), session-details type list, `CallLedger`, db option lists, plugin-sdk repeated rules.
- No drift: api-router, bun-test-incremental, models, observability, wire.
- Possible bugs: legacy MCP HTTP asks for a sign-in on a token outage (`plugins/mcp/src/pod/http.ts:116`); session-details matches a subscription by PR number only (`src/subscription-rows.ts:80`); core labels its own "no question given" as server text (`src/mcp/task-copy.ts:22`).
- Unproven: the daemon startup prune may remove a running journal before recovery (`apps/daemon/src/disk-store.ts:162-197`).

### 2026-12-29

- 26 h, 26 commits (left out README-only #3955), 21 changed directories. Rotation: `packages/commands`, `packages/control` (N is 51). Left `host` to #3976.
- #3980 corrects 9 READMEs. Wrong claims: core `rotationPromptIds` and `transcriptForWindow`, client `schedulePreviewOf` arguments, control `readDigestViews` is on the transaction, protocol `fetchToFile`, commands `writeSummary` and an example that did not compile.
- Omissions: core `transcriptWithin`, `rotateNow` `windowTokens`, `CommandContext` `visibility()`/`windowTokens()`, client `once` and `rewindPointsOf`, pods names that moved to core (#3951), mcp task deadline, ui `help-tip`, `run-failed-marker`, `notice-scroll`.
- No drift: agent, api-router, db, github, models, observability, schedule, sdk, ui-native, routines, skills.
- No new possible bugs.

### 2026-12-30

- 26 h, 15 commits (left out README-only #3980), 8 changed directories. Rotation: `packages/core`, `packages/credentials` (N is 51). Left `core` to #3990 and `pods` to #3992.
- #3993 corrects 6 READMEs. Wrong claims: host push queue (#3987), prepare `cloud` facts, `newKey`/`systemTimers`, summary on sub-agent threads; protocol `StreamParseResult`; mcp `stdio` wait (#3984); client `toolOutputs` limit.
- Bloat: host `HeldRotation`, `AutoSummary`, `summarySpan` and `summary-*.ts` names; plugin-sdk hook budget owner; credentials repeated rule.
- Open for `pods`: `ShapeUnknown` also needs an unknown desired shape (`src/pods/pod-disk-resize-request.ts:54-67`); `agent37EnteredStatusAtMsOf`, `isAgent37Missing`, `agent37DiskOf`, `AGENT37_POD_SESSION_KEY`, `waitForAgent37Instance` are unlisted; the daemon deadline is stated twice.
- No drift: control, models. No new possible bugs.

### 2026-12-31

- 26 h, 12 commits (left out README-only #3993), 12 changed directories. Rotation: `packages/db`, `packages/github` (N is 51). Left `core` to #4004 and `wire` to #4005.
- #4006 corrects 6 READMEs. Wrong claims: db deadline error and lock budget, github notices and hook writes, pods `ShapeUnknown`, interrupt reason and `applySandboxStatus` `false`, protocol read retention, tools `/bash`, client `refusalCodeOf` (#3994).
- Omissions: the pods names left open on 2026-12-30, github `handleSupplementaryEvent` and `REQUESTED_SCOPES`, db `DATABASE_POOL_MAX`, tools `/inputs` and PDF reads. Bloat: github helpers with no consumer, reasons in db and pods.
- Open for `core`: `README.md:188` names `split-moments.ts`, `split-text.ts` and `split-facts.ts`, which a consumer cannot import.
- No drift: bun-test-incremental, control, host, models, observability, tool-view.
- Possible bug: `RoutedCallStore` keeps only `<scope>.<n>` reads, so a `read.<id>` plugin read is never saved before a changing op (`packages/protocol/src/engine/routed-call-store.ts:4-6`).

### 2027-01-01

- 26 h, 38 commits (left out README-only #4006), 21 changed directories. Rotation: `packages/host`, `packages/jobs` (N is 51).
- #4048 corrects 6 READMEs: crew `agent_stop` cuts the step, crew and shells posted endings, shells 60 s foreground move and relink reconcile, tool-view `CommandView`, ui `onAttachFiles`, ui-native `KpiCard`, wire `wireEventSchema`. Bloat: the wire API build config.
- Left to #4040, #4043 and #4046: `client`, `control`, `core`, `github`, `host`, `plugin-sdk`, `protocol`, `tools`. The #4048 body holds 13 verified fixes for these (`host` has no drift). Apply them in the next run.
- No drift: agent, api-router, artifacts, bun-test-incremental, db, jobs, media, models, sdk.
- Possible bugs: the `agent_stop` text says the sub-agent ends after its step, but the stop aborts the step (`plugins/crew/src/pod/stop-tool.ts:18,49`). `bun-test-incremental run`, `ApiCredentials` and sdk `engines.node` still open.
