# @dltech/atlas-host

The agent-host library. It runs beside the API, claims sessions from the control plane, holds the
lease, and calls the sandbox daemon remotely. The record is the source of truth; the holder keeps
only what it can rebuild or drop.

## Owns

- The claim loop: `SessionHolder` claims a session, holds it, and settles the lease; and the remote calls to the daemon: the link, the handshake, the replay and the fencing.
- The daemon-backed ports: filesystem, agent filesystem and process.
- The record adapter, its cache, the once-ledger, and the live step buffer that flushes a streamed answer to the clients.
- The change snapshotter, and the inbox intake of a held session.
- The context mirror, which keeps a held session's context folder in the content store and index. Each scan is one command in the pod and keeps the newest 2,000 files; a removed file leaves the index only after a scan that read the whole folder.
- Seeding a session's context folder from the files a spawner attached, before its first turn. On a session prepared before whose sandbox still wakes, the turn starts at once and the seed holds the workspace gate, so every pod call sees the files.
- Terminal and panel demand, which keep a pod awake.
- The drain budget, and the errors a lost sandbox raises.

## Does not own

- The loop that runs a turn: `@dltech/atlas-agent`.
- The wire schemas it exchanges: `@dltech/atlas-protocol`.
- The lease table and the inbox rows: `@dltech/atlas-control`.
- The sandbox provider: `@dltech/atlas-pods`. The daemon bundle: `apps/daemon`.

## Entry points

| Import                       | Use it for                                                        |
| ---------------------------- | ----------------------------------------------------------------- |
| `@dltech/atlas-host`         | The holder, remote calls, daemon ports, drain and errors.         |
| `@dltech/atlas-host/testing` | Fault injection, memory stores and two shared conformance suites. |

## Capabilities

### Hold a session

- `SessionHolder`: `start()`, `drain()`, `heldIds()`, `hostId()`, `ring()`, `podCalls()`,
  `demandOf()` and `discard()`.
- `SessionHolderArgs`: `HostPresence`, the control plane, `HostBus`, `HostTimers`,
  `SessionRuntimeFactory`, the ids, the commands and their handlers. It also takes the optional
  `PodControlClient`, MCP, operator, changes, context mirror, notify, `ParkArchivedPod`, turn-ended
  hooks, `PodDiskGrowPort`, the log, `PodPeers`, the plugin `podCommands`, `onHostIdChanged`, terminal and panel
  demand, and the two start-error classifiers.
  `NotifyDispatch` tells another process that a turn finished or failed, or that the session waits for the operator. An operator interrupt sends nothing.
  `TurnEndedHook` runs after the host records the end of a turn, whatever its outcome.
  `PodDiskGrowPort` (`maxGb`, `request({podSessionId, diskGb})`) lets a held session ask for a disk
  resize when the pod's own samples show `/atlas` full, bytes or inodes. The request is throttled to
  once every 10 minutes per size.
- `SessionRuntime`, `PrepareResult`, `PrepareStepReporter`, `SetupLifecycle`, `CapturedBase`,
  `BootNotice`, `RoleModelRequest`, `RoleModelChoice`: the runtime a factory builds, what `prepare`
  and `subscribeSetup` report, and the model `choiceFor` picks.
- `SessionRuntime.trace`: the `TracePort` for the turn spans, the `holder.prepare`, `holder.drain`,
  `holder.release`, `holder.release.prepare`, `holder.cleanup` and `holder.wake-wait` spans, and the
  hook spans. The host records no span when the runtime omits it.
- `PrepareResult.timings`: the durations the runtime timed in `prepare`, by name. The host adds
  each one to the `holder.prepare` span.
- `PrepareResult.instanceId` and `PrepareResult.reused`: the sandbox instance the prepare ran on, and
  whether the runtime found the workspace already prepared on it. The host records the instance with
  `workspace-prepared`. For a reused prepare it records only the `notices`. The factory gets `preparedOn`, a promise
  of the `PreparedOn` the record holds, so the runtime can decide once the daemon link is ready.
- `SessionRuntime.syncCloud` and `PrepareResult.cloud`: the push of changed Cloud file mounts and
  signing key. Each turn start the host hands `syncCloud` the `CloudSynced` versions the record holds and
  whether the pod is ready, and records the `CloudSynced` it answers as `fact-recorded` (`cloud-sync:*`). A
  turn that starts while a wake is in flight pushes once the workspace gate prepares, in the background,
  without holding the turn. A full prepare answers its mounted versions in `cloud`. The host records them
  as the same facts, in the same append as `workspace-prepared`.
  The same push runs after a successful tool call that declares `ECloudSetting.Files` or `Signing` through
  `cloudSettingsChangedBy`, before the tool result returns, for the main agent and for a sub-agent alike; a
  sub-agent's facts land on the parent thread, which owns the session's record.
  The main thread and its sub-agents share one push queue, so two pushes never run at the same time.
  Only a push that waits for an earlier one records a `cloud.sync` span with phase `queue`.
- `SessionRuntime.sandboxWake`: the `SandboxWakeWatch` of the runtime (`provider`, `instanceId()`,
  `sleptForMs()`, `lastWake()` as an `ELastWake`, and `wakeStartedAtMs()`, the wall-clock instant the
  current wake attempt began). The turn reads whether a wake is in flight from
  `workspaceGate` alone, starts the model without waiting for it, and fails the turn when the wake
  fails. The turn stays open until the wake settles, and a prompt posted in that time runs the loop again in
  the same turn, so it does not wait for the wake. The watch names the provider, the instance and the sleep
  length, and says whether the wake
  call or the setup after it failed (`stage` on `sandbox-wake-ended`) and which side failed it
  (`failure`: `provider`, `deadline` or `error`, with Agent37's own message as `sandboxReason`). A
  failed wake records `inboxHead`, which holds the messages up to it until a newer message arrives.
  The same pair is recorded for a wake a holder starts with no turn running, such as a wake the pod
  panel asked for, and a later turn joins that one row instead of writing a second. The wake card,
  the wait hint and the failure report count from `wakeStartedAtMs()` when it is set, so a turn that
  joins a wake already in flight shows the provider's wait, not its own.
- `PodCalls`, `PodCallOutcome`: invoke an op on a held session, or listen to its frames.
- `podControlOf(...)`: the control-plane client that a plugin's `PodControl` reaches. It passes
  `artifacts` through: `list`, `create`, `beginPublish`, `commitPublish`, `source`, `delete` and
  `data`. The six calls that change an artifact carry a step key, so a replay answers the recorded result,
  and a read always asks the control plane. It passes `backlog` through in the same way: `add`,
  `update`, `claim`, `release` and `ask` carry a step key, and `list` and `read` do not. It does the
  same for `routines.kpis`: `define`, `change`, `record` and `remove` carry a step key. Of
  `routines.factory`, `turnOn`, `turnOff`, `change` and `addJob` carry one, so a replay writes nothing
  and answers with the factory as it is then.
- `SessionRuntime.classifier`, `SessionRuntime.classifierStatus`: the core `ClassifierPort` of a
  held session, wired into `ctx.classifier` for a plugin. The runtime factory builds the client.
- `SessionRuntime.analytics`: the `PodAnalytics` a plugin reaches as `ctx.analytics`. The host adds
  `session_id` and `thread_id` to every capture; the runtime factory binds the user id.
- `SessionRuntime.pluginScope`: the host-created ephemeral `PodRuntimeScope` shared by the main
  and sub-agent plugin contexts through `ctx.runtime`. It owns session-level daemon listeners,
  resets resources when the daemon boot changes, and disposes them on runtime close or teardown.
  Thread aborts do not stop these resources; durable facts still belong in the record.
- `SessionRuntime.hooks`: session-owned `HookRegistrations` (the access notice). The host merges them with plugin hooks before it configures the chain.
- `SessionRuntime.env`: the environment variables the host adds to an `exec` op, to each `git` call
  and to `ctx.env()` in a plugin, such as the session's git credentials.
- `SessionRuntime.additionalRepoDirectories`: the clones of the project's additional repositories,
  handed to plugins as `ctx.additionalRepoDirectories`.
- `SessionRuntime.childAssembly` and `SessionRuntime.childDeny`: the assembly a sub-agent runs with,
  which defaults to `assembly`, and the tool names it cannot call, which add to the plugin `childDeny`.
- `SessionRuntime.uploadMessageFiles`: store local sandbox files in the upload blob store and answer
  the `SaidUpload` references a message carries. A keyed call reuses the bytes already stored under
  its step key, so a retry or a handoff needs no sender file.
- `placeContextFiles`, `contextFilesPlacerOf`, `CONTEXT_FILES_PLACED_MARKER`: write the files a
  spawner attached into the context folder of a session, once per sandbox, before its first turn.
  The marker file in the session folder records the placement, so a host takeover never writes
  over the session's own edits. A sandbox that lost its disk places them again.
- A sub-agent runs on the model, effort and fast mode that its `agent-spawned` or latest `agent-model-set` event records. A new host reads that choice from the log, not from the current settings. A log with no recorded effort resolves the choice from the settings. A pick stays after a rewind or a summary of the main thread, like the model of the session itself.
- When a committed sub-agent edit changes its totals, the holder appends `agent-files-changed` to the parent thread. It sends only the counts, not a notice or the patch.
- The holder records each clean sub-agent result in the parent's log as it arrives. It waits for the last member of the spawn group before it wakes the parent. The group survives log compaction.
- A sub-agent whose turn finishes while it still owns a background shell does not end: it stays
  running (`agent_list`, `isRunning`) and its parent waits for it in the background. Its listener
  stays attached, also after a host takeover and a daemon restart, so the shell ending wakes it once,
  and it ends after that turn. A stopped or failed sub-agent kills its open shells on the pod and
  records their endings before it posts `agent-ended`.

### Call the daemon

- `RemoteCalls`: the client of the daemon link. `open`, `ready`, `linked`, `daemonCapabilities`, `invoke`, `answerOf`, `ack`, `ackScope`, `cancelScope`, `handoff`, `bootId`, `close`. An `invoke` made outside a tool scope acks itself once its caller has the result, failed results included, because nothing can resume such a call; a caller that acks on its own passes `callerAcks`. A call inside a tool scope, and a call handed off, keep their record. After `handoff`, a new call in a scope that the next host replays is not sent. Each `on*` method returns an unsubscribe function. `onEvent` hands each `EventFrame` to its listener, `onReady` gets the `RemoteHello` that opens the link, `onScopeCancelled` gets a `ScopeCancelled`, and `onClose` gets the `RemoteCloseReason`.
- `ready()` waits for the link the wake promised under core's `DAEMON_READY_DEADLINE_MS` (2 minutes), the
  same bound the pod's daemon has in `@dltech/atlas-pods`, and rejects with `ReadyTimeoutError`. A call
  made while the link is down waits `READY_TIMEOUT_MS` (60 s) instead.
- `WorkspaceGate` (`result` is the current attempt; `markPodUp()` and `waitForPod(signal)`, answering `EPodWait`, split the pod being reachable from the whole prepare), `EPodWait`, `POD_WAIT_INTERRUPTED`, `WorkspaceGateOutcome`, `webSocketConnector({url})`,
  `DaemonConnector`, `DaemonSocket`: hold a tool call until the workspace prepare settles, and connect.
- `FilesReadyGate` (`arm(attempt)`, `markFilesReady()`, `wait(signal)`), `WorkspaceWait`: hold a
  plugin resource refresh until the project files are mounted, or until the prepare attempt settles
  when it never gets that far. A failed or aborted attempt answers the call the way `WorkspaceGate`
  does, and a re-armed attempt closes the gate again. Give it to the host as
  `SessionRuntime.filesReadyGate`; without it, the refresh waits on `workspaceGate`.
- `newKey()`: a fresh call key outside every scope. `systemTimers`: the `CallTimers` over the real clock.
- `ScopedToolDispatcher`, `runInCallScope`, `scopeKeyOf`, `dispatchableScopeKey`, `markDispatched`, `scopeDispatchedBootId`, `scopeAttachOnly`, `nextKey`: bind a call to one scope. `scopeKeyOf` keeps a call ID that passes `callKeySchema`.
  Otherwise it returns `h` and the first 16 hex digits of the ID's SHA-256 hash.
  The record and the wire use the same step key, `<scopeKey>.<n>`.
- `outsideCallScope(body)`: runs host work, such as a credential refresh, that a scoped call waits for.
  The work gets its own keys. A replay on a host that skips or repeats the work therefore gives the
  call's steps the same keys.
- The dispatcher reuses a recorded step whose op and digest match, and asks the daemon before it
  replays it. A diverged step takes a slot above the maximum. The digest leaves out `env`,
  `tunnelToken` and the fields the daemon mints.
- A call that a restart left open holds while its steps answer for themselves, and is interrupted only on a proven pod boot change.

### Reach the sandbox through a port

- `DaemonFileSystemPort`, `DaemonAgentFileSystemPort`, `DaemonProcessPort`: the daemon-backed ports.
  `DaemonAgentFileSystemPort.readLines` is one call: the pod selects the lines and sends only those.
  A `foreground` window is the daemon's deadline. The host stops waiting 15 s after that window, once no output arrives, and the outcome is `EProcessOutcome.Unreachable`.
  If the result does not arrive within 10 seconds of that deadline, the link reconnects and resumes the same command from the last output byte received. When the daemon already reports the command done, the 10 seconds start at that reply and reset on each replayed chunk.
  The daemon enforces `timeoutMs` (exit code 124). If it declares `EDaemonCapability.ExecOutputLimit`, it also enforces `outputLimitBytes` before storing or sending output. The host applies the same byte limit to replays and cancels the command on older daemons when it reaches the limit.
- `DEFAULT_SANDBOX_COMMANDS`: the command names the sandbox resolves.

### Keep the record

- `SessionRecord`: the `AgentRecordPort` and `ModelContextPort` over the control plane. After a tool result commits, the host asks the daemon to discard its saved copy. The next write does not wait for the daemon's reply. On takeover the new host retries cleanup from the record. Start markers and facts that wait for the record at the same time share one commit, so parallel calls of a step pay for one. Each append still gets its own events or its own error.
- `RecordCache`: claims a thread from its newest usable `ThreadCheckpoint` row (verified against
  the hash chain, its digest and the fold key) and folds only the suffix after it into a
  `HostState`; with no usable row it folds the whole log. It keeps a window of events from
  `windowFloorOf(state)`, loaded after the claim (`ready()`), and `fullEvents()` for the readers
  that need the whole history. `SessionHolderArgs.pluginViews` carries the registered host views:
  the claim, `RecordCache.extend` and the checkpoint fold them into `HostState.pluginViews`, the
  checkpoint rows are keyed by `SessionHolderArgs.foldVersion`, the `foldKeyOf({views})` that
  the composition root computes once from the same views (a `RecordCache` given only `views` derives
  it itself), and `ctx.view(name)` reads them. A turn
  never hydrates the log; `ctx.history()` does, once per claim, for the plugin readers that name
  it (see the plugin READMEs). The model context (the visible events from the floor) loads on its
  own (`loopsReady()`), so assembly never waits for the holder events below the head. The claim
  reads in pages of 250 events, folds in slices of 500 and yields to the event loop between them,
  and hashes with `node:crypto`. A history edit reloads the state (`reloadAfterEdit`). Hosts keep
  nothing across a turn: there is no resume cache. A checkpoint keeps a large fact as a reference.
  The claim reads those facts at once, except the recorded hook decisions (`HOOK_FACT_KIND`):
  `RecordOnceLedger` reads one of those when a resumed call asks for it.
  `RecordCache.loadMeasured` also answers a load report: the load path (cold, checkpoint or
  checkpoint-older), the checkpoint sequence, the suffix and window events, and the time spent
  reading, decoding, folding, fetching blobs, rebuilding and reading the head. The take-over span
  reports `recordPath`, `record*Ms` times and `record*` counts. Read `checkpointAtSeq`, `suffixEvents` and `windowEvents` without that prefix.
- `SessionRecord.checkpoint()`: returns the writer of the thread's `ThreadCheckpoint` rows. The writer
  writes at a threshold, and the host requests a write at turn end, at drain and before an idle
  release. Writes are single-flight and never run inside an append. `flush({ capMs })` waits for the
  write in progress, up to the cap.
- `RecordOnceLedger`: the `OnceLedger` backed by the record cache.
- `PictureStore`, `storePictures`: move a tool result's pictures into the media store at append,
  so the event holds a `MediaPart`. One that the store does not take becomes `[picture not kept: …]`.
  A provider image URL is stored too when the store implements `storeUrl({ url, signal })`. Without
  that capability, or when the fetch is refused, fails or times out, the part becomes
  `[picture not kept: …]`. No provider URL then remains in the event.
- `AttachmentCapture`, `storeTranscriptAttachments`: copy the images and local file links a transcript
  message names into durable storage before its event is committed, as an `Attachment[]` sidecar keyed
  by the event's position. `SessionRuntime.captures` supplies the capture; without it, nothing is
  captured. `markdownSourcesOf({ text, baseDirectory })` parses Markdown as the renderer does. A code
  block, inline code and a definition inside a fence name nothing. The reference and inline forms of
  one destination share one identity. A relative path resolves against the directory the record last
  entered. A child agent uses its own worktree, and `send_message` resolves the directory again on
  each send. A message another session sent is not captured again in the receiving pod. One event
  gets `ATTACHMENT_CAPTURE_TIMEOUT_MS` (20000) in all, and a failed or late capture leaves the prose
  untouched.
- `LeaseLostError`, `RecordCorruptionError`: the two failures a record raises. A plugin's
  `ctx.append` reports the failure its own fence caused as `CallHandedOffError`
  (`@dltech/atlas-core`), which leaves the call open for the next holder instead of reporting a
  failed tool.
- `InboxIntake`, `INBOX_KIND_STOP`: turn the inbox into the agent's input.
- `oweOwnStoppedTurn`, `oweChildStoppedCalls`, `payStopDebts`, `wireStopDebts`, `stoppedScopesOf`:
  record the pod work a stopped turn or a stopped child left behind, in the record append tail, and
  cancel it from whichever holder reaches the daemon next.

### Stream and observe

- `LiveStepBuffer`, `LIVE_FLUSH_MS`, `LIVE_FLUSH_BYTES`, `LIVE_STEP_CAP_BYTES`: buffer the output
  of a step and flush it to the live channel. It streams text, reasoning and tool-call input.
- `CommandOutputRelay({ bus, timers, newSource })`: the `CommandOutputPort` behind `HostBus.commandOutput`.
  `open({ sessionId, callId, epoch })` returns the `CommandOutputTail` of one running `bash` call. It keeps the
  newest output in memory and publishes it through the `CommandOutputBusPort` every
  `COMMAND_OUTPUT_FLUSH_MS`, and only while a watch on that call is live. An unwatched command publishes
  nothing and arms no timer.
- `ChangesSnapshotter`, `fingerprintOf`, `changeCheckoutId`, `changeRepoOf`: snapshot the files a
  session changed. The checkout id is `sha256(sessionId, repo, realpath(worktreePath))`, so it is
  session-scoped: one worktree path keeps two rows for two sessions.
- Idle release: while the holder still owns the lease and the runtime, it starts the last context
  rescan and branch refresh in the background, and waits for a context restore that is still
  running: the runtime's daemon link closes with the release, so a restore cut off there would leave
  the folder short of files. A message that arrives while it runs still starts its
  turn. The release quiesces the changes mirror and awaits that work, then quiesces the context
  mirror. A turn start, a resize, a child retry, a queued command, a stop or a prepare drops the
  prepared work. The release runs only when a fresh reconcile chooses `Release` after the work is
  ready, and the record, the checkpoint and the runtime
  release keep their order. A `KILL`ed holder loses the work, and the next holder takes it again.
- `TerminalDemand`, `PanelDemand`, `PANEL_HOLD_TTL_MS`: keep a pod awake for a terminal or panel.
  `HostBus.panelHoldMs` reads another host's hold, so a claim keeps a panel already beating.
- `HostBus.onCloudChanged`: an announcement that a cloud setting of a session changed outside its
  turn, such as an approved MCP sign-in. A holder that holds the session reloads the resources of
  that setting at once, when the pod is ready, and starts no turn. A session no host holds picks
  the change up at its next turn start, through the settings versions.

### Route a pod call to its holder

- `SessionHolder.podRouter()`: a `PodRouter` (`PodReach`, `EPodReach`, `PodFollowClose`). `reach` picks
  the route, `invoke` holds a panel when `waitForHolder` is set, and `follow` streams frames.
- `SessionHolderArgs.podCallBus`: the bus the router and the `PodCallResponder` share; the
  responder (`POD_RESPONDER_READY_WAIT_MS`) serves calls another host addresses to this one.

### Keep the context small

The host does this work itself. A consumer sets it through `SessionRuntime.rotation`.
- Rotation: the host applies the percent and token thresholds of a main thread, sub-agent or teammate.
  It records `rotation-pending` while sub-agents run, and rotates when they end. A main thread
  rotates automatically only while `rotation.autoRotateEnabled` is on.
- Automatic summary: it runs in the background when `rotation.summary` is on and the request is at or
  past its threshold (capped at 70% of the window). It never runs on a sub-agent thread. One runs at a time.
  - The classifier picks the split (`SummarySplit`). The fallback is the point nearest the middle.
  - The host appends one `history-summarised` with `auto: true`, only when the range still ends at the
    same event.
  - A range that the provider refuses as too long is written again with a smaller transcript
    (3 attempts, one deadline).
  - After a summary or a failure (an empty answer included), the next one waits until the context grows 5%
    of the window, at most 50k tokens. A reading below the threshold clears that wait. At 90% of the
    window, an earlier summary holds nothing back, but an earlier failure still does.
  - It starts before a step, on the projected request that the step will send, or at a turn end. The
    step waits for it only at 90% of the window. It never summarises the same record head twice.
  - A summary in progress holds the idle release until it lands. A drain, a fence, a lost lease or an
    archive abandons it without an append. The archive waits for it at most `DRAIN_STREAM_ABORT_CAP_MS`.
- Each summary records a `context.summary` span with `thresholdTokens`, `splitKind`, `percent`,
  `decidedBy`, the tokens before and `status`. The span never carries text.

### Drain and fail

- `DRAIN_IN_FLIGHT_CAP_MS` (1000), `DRAIN_STREAM_ABORT_CAP_MS` (10000), `LEASE_HAND_BACK_MARGIN_MS` (20000), `DRAIN_HANDOFF_BUDGET_MS` (260000): the drain gives an in-flight model step 1 s, aborts only that model request, and gives it 10 s to settle. `DRAIN_HANDOFF_BUDGET_MS` bounds the whole clean-up of the hand-off, so it does not shrink with the 1 s model grace. It writes nothing about an open tool call, which keeps running and is recorded once by the host that collects it.
- `ReadyTimeoutError`, `FencedError`, `OpMismatchError`, `ProtocolViolationError`: the failures of a
  slow, fenced or broken daemon link. `SandboxUnavailableError` lives in `@dltech/atlas-core`.

### Test a host

- `FaultProxy`, `ProxyFault`: a proxy that drops, delays, throttles, refuses or holds a link.
- `createMemoryHostPresence({store})`, `createMemoryPodCallHub()`: presence and the `PodCallBus` in
  memory, where every bus sees every request.
- `describeRemoteCalls(target)`, `describeHostPresence(target)`: the two shared suites. A target
  returns a `RemoteCallsHandle` or a `HostPresenceHandle`. `fakeTimers()` gives a `SlowTimers`
  clock, and `advance(ms)` moves it.

## Usage

```ts
import { SessionHolder, systemTimers } from '@dltech/atlas-host'
import { foldKeyOf } from '@dltech/atlas-core'

const holder = new SessionHolder({
  presence,
  plane,
  bus,
  timers: { now: () => Date.now(), ...systemTimers },
  runtimes,
  ids,
  foldVersion: foldKeyOf({ views: [] }),
})

await holder.start()
```

## Rules

- Read `@dltech/atlas-host/testing` in a spec only. It opens sockets and injects faults.
- Never import app code, harness, UI, Nest or tRPC here. A boundary spec fails on a harness, UI,
  Nest or tRPC import.
- Do not keep the state of a session in a field of your class. Write it to the record.

## See also

- [docs/decisions/0025-v2-connection-bound-leases.md](../../docs/decisions/0025-v2-connection-bound-leases.md)
  and [0026-v2-hosts-pull-sessions.md](../../docs/decisions/0026-v2-hosts-pull-sessions.md).
- [docs/architecture.md](../../docs/architecture.md) for the held-session loop.
