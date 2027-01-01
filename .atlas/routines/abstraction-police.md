# Abstraction police

## Backlog (ranked)

1. Dead v1 wire schemas inside live modules (import scan 2026-12-31: no import outside wire): `thread-live` frames and `ESessionBucket` (web needs only `SessionBucketCounts`), `thread-message` request and reply (web needs only `MAX_MESSAGE_IMAGES`), `attachment-wire`, `memory-wire` `memoryHost*`, `oauth-connection-wire` drafts and token requests, `github-wire` subscription, ack and wake-frame schemas, `account-routes-wire` `oauth*`/`secretInputSchema`. Name greps overcount: parse the import lists.
2. Web decides "awaiting access" by `failure.message === AWAITING_ACCESS` (`apps/web/src/lib/auth-api.ts:150`), but only for `account.me`, which allows awaiting access (`account.router.ts:14`) and answers `active: false`. So the arm looks unreachable: confirm, then delete it with its copy of the string. No API change is needed.
3. Client v1 channel leftovers: `TurnOutcome` (`channel/turn-outcome.ts`) has no consumer (README line held by #3887 on 2026-12-23). `DeltaChannel`/`ThreadPublisher` are used by TUI specs only. No production code emits `events-appended`, `retry-cleared`, `session-files-changed` or `pending-changed`; check, then drop them with TUI `store/inert-signal.ts`. TUI `rotating` prop and `rotating-line.tsx`: no caller passes it. `transcript/events-from-wire.ts` takes the v1 `WireEvent`.
4. `core/src/attachments/legacy-send-fields.ts`: `legacySaidFieldsOf` has no caller. Delete with its export.
5. Web `threads/panel/details/details-model.ts` and `table-parts.tsx`: no production caller found for the labels (spec only). Confirm and delete.
6. Web new-thread commands (`threads/commands/{use-new-thread-commands,v1-entries}.ts`) adapt core's old command catalogue to `atlas-commands`. Use one command vocabulary; preserve pre-session dispatch and shared skill helpers.
7. `plugin-sdk/src/slots.ts` takes `TranscriptEntryFold` from client and `AppendHook`/`ControlPlane` from control. Check what each slot actually needs before splitting.
8. `host/src/holder/command-failure.ts:7` matches `TurnAbortedError` by its name string, though the same package owns the class (`holder/record/append-drafts.ts`). Use `instanceof`; `AbortError` stays a name match.
9. The daemon writes `/atlas` twice (`atlas-volume.ts:1`, `ops/metrics/cgroup.ts:9`). Use core `SANDBOX_VOLUME_PATH`, but check first whether it changes the daemon bundle version, which restarts daemons.
10. `apps/prototype` imports `PodStatus`/`EPodState` from `@dltech/atlas-ui/ai/pod-status-chip` (`threads/pod-status.ts:1`); check whether prototype is still live before touching.
11. `packages/host/__tests__/remote-calls-real.spec.ts:7` imports app `@dltech/atlas-daemon/testing` plus a relative `apps/daemon` entry. Move the spec to `apps/api`, which composes both.
12. Test-only deep relative imports across package roots: `apps/api` specs → `packages/api-router/src/generated/server`, `apps/tui/scripts`, `apps/mac/scripts/pack-host.ts:4`. Add `exports` subpaths.
13. `POD_PARKED_MESSAGE` (`protocol/src/live-op.ts:41`) is the API's own text now that no client reads it. Move it to `apps/api`; check the daemon bundle hash first, as in item 9.
14. Bug, so not a behaviour-preserving fix: the TUI service log (`use-service-log.ts:43`) reads a sleeping pod from HTTP 503, but the API answers 412 with `details.code` `pod-not-ready`, so it says "The log is unavailable." Its spec fakes the 503. TUI and web `unavailableOf` in `use-changes` also wait for a 503; check what `changes.service.ts` can answer.

15. `packages/github` and `packages/pods` are foundations that depend on native plugins: github reads the subscription target parsers and `TRACKING_TARGET_TTL_MS` from `plugins/github`; `pods/src/pods/pod-busy.ts:12` reads the shell and service rosters; `pods/src/control/registered-plugins.ts` composes the plugins of the jobs control plane, which is an app's job. Start with `TRACKING_TARGET_TTL_MS`. `packages/session-details` only joins plugin client views for the apps.
16. `packages/host` calls two native commands from its source (`rotation-relief.ts:18` `rotateNow`, `summary-write.ts:14`), so the host depends on the command implementations, not only on the contract in `packages/commands`. Check whether the rotation and summary writers belong in the host or in `agent`.

## Ruled out

- `@dltech/atlas-pods/*` is a documented public subpath (`packages/pods/README.md:29`). `protocol/src/api.ts:451` composes the public `commandEntrySchema`, not command dispatch (2026-12-16).

- TUI has no production wire imports (`apps/tui/src/__tests__/package.spec.ts:47` enforces it). Generated AppRouter imports public API schemas by design (`packages/api-router/src/__tests__/generated-imports.spec.ts:8`, 2026-12-15).
- Mobile and web importing API DTOs from `@dltech/atlas-wire/web` (`MAX_OPERATOR_ANSWER_LENGTH`, `DictationAvailabilityReply`): wire/web is the API contract, kept by `docs/slices/v1-retirement.md:102` (2026-12-11).
- Web `features/threads/context-viewer/*`: live; `sessions/files/{context,workspace}-file-view.tsx` render it (2026-12-08).
- `packages/github` → wire: gone since 2026-11-26; github depends on core only for its vocabulary.
- `apps/api/src/_module/trpc` importing `api/platform`: gone; `architecture.spec.ts` passes on main (2026-11-25).
- `packages/core` purity, `packages/ui` Atlas imports, plugin→plugin imports, clients importing `apps/api`: all clean (2026-11-19 sweep).
- `apps/tui` importing `core`/`client`/`observability`/`syntax`/`models`: v2 §7 lets apps compose tier packages.
- `packages/client/src/__tests__/browser-safe.spec.ts` importing wire: deliberate guard.
- Terminal not-found: API matches `ECallFailure.NotFound` since 2026-11-23; daemon and fake messages are display text only.
- Error-string matches in `packages/db/src/pool.ts:91`: external APIs.
- `packages/plugin-sdk/src/memory.ts` duplicating the memory summary shape as string unions: structural, kept so plugins need no core enums.
- `startShell`/`killShell`/`stopService`/`restartService`/`listSubscriptions`/`subscribeTo` outside `packages/client`: own implementations, not client imports (2026-12-04).

## Log

### 2027-01-01

- `packages/host` depended on the native operator plugin for the contract of a parked operator request, which the host and the API read too. Core now owns it in `core/src/record/operator-request.ts`: tool names, request, answer payload and outcome schemas. The host owns the delivered and refusal texts that only it writes. The plugin keeps its tools, the legacy events and the folds.
- `INBOX_KIND_OPERATOR_ANSWER` and its two aliases are gone; everyone reads core's `EInputKind.OperatorAnswer`.
- The daemon bundle is byte-identical to one built from main, so no daemon restarts.
- Pinned in new `host/operator-answer-record.spec.ts` (literal outcomes and texts; passed on main's code first), new `core/operator-request.spec.ts` and the host `boundary.spec.ts`, which now allows only `plugin-sdk`. The PR lists the mutations.
- The full host suite takes over a minute: start it in the background.

### 2026-12-31

- Deleted 12 v1 wire modules that nothing outside wire imports: thread routes and events, pod events, pod lease, pod connect, sandbox routes and self, presence, published bundle, push devices, agent kind, composer draft. `boot-progress-wire` keeps `BOOT_STEP_EVENT_TYPE`, `EBootStep`, `EBootStepState`; `session-wire` drops `wireTurnSchema`, `WireDraft` and `createThreadReplySchema`. 7 specs went with them.
- Deleted the API port `_core/ports/thread-launcher.ts`: no implementation and no caller, and it was the last user of `CreateThreadReply`.
- `generate:trpc` output is unchanged. Typechecked all 7 wire dependents one by one.
- Pinned in `entry-exports.spec.ts` and new `boot-progress-wire.spec.ts` (passed on main's code first). The PR lists the mutations.
- `apps/mac` `web-payload.spec.js` needs a built payload and `apps/trigger` needs the `test-postgres` service; both fail locally without them.

### 2026-12-30

- Clients recognised two API refusals by message text: the reveal controller (`packages/client`, used by mobile) by `REAUTH_REQUIRED`, and the web and mobile service logs by `pod is asleep`. All now read `details.code`, which the API already sent. `RevealConfirmationDeps` gained `refusalCodeOf`; mobile passes it from `detailsOf`.
- Web had two predicates for one refusal: `isPodParked` in `file-source.ts` is gone, `isPodNotReady` stays and no longer accepts the old message.
- Mobile's reveal wiring moved out of `secret-reveal.tsx` into `secret-reveal-confirmation.ts`, so a spec drives it through a real `createApiClient`.
- Pinned in new `secret-reveal-confirmation.spec.ts` and `service-log-refusal.spec.tsx`, plus `services-model.spec.ts` (all passed on the old checks first), and the API's codes in the secrets and files router specs. The PR lists the mutations.
- A mobile fixture that calls `createApiClient` and sorts before `src/app` breaks `tsc` in `api-router/src/client.ts` (global `fetch` types load in another order). Keep it under a later folder.

### 2026-12-29

- `PodRouter` (`packages/host`) decided "the forwarded call timed out, ask the new holder" by matching `timed out` in a message that `apps/api`'s Redis bus writes: a reworded message would have ended the failover silently. The bus and the holder now answer `EPodCallFailure.TimedOut` (protocol), `PodCalls` throws `PodCallTimeoutError`, and the router checks the type. The memory bus now answers a failed outcome like the Redis bus instead of rejecting.
- A failure whose text only mentions "timed out" no longer retries. No host or daemon code writes such a message.
- Pinned in new `pod-router-timeout.spec.ts` (router, real bus twin and responder; passed on main's code first), `pod-router-invoke.spec.ts`, `redis-pod-call-bus.spec.ts` and new `pod-call.spec.ts`. The PR lists the mutations.
- With `ATLAS_TEST_REDIS_URL` set, the full `apps/api` suite runs the fault specs and takes over 10 minutes: start it in the background.

### 2026-12-28

- `packages/pods` depended on `packages/host` for one error and one deadline, and `packages/agent` matched that error by its name string. Core now owns `SandboxUnavailableError`, `SandboxWakeFailure`, `sandboxWakeFailureOf`, `SANDBOX_UNREACHABLE_GUIDANCE` and `DAEMON_READY_DEADLINE_MS` in `core/src/sandbox`. Pods dropped the dependency; agent uses `instanceof`; host re-exports nothing.
- The daemon bundle is byte-identical to one built from main, so no daemon restarts.
- Pinned in `core/sandbox-unavailable.spec.ts`, `pods/wake-failure.spec.ts` and `agent/dispatch-drafts.spec.ts` (passed against main's code first) and new `pods/package.spec.ts`. The PR lists the mutations. Restored byte for byte (sha256 checked).

### 2026-12-25

- The SDK depended on `packages/pods` (control, db, host, jobs and nine plugins) for one file that only the SDK used. `AgentSandboxProvider`, `SandboxGoneError` and the runtime types now live in `packages/sdk/src/sandbox/provider.ts`, moved byte for byte. Dropped the dependency, the pods re-export and the two `dts` path mappings.
- Published output compared with a build of main: every bundled `.d.ts` is identical; one JS chunk changes its hash because a source-path comment in it changed.
- Pinned in new `sandbox-provider.spec.ts` (passed on main first) and new SDK `package.spec.ts` (fails on main). Mutations: default message, error name, dropped message, unrelated public base class, gone never detected, pods dependency back (fail 1 each). Restored byte for byte (sha256 checked).
- `packages/pods` specs need the `test-postgres` service; without it 3 fail to connect.

### 2026-12-24

- `packages/tools` depended on `packages/pods` (which pulls in control, db, host, jobs and nine plugins) for one constant, `SANDBOX_HOME_PATH`. Core now owns the sandbox layout in `workspace/sandbox-layout.ts`: volume, home, workspaces, `workspaceDirectoryOf`. Tools depends on core and protocol only.
- Removed the copies: `plugins/artifacts` `WORKSPACES_PATH`, the regex-derived Agent37 mount path, and wire's `serve-env.ts` (no export, no importer).
- Pinned in new `tools/paths.spec.ts` (passed on main first), the moved `sandbox-layout.spec.ts` and new `tools/package.spec.ts`. Mutations: wrong home (fails 3), wrong volume (fails 3 core, 2 pods, 10 artifacts), no-repo path, images folder, `ATLAS_HOME` fallback, pods dependency back (fail 1 each), repo name dropped (fails 2). Restored byte for byte (sha256 checked).

### 2026-12-23

- Client typed its live channel through v1 wire contracts. `EStepEnd` and `ETurnStatus` now live in `packages/client/src/channel`. Dropped the `rotation-changed` signal: nothing emits it.
- Deleted wire's `step-end`, `turn-outcome`, `rotation`, `run-failure`, `credential-availability` and `model-availability` modules, `seqSchema`, 4 specs and 12 spec cases. No consumer outside wire; core owns the live availability and failure types.
- Pinned in new `channel-vocabulary.spec.ts` (passed on main first). Mutations: `Detached` value, `HandoffPaused` value (fail 1 each), drop the web `said-wire` export (fails 2 `entry-exports`), composer `threadId` as `z.string()` (fails 1 `request-payloads`). Restored byte for byte (sha256 checked).
- Typechecked all 8 wire dependents one by one: parallel turbo typecheck runs the pod out of memory.

### 2026-12-22

- Deleted wire's v1 serve compaction (`compaction-wire.ts`), diagram repair, context file, MCP status and mention contracts, with `mention-wire.spec.ts`. No consumer outside wire; core and `thread-routes-wire` define their own `seqSchema`. `threadIdWireSchema` stays for the composer upload download.
- Pins (passed on main first): `entry-exports` and `request-payloads`. Mutations: drop the web `request-wire` export (fails 2 entry cases), composer `threadId` as `z.string()` (fails 1). Restored both files byte for byte (sha256 checked).
- Typechecked every wire dependent: client, api-router, web, mobile, mac, trigger, api.

### 2026-12-21

- Deleted wire's v1 roster (`roster-wire.ts`: wire copies of `EKilledBy`/`EShellStatus`/`EAgentStatus`/`EServiceStatus` and shell/agent/service snapshots), session mirror (`session-mirror-wire.ts`), git changes (`changes-wire.ts`) and declared services ops (`declared-services-wire.ts`), with 3 specs and 1 spec case. Same-named enums elsewhere come from core.
- Web consumers were dead: `previewPortsOf`/`livePreviewCount` (`threads/data/preview-ports.ts`, spec only), `keptServiceOf` (`details-model.ts`, no caller), and the never-read `changesScope` in `thread-panel-memory.ts`.
- Pinned in new `thread-panel-memory.spec.ts` (passed on main first). Mutations: replace instead of merge, drop `agentId`, non-empty fallback (fail 1, 1, 2). Kept code: frame-source-only match fails `preview-link-route` 1, settled label without failure fails `details-model` 1. Restored byte for byte (sha256 checked).
- `src/features/sessions` fails 2 happy-dom registration cases on clean main too.

### 2026-12-18

- Deleted wire's v1 serve channel signal contract (`signal-wire.ts`: `channelSignalSchema`, `chunkWireSchema`, wire copies of `Chunk`/`EFinishReason`/`ERetryReason`/`ModelUsage`/`JsonValue`/`ProviderOptions`, pending entry and operator input schemas), `rewind-wire.ts` and `pending-wire.ts`, with `conformance.spec.ts` and 3 spec cases. No consumer outside wire; same-named types elsewhere come from core. `EStepEnd` moved to `step-end-wire.ts`. `request-wire.ts` stays: compaction, upload, diagram and mention schemas use it.
- Pinned `EStepEnd` values in `entry-exports.spec.ts` (passed on main first). Mutations: change a value (fails 1), drop the web export (fails 1). Restored both files byte for byte (sha256 checked).
- Typechecked every wire dependent: client, api-router, web, mobile, mac, trigger, api.

### 2026-12-17

- Deleted wire's v1 serve channel ticket (`channel-ticket.ts`, the root's only `node:crypto` import), subscription ops (`subscription-wire.ts`), terminal ops (`terminal-wire.ts`) and the rotate request/reply schemas, with 2 specs and 4 spec cases. No consumer outside wire; plugin-sdk owns its own `EMPTY_SUBSCRIPTIONS`. README updated.
- Pinned `EStepEnd`, `EWireRotationPhase`, `rotationStateWireSchema` in `entry-exports.spec.ts` (passed on main first). Mutations: drop the rotation web export (fails 2), drop the signal root export (fails 1). Restored both index files byte for byte.

### 2026-12-16

- Moved `HookRegistrations` and the registration types to core. Agent still owns `HookChainArgs` and execution. Removed direct agent dependencies from plugin-sdk and native plugins.
- `compose-pod.spec.ts` passed before the move. Forwarding `budgetMs` and reversing `beforeTurn` each failed the new case. Restored `compose-pod.ts` byte for byte after each mutation.
- `PanelDemand` expiry failed once on unchanged main. Upstream CI, the isolated test and local CI retry passed.

### 2026-12-15

- Removed unused v1 serve operations from `request-wire.ts` and `said-wire.ts` and four obsolete specs. Moved `CommandSkillWire` and its schema to the live skill catalogue. Kept thread id, sequence, image and file schemas. PR #3690 held the core README needed for item 1.
- Main first: required aliases, empty thread id and fractional sequence each failed one `request-payloads` case. Removing three web re-exports failed all 11 `entry-exports` cases. Restored both files byte for byte.

### 2026-12-14

- Fixed: `packages/wire` still exported the v1 serve channel contract with no consumer outside wire: frames and codecs (`channel-wire.ts`), capabilities, runtime checkpoint, sandbox rotation receipts, `agent-compat.ts` downgrades, and the `wire-skew` check with `scripts/check-wire-skew.ts` (dropped from `lint`). Deleted them and 6 specs; stripped frame/op-name asserts from 12 payload specs. `said-wire`/`turn-outcome-wire` are now exported from both entries directly. README updated.
- Pinned in new `entry-exports.spec.ts` (passed on main first): 10 live payload exports exist on root and web. Mutations: drop the said-wire web export (fails 4), drop the turn-outcome root export (fails 6).

### 2026-12-11

- Fixed: web `webCommandHandlers` (`threads/commands/web-command-handlers.ts`) sent v1 `EClientRequest` ops through a request dep that nothing provides: no production caller. Deleted it, its 2 specs and the MCP reply formatter in `mcp-notice.ts`. The live new-thread handlers keep their constants locally.
- `packages/client/src/channel/channel-wire.ts` re-exported the v1 serve frame codecs, capabilities, `EClientRequest` and `turnOutcomeFromWire` with no consumer outside client. Deleted it and its spec; README updated.
- Pinned in `new-thread-handlers.spec.ts` (passed on main first): literal compact notice, `/mcp` hint. Mutations: compact notice text, hint text, `/mcp` returns bare RAN (each fails 1 spec).
- Item 6 (mobile wire/web) ruled out: wire/web owns API DTOs.

### 2026-12-10

- Fixed: mobile `thread/session/boot-display.ts` mapped the v2 `BootView` states through v1 `EBootStepState` from `@dltech/atlas-wire/web`. It now takes the enum from `@dltech/atlas-core`, which owns it since 2026-11-27 and which `BootView` already uses; same pattern as web `sandbox-boot-props.ts`. The spec builds its views from core too.
- Pinned by the existing `boot-display.spec.ts` (6 specs, passed on main first). Mutations: Interrupted→Running (fails 1), Error→Done (fails 3), Pending→Running (fails 1).

### 2026-12-09

- Fixed: web `ThreadPanelValue.pod` (v1 `PodStatus` from `@dltech/atlas-wire/web`) was always `null` and `refreshPod` a no-op; nothing read either. Dropped both fields. Deleted `ThreadPodChip` (`threads/thread-pod-chip.tsx`) and `threads/data/pod-chip-model.ts` with their 2 specs: no production caller. Web no longer imports `PodStatus` from wire.
- Pinned in `panel-value.spec.ts` (passed on main first): loaded, no error, nothing open. Mutations: `loaded: false`, `filePath` set (each fails 1 spec).
- `sessions`+`threads` run failed 1 spec once in 4 runs, green 3 times: the known order flake.

### 2026-12-08

- Fixed: web `ThreadTranscript` folded a v1 `PodStatus` (from `@dltech/atlas-wire/web`) into boot entries and a parked line, but both callers pass `pod={null}`. Dropped the `pod` prop, `BootEntryItem`/`ParkedLine`, and deleted `data/boot-timeline.ts`, `data/boot-view.ts` and their 5 specs. The live boot is the v2 `boot` prop (`BootView` from `@dltech/atlas-client/session`); `sandbox-boot-props.ts` takes `EBootStepState` from core.
- Pinned in `thread-transcript.spec.tsx` (passed on main first): one session boot above the first message and no parked line; no boot without a session boot. Mutations: boot drawn twice, boot below the turns, fallback boot without a session boot (each fails 1 spec).
- Found backlog 1 (`ThreadPanelValue.pod` always null) while checking `pod` callers.

### 2026-12-07

- Fixed: web `threads/data/subscription-model.ts` (v1 `SubscriptionWire`/`WireThread` bell model) had no production caller; its only importer was `BellToggle` in `pull-request-row.tsx`, which nothing rendered. The live bell is `sessions/panel/details/pull-request-bell.tsx` on `@dltech/atlas-session-details`. Deleted the model, its spec and `BellToggle`.
- Pinned in `pull-request-bell.spec.tsx` (passed on main first): unwatched label and pressed state, disabled until the command settles. Mutations: busy never cleared, label always "Unsubscribe from", `disabled={false}` (each fails 1 spec).
- `terminal-tab.spec.tsx` fails once in a full `threads`+`sessions` run and passes alone on main and branch: order flake, not this change.

### 2026-12-04

- Fixed: `packages/client/src/channel` kept the v1 request tools (`session-tools`, `subscription-tools`, `rewind-tools`), the `RemoteDeltaChannel`/`TerminalFrameChannel` types and the request errors with no caller outside the package. Same-named functions in api, tui, web, mobile and plugins are their own. Deleted 5 source files and 4 specs; README updated.
- Web: `isSearchUnsupported` (`file-search-source.ts`) matched `RemoteRequestFailed`, which API search never throws. Deleted it and the `EFileSearchStatus.Unsupported` arm; `files-body.tsx` renders nothing for both Unsupported and Failed.
- Pinned in new `use-file-search.spec.tsx` (passed on main first). Mutations: fixed failure message, empty hits, blank query Loading (each fails 1 spec).

### 2026-12-03

- Fixed: web's last v1 channel request arms had no production caller. Deleted `useSummarise` (`use-summarise.ts`) with `decideSummarise`/`requestSummarise`, `useGitChanges` + `git-changes-load.ts` + `git-changes-map.ts`, `requestDiagramRepair`, `channelFileSource`, `browseDirectory`, `searchWorkspaceFiles` and `workspace-file-source.ts`. Kept types moved to their owners: `TranscriptSummarise` → `summarise.ts`, `useTurnEndCount` → `use-turn-end-count.ts`, `messageOfFailure` → `message-of.ts`.
- Pinned on main first: `use-turn-end-count.spec.tsx`, `message-of.spec.ts`, `use-file-tree.spec.tsx` (now on a fake `FileSource`). Mutations: count on any idle render, empty message not replaced, refresh lists only the root (fail 1, 1, 2 specs).
- #3444 claimed `packages/client` broadly, so the client channel tools stay for the next run (backlog 1).

### 2026-12-02

- Fixed: web's v1 PR-state and subscription path over the serve channel had no production caller. Deleted `live-thread-view.ts` (always-null `channel`), `live-channel.ts`, `usePullRequests`, `useSubscriptions` + `subscriptions-source`, `usePrStates` + `pr-states-source`, and `mergePrStates` (live arm only). Dropped the never-read `ThreadPanelValue.details` and `details-input.ts`. `pr-states-merge.ts` is now `pr-state-of-api.ts`.
- Pinned in `pr-state-of-api.spec.ts`: API rollup state and polled marker map through; parked-pod row takes checks from API states directly (`prStateWireOfApi` and the row code are byte-identical to main; only deletions). Mutations: polled forced false, checksState dropped, row ignores state checksFailed (each fails 1 spec).

### 2026-12-01

- Fixed: web's `ThreadPanelValue.channel` (v1 `RemoteDeltaChannel`) was always `null`. Dropped the field and its dead consumers: roster models on spawn cards, `HeadSection` + spend watch, `ContextViewer`/`FileViewer`/`ContextFileBody` + `useContextFile` + context-files source, `ChannelDiagramRepairProvider`/`useDiagramRepair`/`useServeSupports`, `usePreviews`/`useRoster`/roster source. `Stat`/`Tokens` moved to `panel/details/spend-stats.tsx`.
- Pinned in `thread-transcript.spec.tsx`: a spawn card shows its brief and no model badge (passed on main first). Mutations: non-empty roster model map on main, `model="gpt-5"` on `SpawnCard` on branch (each fails 1 spec).

### 2026-11-30

- Fixed: `packages/client/src/channel` kept the v1 serve delta channel runtime (`createRemoteDeltaChannel`, socket, upstream pipe, lifecycle, runtime checkpoints, keepalive, request timeouts, passive requests). Nothing constructs it since apps/serve was deleted (#2887). Deleted 14 source files and 19 specs; the channel no longer imports `ERuntimePhase`/runtime checkpoint from wire. Kept the `RemoteDeltaChannel` type, the request errors (now `remote-request-errors.ts`) and the view predicates.
- Rewrote `session-tools.spec.ts` and `subscription-tools.spec.ts` on a fake request channel (passed on main first). Mutations: terminal scope dropped, wrong open op, too-old mapping dropped, refused list throws (each fails 1 spec).
- Found backlog 1 (web's always-null channel) while checking reachability.

### 2026-11-27

- Fixed: `packages/client/src/session/session-boot-view.ts` (v2 boot view, shared by web and mobile) took `EBootStep`/`EBootStepState` from v1 `@dltech/atlas-wire/web`. Moved `EBootStep`, `EBootStepState`, `EBootStepOutcome` and `BOOT_STEP_ORDER` to `packages/core/src/workspace/boot-steps.ts`; wire re-exports them; client session code no longer imports wire.
- Pinned in `core/src/workspace/__tests__/boot-steps.spec.ts` (written against wire on main first, then moved) plus a wire/core identity check in `boot-fold-setup.spec.ts`. Mutations: step name, dropped state, order, dropped outcome (each fails 1 core spec); wire own state copy (fails 1 wire spec); client interrupted→running and failed repo→done (each fails 2 client specs).
- Plugin-sdk (backlog 1) skipped again: it needs a design choice on where slot shapes live.

### 2026-11-26

- Fixed: `packages/github` (v2 control plane) imported repo, device sign-in and PR stream vocabulary from v1 `@dltech/atlas-wire` in 9 files. Moved `GITHUB_REPO_PATTERN`/`GIT_BRANCH_PATTERN`, repo/branch schemas, `ERepoTracking`, repo summary, `ERepoTreeEntryKind` + repo tree, device codes + poll result, PR state/event/stream frame to `packages/core/src/github/{repo-vocabulary,device-connect,pr-stream}.ts`; wire re-exports them; github dropped its wire dependency.
- Pinned in `core/src/github/__tests__/vocabulary.spec.ts` (written against wire on main first, then moved) plus a wire/web identity check in `project-wire.spec.ts`. Mutations: non-int prNumber, tracking value, unvalidated default branch, optional missing scopes (each fails 1 core spec); wire keeps its own pattern copy (fails 1 wire spec).

### 2026-11-25

- Fixed: `packages/client/src/session/session-rewind.ts` typed restored composer images as v1 `SaidImageWire` from `@dltech/atlas-wire/web`. It now uses core `SaidImage`, which has the same shape. Client still depends on wire for `channel/*` (backlog 2).
- Pinned in `session-rewind.spec.ts`: an inline upload preview restores as an image, and an image with no size has no size keys. Mutations: always emit `width` (fails 1), drop the inline upload preview (fails 1).

### 2026-11-24

- Fixed: `packages/memory` (used by v2 `apps/api` local pod control and `plugins/memory`) imported its record schemas and error codes from v1 `@dltech/atlas-wire`. Moved `memorySummarySchema`, `memoryEntrySchema` and the three `MEMORY_*_CODE` constants to `packages/core/src/memory/record.ts`; wire re-exports them; `packages/memory` depends on core and db only.
- Pinned in `core/src/memory/__tests__/record.spec.ts`. Mutations: stale code value, non-int revision, loose summary, non-nullable project (each fails 1 core spec); null-project mapping in `memories.ts` (fails 1 memory spec).

### 2026-11-23

- Fixed: `apps/api/.../control/terminal.service.ts` decided "pod lost this terminal" by matching the daemon's message prefix `no terminal `. It now checks the typed `error.code === ECallFailure.NotFound`, which protocol conformance (`testing/conformance/terminal.ts:194-290`) already pins for the fake and real daemon.
- Spec fixtures now carry codes. Mutations: code check never matches (3 specs fail), every failure counts as lost (1 fails), fake answers Internal (3 conformance specs fail).

### 2026-11-20

- Fixed: `packages/sandbox` (used by v2 `apps/daemon`) imported v1 `mirrorsThreadState` from `@dltech/atlas-wire`. Moved the serve env predicates (`API_PROVISIONED_ENV`, `POD_NAME_ENV`, `isApiProvisioned`, `writesBehind`, `isLocalPod`, `mirrorsThreadState`) to `packages/core/src/pod/serve-env.ts`; wire re-exports them; sandbox now depends on core only.
- Moved `wire/__tests__/writes-behind.spec.ts` to `core/src/pod/__tests__/serve-env.spec.ts`. Three mutations (provisioned flag, local-pod guard, whitespace trim) each fail core or sandbox specs.

### 2026-11-19

- Fixed: `plugins/memory` pod tools imported memory vocabulary (`EMemoryScope`, `EMemoryType`, name pattern, size limits) from v1 `@dltech/atlas-wire`. Moved it to `packages/core/src/memory/vocabulary.ts`; wire re-exports it; plugin dropped its wire dependency.
- Pinned `write_memory` limits (body 20000, description 300, type and scope enums) in `plugins/memory/src/pod/__tests__/tools.spec.ts`; the new specs pass on main and on the branch.
