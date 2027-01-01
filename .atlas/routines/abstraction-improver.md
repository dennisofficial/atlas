# Abstraction improver

## Backlog (ranked)

Items 2 and later come from the 2026-12-23 sweep; recheck callers before you start.
1. Core deed model (`packages/core/src/policy/classifier`: `deed*`, `command/verbs/*`, about 1,400 lines): its one live reader, `repeatableFor` in agent `loop-guard.ts`, only asks whether every `deed.action` is `ReadOnly`. Targets, summaries, cwds and the other 18 `EDeed` values reach no reader. Candidate: a read-only check on `readCommand` segments. Before you start: `claimsDeeds` is public in the SDK (`packages/sdk/docs/tools.md`), and a verb wrongly called read-only makes the loop guard cut real work, so compare both answers over every command in the specs.
2. Credentials `RoutedAccountUsage` (`src/usage/routed-account-usage.ts`): spec-only. With it go core `AccountUsagePort` and `AccountStorePort`; check `AccountDraft` and the usage clients' own callers.
3. Options no caller passes: core `cacheBreakpoints` options, web pod resize `canWait` (+ dead `useResizeConfirmation`), daemon `scanRepos` `maxDepth`, `mcp-add-dialog.tsx` `defaultOpen`/`initialTransport`, mac `defaultDesktopHome` `platformHome`, mobile `onResponse`.
4. API: `browser-return/seal.ts` copies `mcp-oauth/seal.ts`; dead `_core/ports/thread-launcher.ts`, `SandboxPrincipal`/`PodPrincipal`, `client-rate-limit.ts`, `PR_STREAM_HEARTBEAT_INTERVAL_MS`.
5. Dead UI files: mobile `split-panes.tsx`/`use-pane-layout.ts` (`docs/mobile/devices.md` names them), web `changes-memory.ts`. Client `DeltaChannel`/`ThreadPublisher` is spec-only.
6. Low: TUI `clientVersionHeader`/`versionLabel`, `footerLayoutOf`; `useScheme` (ui-native); `screenOnReturn`; control `podDiskGbOf`.

## Ruled out (earn their keep)

- TUI `beaconHeat` — `shimmer-frames.ts:50` uses it for the spinner. Text searches can skip that file as binary.
- Host `childToolsOf` — composes the deny list with tool discovery in the tested order, not a rename.
- `apps/api/src/api/platform/sessions/pod-power.service.ts` `PodPower` type — test seam: `sessions.blob.spec.ts` and `sessions.naming.fixture.ts` pass stub objects through it.
- `apps/api/src/api/platform/sessions/pod-sizing.service.ts` `PodSizing` type — test seam: `sessions.blob.spec.ts` and `sessions.naming.fixture.ts` pass stub objects through it.
- `plugins/services/src/pod/status.ts` `hasEvent` — private, both callers vary `type`; inlining only duplicates the predicate.
- Core `podBusyOf` — `apps/web` `thread-pod-chip.tsx` uses it.
- Core `repoFullNameOf` (`packages/core/src/github/pr-repo.ts`, unified by #3317) — not `normalizedPrRepo`: it keeps case, and `pr-failed-checks-lines.ts` gets webhook `full_name` repos (mixed case possible), so a swap changes the `gh` commands shown.
- `apps/tui/src/ui/stop-guard-model.ts`, `use-exit-guard.ts`, `use-container-guard.ts` — real state machine / key handling.
- `apps/web` `use-is-desktop`, `use-has-native-browser`, `useRouteParam`, sidebar context hooks — own sync-store/decoding/provider logic.
- Single-impl ports with test fakes: `InProcessRefreshLock`, `MediaRegistry`, `SubscriptionSession`, `SandboxWakeBoot`, `sandbox-provider`, `RandomIds`, `ChangeContentStore`.
- `packages/core/src/ports/*.port.ts` that a package binds — DI seams with many bindings. The two account ports in backlog item 2 are not covered.
- `packages/host/src/holder/record/record-adapter.ts` `SessionRecord` — deep.
- `packages/control/src/testing/memory/*` — conformance twin.
- `PromptFragment`, hook base classes — plugin extension points.
- `registryOf<T>`, `createSessionsList`, `command-registry`, `scoped-config.factory`, `github-sweep-scheduler` factories, terminal/key/frame registries — real behavior.
- `thread-stream-adapter.ts` — adds cursor emission.
- `pluginViewOf` — 4 plugin callers, safe own-key lookup + parse.
- `plugins/web` `readerPortOf`/`searchPortOf` — README names them the second-backend seam.
- Wire route-contract schema aliases (`harnessSecretListSchema`, `projectSecretValueSchema`, `skillListRequestSchema`, …) — names are the route contract; feed api-router.
- api `_lib/**/*.contract.ts` `export *` barrels — `apps/api/AGENTS.md` caller-owned contract pattern.
- pods `sandboxResizerOf`/`sandboxSleeperOf` — specs inject through them.
- core `projections.ts` `…OfState` accessors — the facade apps read through `@dltech/atlas-core`; specs pin it.
- ui `#lib/utils` `cn` re-export — shadcn convention path.
- Documented README surface: mcp `MCP_NAME_PREFIX`, session-details `entryHasConflicts`…, crew `crewOfEvents`/`crewRosterOf`, shells `shellsOfEvents`, ui `highlightCode`.
- Web personal-settings API one-liners (`putSecret`, `deleteMcpServer`, …) — each pairs a named request with `cloudCall`; inlining churns specs for little gain.
- Classifier `decisionsRequestOf` — a rename of core `translateQuestions`, but it pairs with `jevRequestOf`/`decisionsAnswersOf` as the README and `docs/slices/classifier.md` surface.
- Observability `otelTracer` — the SDK builds it from its public `otel` option.
- Core diff `headerless` and tools grep `followSymlinks` — the SDK passes them.
- Control `ContextContentStore` — an empty subclass, but a separate DI token with its own bindings.
- Spec seams: `apnsTransport` `clock`, db `transactionTimeoutMs`, api `ProjectAccess`, `PreviewTeardownService`, `ProviderKeyHttp`, `renewEveryMs`, `lifetimeMs`, `DaemonOpsDeps` knobs.

## Log

### 2026-11-19

- Swept `packages/` and `apps/` (skipping deprecated, files in open PRs #2368/#2272).
- Flattened `canonicalEvent` (core `record/chain.ts`) and `encodeVisibility` (control `stored-event.ts`), both pure renames of `canonicalJson`; 7 call sites now call `canonicalJson`.
- Pinned with new `core/src/record/__tests__/chain.spec.ts` and `control/__tests__/stored-event.spec.ts`; mutation-checked each.

### 2026-11-20

- Flattened `searcherFor` (`apps/api/src/agent/agent-tools/grep-search.ts`), a pass-through to `ripgrepSearcher`; `grep.ts` now calls `ripgrepSearcher` directly.
- Pinned the full ripgrep argv in `grep-process-port.spec.ts`; mutation-checked by dropping `--hidden`.
- Skipped files in open PRs #2469 and #2465.

### 2026-11-23

- Flattened `isBuiltIn` / `builtInSkill` (`apps/api/src/api/cloud/skills/builtin-skill-source.ts`), renames of `isBuiltInSkillName` / `builtInSkillEntry`; `skills.service.ts` calls the plugin functions directly.
- Existing `skills.router.spec.ts` already pinned all four call sites; mutation-checked each.
- Open PRs #2667/#2658/#2620 touched none of these files.

### 2026-11-24

- Flattened `usePersonalSettings` (`apps/web/src/features/settings/data/personal/use-settings-draft.ts`), a pass-through to `useCloudSettings`; 9 pages now call `useCloudSettings` directly.
- Pinned `useCloudSettings` read/fallback and save-then-reload in new `apps/web/src/lib/__tests__/use-cloud-settings.spec.tsx`; mutation-checked both.
- Open PRs #2801/#2800/#2789/#2749 touched none of these files.

### 2026-11-25

- Flattened `serviceEndingFailed` (`packages/client/src/transcript/service-ended-line.ts`), a rename of core `serviceFailed`; `notice-entries.ts`, `queued-notice-line.ts` and tui `pending-rows.ts` call `serviceFailed` directly; dropped the tui store re-export.
- Pinned the queued `failed: true` case in `queued-notice-line.spec.ts`; existing tui `service-ended-entry`/`pending-rows` specs pin the other two sites; mutation-checked each site.
- Open PRs #2919/#2914/#2913/#2872 touched none of these files.

### 2026-11-26

- Dropped stale backlog items: `exit-guard-model.ts` and `quality/registry.ts` no longer exist on main.
- Removed `FileCapabilitiesPort` and the always-`true` `acceptsFileParts` (core `ports/file-capabilities.port.ts`): no production binding, so the `read` tool's refusal guard never fired; dropped its registry entry and the spec-only `NoFiles` fake.
- Existing `read-files.spec.ts` pins the PDF path; mutation-checked by refusing file types (5 fail). `port-registry.spec.ts` mutation-checked by re-adding the key (typecheck fails).
- Open PRs #3005/#3001/#2968 touched none of these files.

### 2026-11-27

- Flattened six tui drawer wrappers (`accountsCells`, `servicesCells`, `rewindCells`, `shellsCells`, `switcherCells`, `threadsCells`), each `drawerCells(args)`, and six unreferenced `*_INSET = DRAWER_INSET` aliases; components call `drawerCells` directly.
- Pinned the services log wrap (new `services-render.spec.tsx`) and the accounts notice wrap (`accounts-render.spec.tsx`); the other four drawers were already pinned. Mutation-checked all six with width ±8.
- Open PRs #3089/#3071/#2968 touched none of these files.

### 2026-11-30

- Dropped the `normalizedRepo` alias of core `normalizedPrRepo` (`packages/github/src/github-pr-identity.ts`) and the duplicate re-export block in `github-linked-prs.ts`; 23 github files call `normalizedPrRepo` directly.
- Deleted `packages/control/src/repo-name.ts` `repoFullNameOf` and the local copy in `postgres-tracking-targets.ts`; 7 control files call `normalizedPrRepo`.
- Pinned the rule in new `core/src/github/__tests__/pr-repo.spec.ts`; mutation-checked (no lowercase: 3/29/8 fail in core/control/github; no prefix strip: 1/13/1).
- Open PRs #3249/#3250 touched none of these files.

### 2026-12-01

- Dropped stale backlog items: `packages/wire/src/sandbox-sh.ts` and the mcp `toolsSnapshotOf`/`serverIdFor` exports no longer exist on main.
- Folded `factsOfKindsIn` (`packages/host/src/holder/record/record-facts.ts`), a set-of-kinds generic whose only caller passed one kind, into `factsOfKindIn`.
- Pinned value resolution through `factValue` in `record-facts.spec.ts` (new case); mutation-checked kind filter (2 fail) and raw value (1 fail).
- Split backlog item 1: plugin copy is safe but its README line is claimed by #3314; core copy ruled out (keeps case).
- Open PRs #3314/#3313/#3291/#3288 touched none of these files.

### 2026-12-02

- Backlog item 1 changed shape: #3317 moved `repoFullNameOf` into core, leaving `plugins/github/src/core/target-state.ts` re-exporting it with a duplicate spec.
- Dropped the re-export, its duplicate spec block and the README line; `packages/github/src/github-subscription-target-states.ts` imports it from `@dltech/atlas-core`.
- Mutation-checked: core no-strip fails 2 plugin / 10 github / 1 core specs; each github call site alone fails 8 and 2.
- No other open PRs at claim time.

### 2026-12-03

- Ruled out backlog item 1 (`hasEvent`): a private two-caller helper whose callers vary its one parameter.
- Deleted `readPodBusy` (`packages/pods/src/pods/pod-busy.ts`): no production caller; its spec and README line were the only users.
- Its spec assertions now go through `readPodStopBusy`, the production stop reader, which had no pods-level spec.
- Mutation-checked: stop reader on resize rules (1 fail), facts ignoring the setup script (1 fail).
- Open PRs #3444/#3443/#3442 touched none of these files.

### 2026-12-04

- Deleted `fieldChanges` (`packages/client/src/settings/setting-fields.ts`), a pass-through to `diffChanges`, and its web re-export; 2 web and 3 mobile callers call `diffChanges`. README updated.
- Pinned `fieldValuesFrom` and the field diff in new `client/src/settings/__tests__/setting-fields.spec.ts`; mutation-checked diff keeping unchanged keys (1 fail) and no type fallback (1 fail).
- Open PRs #3494/#3493 touched none of these files.

### 2026-12-07

- Deleted `apps/tui/src/store/crew-visits.ts`, a re-export barrel of `@dltech/atlas-client/crew`; `use-crew.ts` imports from the client package.
- Moved its spec next to the code as `packages/client/src/crew/__tests__/visits.spec.ts` (client had none for visits).
- Mutation-checked: in-place mutate (1 fail), null guard (1), `lastVisitOf` always null (4), swapped key (4).
- Ruled out `PodSizing`: typing the field as the class broke two specs that inject stubs.
- Open PRs #3564/#3562 touched none of these files.

### 2026-12-08

- Deleted `filteredToolRegistry` / `FilteredToolRegistry` (`packages/agent/src/tools/registry.ts`): no production caller; one spec and the README used it.
- That left core `permitsEffect` (`tools/effect-order.ts`) with no caller; deleted it and its spec block.
- `deferred-dispatch.spec.ts` now pins the unknown-tool refusal with an empty registry; mutation-checked (name dropped from message: 1 fail). `toToolEffect` spec mutation-checked (lowercasing: 1 fail).
- Swept packages, plugins and apps with three explore agents; backlog rebuilt from their findings.
- No other open PRs at claim time.

### 2026-12-09

- Deleted six dead or spec-only aliases: core `parsePinnedModels`/`encodePinnedModels` (+ wire re-export), wire `contextFilesListReplySchema`/`contextFileReadReplySchema`, `readMentionFileParamsSchema`/`ReadMentionFileParams`, `admitAvailabilityInputSchema`/`AdmitAvailabilityInput`, mcp `mcpRosterRows` (README now names `rowsOf`).
- Three wire specs now assert through the canonical names; mutation-checked each (strictObject→object: 1 fail each; decode fallback `['x']`: 1 fail).
- Open PRs #3603/#3602/#3601/#3600 touched none of these files.

### 2026-12-10

- Dropped five rename aliases: github `HOOK_EVENTS` re-export from the lifecycle service, pods `AGENT37_DAEMON_PORT`, web `buildGroups` (+ unused `buildMemoryGroups`/`summaryToEntry`/`memoryKeyInput` re-exports), web `MAX_HISTORY`, api `assertMcpServerName`.
- Callers and specs use the canonical names (`HOOK_EVENTS` from `github-hook-events`, `DAEMON_PORT`, `buildMemoryGroups`, `MAX_BROWSER_HISTORY`, `assertValidName`).
- New `project-resources.router.spec.ts` case pins the invalid-name 400 on `removeMcpServer`.
- Mutation-checked each site: name check dropped (1 fail), last hook event dropped (1), port +1 (3), history slice +1 (2), native window +20 (2).
- No other open PRs at claim time.

### 2026-12-11

- Inlined pods `sandboxRetirerOf` (`packages/pods/src/sandbox/sandbox-retirer.ts`) into `podRetirerOf`, its only caller; dropped its pass-through `unlink` wrapper and the README mention.
- Pinned `podRetirerOf` in new `sandbox/__tests__/sandbox-retirer.spec.ts` (no credential, live client key + log, unlink, newer instance kept).
- Mutation-checked: guard dropped (1 fail), wrong key (1), log dropped (1), unlink always false (1).
- Open PRs #3630/#3627 touched none of these files.

### 2026-12-14

- Swept packages, plugins and apps with three explore agents; backlog rebuilt.
- Deleted tui `account-meters.ts` (`accountMeterSpans`, `ACCOUNT_METER_CELLS`) and the optional `meters` prop threaded through `Accounts` → `DetailPanel` → `LoginLine`: no caller since the v2 flip (#2791) dropped `use-usage-meters`.
- Pinned the production layout in `accounts-render.spec.tsx` (active login is one line above the actions hint; api-key login renders); mutation-checked by forcing a meter line (1 fail).
- Open PR #3656 touched none of these files.

### 2026-12-15

- Inlined `connectedServersOf` into `bridgeToolsOf` so the bridge no longer imports `resources.ts`.
- Removed unused MCP `mcpCloudPort`, `serversOf`, `toolsSnapshotOf` and `serverIdFor`. The latter two still existed despite the Dec 1 entry.
- Pinned `mcpPod` before a snapshot and with mixed server statuses. Dropping the fallback or the status filter failed one new case each; restored byte for byte.
- Dropped stale wire `channel-wire.ts` from the backlog. No overlapping claims at #3699.

### 2026-12-16

- TUI `SlashMenu` now calls `menuWindow` with `MENU_ROWS` directly. Removed `slashMenuWindow` and both row-count aliases.
- Removed the old `command-menu-model.ts` and its spec. Only the row-count alias had a production caller.
- Pinned shared window bounds, selection movement and the rendered eight-row slice before the change. All six new tests failed under mutations; restored the sources byte for byte.
- No overlapping claims at #3727.

### 2026-12-17

- TUI `FileMenu` now calls `menuWindow` with `MENU_ROWS` directly. Removed `fileMenuWindow`, the `FILE_MENU_ROWS` alias and their two spec cases (`menu-model.spec.ts` pins the window bounds).
- Pinned the rendered eight-row slice and the selected mark in `file-menu-render.spec.tsx` before the change.
- Mutation-checked: rows `MENU_ROWS - 1` (1 fail), index forced to 0 (1 fail); restored byte for byte.
- Open PRs #3759/#3749/#3724/#3722 touched none of these files.

### 2026-12-18

- Deleted five spec-only core exports: `toolSearchTextOf` (pass-through to `toolSearchAnswerOf`), `meterFill`, `toToolEffect`/`TOOL_EFFECTS` (whole `effect-order.ts`), `commandCandidates` and `toggleValueOf`. README updated; web `menu-model.ts` keeps its own command matcher.
- `deferred.spec.ts` and api `registered-plugins.spec.ts` now assert through `toolSearchAnswerOf(...).text`.
- Mutation-checked: limit +1 (2 fail), ranking sort disabled (5 core + 1 api fail); restored byte for byte.
- Open PR #3798 and the bump PRs touched none of these files.

### 2026-12-21

- Dropped four pass-throughs: web `resolveSetting` (→ `resolveCloudSetting`), tui `emphasisBg` (→ `cachedColour`), core `pendingWorkOfTurn` (→ `pendingWorkOfFold(state.turn.work)`), host dead re-export of `turnNotifyFactsOfState`/`TurnNotifyFacts`.
- Ruled out classifier `decisionsRequestOf` (paired README surface).
- Existing specs pin each site; mutation-checked: wordBg→addBg (1 fail), no cache set (1), `query.data` ignored (1), pending `.slice(1)` (1). Restored byte for byte.
- Open PR #3844 touched none of these files.

### 2026-12-22

- Dropped two spec-only aliases: web `recallCollapsedProjects` (→ `recallKeys(COLLAPSED_PROJECTS_KEY)`) and tui `CONTENT_PADDING` (→ `PANEL_PAD`).
- Ruled out api `PodPower`: two specs inject stub objects through it.
- Existing specs pin both; mutation-checked: `present: args.open` (2 fail), panel body `paddingLeft` +1 (5 fail). Restored byte for byte.
- Open PRs #3864/#3863/#3862/#3861/#3859 touched none of these files.

### 2026-12-23

- Swept packages, plugins and apps with three explore agents; backlog rebuilt.
- Deleted the v1 intake scheduler in `packages/agent/src/intake` (`MessageIntake`, `IntakeWakeScheduler`, `retainedSource`, `combineInput`, `waitForInput`, `composeIntake`): 501 lines, no caller on main. The loop takes one `AgentIntake`.
- Pinned the live acknowledge/release contract of `appendPending` in new `loop/__tests__/pending-intake.spec.ts`; it passed before the deletion.
- Mutation-checked: no acknowledge, no release on a failed append, no release on abort (1 fail each). Restored byte for byte.
- `packages/agent/README.md` was held by #3887, so that PR was asked to drop the `composeIntake` line.

### 2026-12-24

- github `transitionsOf` no longer builds CI verdict events: its only caller filtered them out, because the per-head ledger sends verdicts. Removed the `verdictTiming` option, the null `prior` branch, the empty-dedupe-key branch and two private helpers.
- `repoFullName`, `prNumber` and `url` are now required arguments; `PrVerdictTiming` moved to `github-pr-event-policy.ts`, its only user.
- Pinned the stored conflict and merged rows (payload and dedupe key) in `github-delivery.transitions.mergeability.spec.ts` before the change.
- Mutation-checked 14 breaks across both files, each fails at least one case. Restored byte for byte.
- Open PRs #3904/#3903/#3902 touched none of these files.

### 2026-12-25

- Deleted the TUI footer's usage meters (`usage-meters.ts`, `meter-tone.ts`, `FooterContext.meters`) and the `measured` flag with its `ctx ?` read-out: `footerContextOf` is the only production source of a footer context and sets neither.
- `readouts` lost the rungs that differed only in the `full` flag; `readoutCells` and `isMeasured` are inlined.
- Rewrote the footer specs to pin exact drop widths and the em dash; they passed before the change. 33,768 layouts (context, pills, effort, width 0-200) are identical before and after.
- Mutation-checked 13 breaks, each fails at least one case.
- Open PRs #3922-#3928 touched none of these files.

### 2026-12-28

- Web `PullRequestRowItem` lost its unused table layout: `EPullRequestRowLayout`, `cellReveal` and the `layout` prop. `github-section.tsx`, the only production caller, always passed `Row`.
- Deleted the rest of the v1 details card: `table-parts.tsx`, `section.tsx`, `details-model.ts`, `pull-request-rows.ts` and `CrewLoading`. No production caller.
- Pinned the row (watched bell, hidden branch, teammate, queue colour, checks) before the change; 9,216 rendered prop combinations are byte-identical before and after.
- Moved the draft-conflict and unknown-state cases to `packages/session-details` `pull-request-row.spec.ts`.
- Mutation-checked 22 breaks, each fails at least one case. Restored byte for byte.
- Open PRs #3948/#3944 touched none of these files.

### 2026-12-29

- Deleted seven core files with no caller: `execution-location-sink.port.ts` (+ its registry entry), `dynamic-source.ts`, `compaction/preview.ts`, `prompt/coverage.ts`, `replied-grant.ts`, `completed-exchange.ts`, `decisions-presets.ts` (the prototype app has its own copy).
- Deleted `environmentFor`, `classifierModeOf` and the spec-only `crewStanding`, `childThreadTitle`, `agentProgress`, `isPressured`; folded `quotedAgentIntent` into `agentLabel`.
- The `crewStanding` cases now go through `standingsOfCrew`; the `agentProgress` cases moved to host `child-progress.spec.ts`, where the live `progressOf` had no count spec. Both passed before the deletion.
- Mutation-checked 22 breaks plus the registry key (typecheck fails); every changed case fails at least once. Restored byte for byte.
- Reopened the port registry ruling: its stated reason (many bindings) is no longer true on main.
- Open PRs #3976/#3971 touched none of these files.

### 2026-12-30

- Deleted the v1 port registry (core `ports/registry.ts`, observability `ports.ts`): no composition filled it. With it went seven ports that only the registry named: `EventLogPort`, `JudgePort`, `NoticePort`, `SecretsPort`, `ThreadReadCursorPort`, `WorkspaceFactsPort`, `WorkspaceIdentityPort`. `Brief` moved into `brief.ts`, its only user.
- Deleted two specs: one was type-only, the other tested a fake it built itself. `stamping.spec.ts` still pins `stampEvent`; mutation-checked (fixed `seq`: 1 fail), restored byte for byte.
- Core's runtime exports lose exactly those seven names; the daemon bundle is byte-identical, so no daemon restarts. Every workspace that uses an Atlas package typechecks.
- `docs/slices` and older decisions still name the registry: they are dated plans that also cite the deleted harness.
- Open PRs #3991-#3997 claimed none of these files.

### 2026-12-31

- Deleted the first half of the unused v1 tool-call judge in core: `adjudicate`, `brief`, `benign`, `critique`, `remedy`, `undoing`, `from-events`, the verdict parser, the risk and service question sets in `jev.ts`, `deedFingerprint` and `looksDownloaded`. With them went `actLensFor` in agent `tool-lens.ts`, which nothing called.
- Kept `EJudgment` and `EVerdictFault`: stored `classifier-judged` rows decode through them.
- The live reader of `deedsOf`, `repeatableFor` in agent `loop-guard.ts`, had no spec: pinned it in new `loop/__tests__/loop-guard.spec.ts` before the deletion.
- Mutation-checked 10 breaks across `loop-guard`, `tool-lens` and `jev`; every case in both specs fails at least once. Restored byte for byte.
- No other core file loses line coverage; the daemon bundle is byte-identical; every workspace that uses core or agent typechecks.
- Open PRs #4003/#4005 claimed none of these files. `check-envelope.ts` allowlisted two deleted files: run the root `bun run lint` before a push, not only package checks.

### 2027-01-01

- Deleted the second half of the unused v1 judge in core: the seven risk probes, `signals`, `facts`, `evidence*`, `corpus`, triage and grant logic, `ESeverity`, the secret-shape helpers and three `deed.ts` helpers.
- Kept the enums and `GrantOffer` that stored events need, and `isPersonalDotPath`/`insideTemporaryRoot`/`hasSegment`/`segmentsOf` for the two path policies.
- Ran 1,669 mutants of the live command reader against the old and new specs: 7 kills were lost. Four new cases, which also pass on the old code, win back 6; the seventh is the text of an enum value nobody reads.
- Line coverage showed 2 of the 4 gaps; the mutant comparison showed all of them.
- The daemon bundle loses only the `DEFAULT_CLASSIFIER_POLICY` constant. All 51 workspaces that use core typecheck.
- Open PRs #4040 and #4043 also edit `core/src/index.ts`; both sessions agreed to the split.
