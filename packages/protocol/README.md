# @dltech/atlas-protocol

The wire schemas and the pure engines that the daemon, the agent host, the API and the clients
share. Every frame and every call is a `zod` schema here, and the daemon engine lives here too.

## Owns

- The daemon link frames: host frames, daemon frames, call keys, epochs and error kinds.
- The call operations the host sends to the daemon, and their results and events.
- The session API schemas: list, create, post, events, blob, withdraw, archive, status, drafts and
  the browser tab workspace.
- The live frames, the pod call frames, the bus channel names, and the stream protocol constants.
- The daemon engine: the call journal, the ledger, fencing and the op groups.
- The terminal, files, context mirror, media, health, subscription, changes and diagram repair schemas.
- The Mac app link frames and JSON-RPC messages.

## Does not own

- The socket that carries a frame: `@dltech/atlas-host` connects, and `apps/daemon` serves.
- The logic of an op: `apps/daemon` runs a shell, a service or a git call.
- The HTTP routes: `apps/api` owns them.
- The session state machine: `@dltech/atlas-core`.

## Entry points

| Import                            | Use it for                                              |
| --------------------------------- | ------------------------------------------------------- |
| `@dltech/atlas-protocol`          | Frames, call ops, API schemas, live frames, stream.     |
| `@dltech/atlas-protocol/engine`   | The daemon engine: `DaemonEngine`, `defineOp`, journal. |
| `@dltech/atlas-protocol/mac-link` | JSON-RPC frames between Atlas and the Mac app.          |
| `@dltech/atlas-protocol/testing`  | An in-memory daemon, a frame queue and conformance.     |

## Capabilities

### Send a call to the daemon

- `callOpSchema`, `CallOp`, `OpName`: the discriminated union of every op.
- `callResultSchema`, `CallResult`, `okCallResultSchema`, `failedCallResultSchema`: the answer, whose
  status is an `ECallStatus`. `ECallFailure`: the failure code. `CallFailureError`: the thrown error.
- `daemonEventSchema`, `DaemonEvent`: an event that arrives during a call, such as shell output.

The ops are `exec` (`deadlineMs` and `shellId` background it at the deadline; `timeoutMs` kills it
when it has run that long and `outputLimitBytes` caps the combined stdout and stderr it delivers),
`exec.background`,
`stat`, `readFile`, `readBytes`, `readLines`, `readLink`, `readDirectory`, `writeFile`,
`fetchToFile`, `digestFile`, `putFile`, `remove`, `mkdir`, `rename`, `glob`, `searchFiles`, `grep` and the groups
`browser.*`, `changes.*`, `folder.*`, `git.*`, `mcp.*`, `metrics.*`, `oom.*`, `previews.*`, `services.*`, `shells.*`, `terminal.*`, `watch.*`.
`metrics.sample` events carry `podSampleSchema`: CPU, memory and OOM counters, plus the `/atlas` disk bytes and the optional inode figures `diskUsedInodes` and `diskInodeLimit`, and `diskFullAt` (epoch ms of the daemon's last ENOSPC write).

`fetchToFile` keeps a file that is already at its path and fetches nothing. Otherwise it writes the
response to a temporary file beside the path, checks the size and renames. A failed fetch leaves no file.

`writeFile` with `atomic: true` stages `.atlas-<hex>.tmp` beside the path, renames it onto the path and
removes the staged file when the write or the rename fails.

`readLines` scans the file in the pod and answers with its stat and only the lines asked for, so its
cost does not grow with the file. `readBytes` and `readFile` send a whole file, and refuse one over
`MAX_WHOLE_READ_BYTES` (32 MB).

`folder.sync` brings a pod directory in step with a prefix in an S3 store. After the first call the
daemon uploads each change by itself. `pull: true` also brings in what changed in the store.
`pull: false` waits for the pending uploads, at most `waitMs`. `access` is a short-lived credential
(`folderAccessSchema`), and the call journal redacts it. The answer (`FolderSyncResult`) names the open
conflicts, the unsaved files, and the `FOLDER_NOTES_FILE` text when another run wrote it.

`folder.copy` replaces a `routine-copies/<id>` directory with what the prefix holds under `live/`,
and uploads nothing. Each file is streamed to disk and checked against its ETag. It answers the files
with their sizes, the files it could not bring, and the `FOLDER_NOTES_FILE` text
(`FolderCopyResult`). A failed listing changes nothing.

`mcp.request` writes one JSON-RPC request to a stdio MCP server and answers with `response`, `timed-out`
or `exited`, keyed by the call key so a replay returns the same answer without writing again. A daemon
that serves it advertises `EDaemonCapability.McpRequest`.

### Drive the pod browser

A daemon that advertises `EDaemonCapability.Browser` runs one ordinary Chrome per pod (not headless,
no automation flags) on its own Xvfb display.
- `browser.ensure` answers `BrowserEndpoint`: `cdpUrl`, the browser's CDP WebSocket on the pod's
  loopback, `reused`, and `filesDir`, the folder for uploads and downloads. It starts the browser on
  first use, reuses one that still answers (also after a daemon restart) and starts a new one after a
  crash, a kill or a pod restart. `reused: false` means a new browser process with the profile on
  disk.
- `browser.stop` answers `BrowserStopped` and ends the browser and its display. It asks Chrome to
  close over CDP first, so cookies reach the profile. A `SIGTERM` loses the recent ones.
- `cdpUrl` is reachable only inside the pod, so the CDP client runs there. Processes in the pod can
  connect to it. Web pages in that browser cannot: Chrome refuses a WebSocket that carries an
  `Origin`, and a `Host` that is not an IP address or `localhost`.

#### Run one browser action

A daemon that advertises `EDaemonCapability.BrowserAct` runs browser actions on the pod browser.
`browser.act` takes `sessionId`, `input` (the `browser` tool input) and `files` for an upload, and
answers `BrowserActed`: `ok`, `message`, `tabId`, `host` and `jpeg`, as the Mac app does. The same
call key never runs an action twice, and the journal keeps typed text, scripts and file bytes out of
the disk.
- Tabs belong to the session. Their ids start with `SANDBOX_TAB_PREFIX` (`sbx-`). They stay over a
  daemon restart, and end with the browser process.
- `open` starts the browser on first use. No other action starts it.
- `tabs` answers an empty `message` when the session has no sandbox tab.
- `copySignIns` and `applySignIns` are refused: they work on the Mac only.
- `Meta` chords run as `Control` chords, because the pod runs Linux.
- A download is saved in the files folder, and its line names the path. One that would leave less
  than `POD_DISK_URGENT_FREE_BYTES` (2 GiB) of the disk free is cancelled and removed, and the next
  result of its session says so.
- The actions of one session run one at a time, and `tabs` does not wait. An action that waits 50
  seconds behind another does not run and says so. The daemon stops an action after
  `BROWSER_ACT_DEADLINE_MS` (65 seconds), 5 seconds past the `BROWSER_ACTION_TIMEOUT_MS` a host
  waits, so an action whose host is gone ends too. A cancelled or stopped action has 2 seconds to
  clean up before the next one starts.

#### What the browser can reach

Chrome and Xvfb run as uid and gid 48123 with the Chromium sandbox on. Both run in a private mount
namespace. The daemon must be root, and `browser.ensure` fails when it cannot confine the browser or
when the Chromium sandbox cannot start. It never starts Chrome with `--no-sandbox`.
- The root filesystem is read-only. `/tmp`, `/var/tmp` and `/dev/shm` are private. `/atlas` shows
  only the browser folder, so the workspaces, the daemon home and the uploads are hidden. `/proc`
  shows only the processes of the browser user.
- The process has no capability, no supplementary group (no docker socket) and no way to gain a
  privilege (`no_new_privs`, so no `sudo`). Its environment is `PATH`, `HOME`, `DISPLAY`, `LANG`,
  `LC_ALL` and `TZ`.
- It shares the network of the pod. It can connect to every port and abstract socket on the loopback,
  and it can read the world-readable files outside `/atlas` and the temporary folders.

The browser folder is `/atlas/.atlas/browser`, on the volume that survives a pod restart. `profile/`
and `home/` belong to the browser user alone.

#### The files folder

`filesDir` (`/atlas/.atlas/browser/files`) is `root:48123` with mode `3770`. Only root and the
browser can open it.
- To upload, write the file there and give Chrome its path. The folder passes group 48123 to each new
  file, so a mode of `0640` or `0644` lets Chrome read it.
- Chrome saves downloads there. The agent reads them as root.
- The browser cannot remove or rename a file of root. It can create files and links, so create an
  upload with an exclusive open, and do not follow a link that you find there.

### Call a pod from the API

- `podCallRequestSchema`, `PodCallRequest`, `EPodCallKind`: the request that the API sends to the
  host that holds the session. Every kind carries `requestId`, `replyTo`, `sessionId` and
  `targetHostId`. A `follow` and a `renew` also carry `streamId` and a positive `ttlMs`; a `release`
  carries its `streamId` and ends that stream.
- `podCallReplySchema`, `PodCallReply`, `EPodCallFailure`: the answer. A `failed` answer with
  `EPodCallFailure.Fenced` means the host that answered lost the session, so the caller routes the
  request again. `EPodCallFailure.TimedOut` means that no answer came in time, from the host or from
  its pod, and the caller also routes an `invoke` again. `message` is display text only.
- `podStreamFrameSchema`, `PodStreamFrame`: an event, or a close with its reason, on a followed
  stream. `podReadySchema`, `PodReady`: the message that the host publishes when it holds the pod.
- `ELiveOpFailure`, `liveOpFailureSchema`, `CP_POD_OPS`, `EPodNotReady`: why the API cannot reach
  the op, the ops it calls on a pod, and the marker that tells a client to wait, not fail.

### Carry a frame over the link

- `hostFrameSchema`, `HostFrame`, `daemonFrameSchema`, `DaemonFrame`: the frame each side sends.
- `EDaemonErrorKind`, `ERunState`, `EDaemonCapability`: error kind, run state, hello capabilities.
- `exec.output-limit` (`EDaemonCapability.ExecOutputLimit`): the daemon stops the command when stdout and stderr together reach `outputLimitBytes`.
  The result can report `EExecOutcome.Cancelled` for this stop or a caller abort. Check `outputBytes` against the limit.
  Without an explicit byte limit, foreground `exec` calls (`deadlineMs` and `shellId`) stream the first 1 MiB and flush up to 128 KiB of tail at exit or backgrounding. The daemon marks omitted bytes and journals only the delivered stream. `outputBytes` counts the journal bytes, including the marker. Output truncation alone never stops the command.
  An extra byte to detect truncation counts toward the limit.
- `cancel-scope` and `scope-cancelled`: a host aborts every running key of one call scope — the
  `<scope>.<n>` steps, its `read.<id>` and `no-step.<id>` keys — and the daemon answers with the keys
  it stopped. `EDaemonCapability.CancelScope` announces it.
- `isReadOnlyOp(op)`: whether an op changes nothing in the pod, so a host can send a lost one again.
- `DAEMON_PORT`, `DAEMON_PORT_ENV`, `DAEMON_LINK_PROTOCOL_VERSION`,
  `DAEMON_LINK_PROTOCOL_MIN_VERSION`: the link constants. `DAEMON_PORT_ENV` names the variable that
  gives the daemon its port. `DAEMON_LINK_SCHEMA_HASH`, `DAEMON_PROTOCOL_HEADER`, `DAEMON_MIN_PROTOCOL_HEADER`: the
  hash of `hostFrameSchema` and the two headers.

### Read and publish live state

- `liveFrameSchema`, `LiveFrame`: one streamed update of a held session. A `delta` of kind
  `EStreamBlockKind.ToolInput` streams a tool call's input and carries the tool name in `tool`.
- `sessionLiveChannel(sessionId)`, `panelHoldKey(sessionId)`, `PG_WAKE_CHANNEL`, `PG_CHANGE_CHANNEL`: the names.
- `PG_CLOUD_CHANGED_CHANNEL`, `cloudChangedSchema`, `cloudChangedOfPayload(payload)`: the notice that
  the Cloud settings of a session changed. `settings` names the changed
  `ECloudSetting` values of `@dltech/atlas-core`.
  `cloudChangedOfPayload` returns `undefined` for a payload that it cannot parse.
- `PG_BACKLOG_CHANGED_CHANNEL`, `backlogChangedSchema`, `backlogChangedOfPayload(payload)`: the
  notice that the backlog of a project changed. `userId` names the owner of `projectId`.
- `PG_ROUTINES_CHANGED_CHANNEL`, `routinesChangedSchema`, `routinesChangedOfPayload(payload)`: the
  notice that a routine KPI of a project changed, with the same payload.
- `PG_PROJECTS_CHANGED_CHANNEL`, `projectsChangedSchema`, `projectsChangedOfPayload(payload)`: the
  notice that a user's own projects changed, which today means their sidebar order. `userId` names
  the owner, and a reader refreshes that user's project list only.
  `projectsChangedOfPayload` returns `undefined` for a payload that it cannot parse.
- `sessionChangeSchema`, `SessionChange`: one change notice. The optional `domains` (`ESessionChangeDomain`: `Record`, `Worktree`, `PullRequest`) name what the write changed. A change without `domains` is unknown and a reader must refresh everything.
- `frameStampSchema`, `compareFrameStamp({left, right})`: order two frames.
- `commandOutputFrameSchema`, `CommandOutputFrame`: one piece of a running command's output. `offset` counts
  the characters printed before `text`, and `source` changes when another host takes the command over, which
  restarts the offsets. `epoch` is the lease epoch of that host, so a reader drops a late frame of an
  older one. `commandOutputWatchSchema` is a viewer's lease on one call, and its `seen` names what the
  viewer already has, so a renewal gets only what it missed.
  `COMMAND_OUTPUT_WATCH_CHANNEL` and `commandOutputChannel({sessionId, callId})` name the channels, and
  `COMMAND_OUTPUT_TAIL_CHARACTERS` is the most a viewer is sent at once. `commandOutputInputSchema` and
  `commandOutputStreamSchema` type the `commandOutput.watch` subscription.

### Read preview tunnel recovery

- `previews.redialed` carries `PreviewTunnelRedial`: `id`, `reason` (`freeze` or `gap`), `gapMs`,
  `skewMs`, `stopMs`, `registerMs` and `ok`. `gapMs` is the wall-clock delta since the last
  heartbeat. `skewMs` is that wall delta minus the monotonic delta. Stop and registration durations
  use the daemon's monotonic clock.
- `PreviewTunnelStatus.recentRedial` holds the latest result for five minutes of daemon uptime, so
  a host that links during recovery can collect it through `previews.status`, and a host that links
  later does not report it again.

### Read a session's files

- `filesTreeInputSchema`, `filesSearchInputSchema`, `filesReadInputSchema`: browse, search and read.
  Each takes an optional `checkoutId` for that worktree instead of the launch directory; tree and read
  also take a `root`: `EFilesRoot.Context` reads the session's context folder instead of a checkout.
- `fileContentSchema`: what a read returns. `text` for a text file, `media` (kind, mime, base64) for
  an image, video or audio file, or `refused` with the reason. A text read that finds a NUL byte is
  refused as a binary file.
- `filesDownloadInputSchema`, `filesDownloadOutputSchema`: any file up to 100 MB. The pod stores the
  file with `putFile`, and the answer is its `name`, `size` and a `downloadUrl` that saves it.
- `liveOpTimeoutMsOf(op)`: how long the control plane waits for a pod op. `putFile` gets
  `PUT_FILE_TIMEOUT_MS`, and every other op `LIVE_OP_TIMEOUT_MS`.
- `filesSearchOutputSchema`: the paths in rank order, each with the `positions` of the matched
  characters, and `truncated`. The search includes dotfiles. The `searchFiles` op takes `cwd`, `query`
  and `limit`, and answers with the same shape. `FILES_SEARCH_LIMIT`: the limit that the API sends.

### Read a service's log

- `servicesLogInputSchema`, `servicesLogOutputSchema`: the session and service, and the last 64 KiB
  of that service's log as `text`, with `truncated` set when earlier output was dropped.

### Stream a terminal

- `terminalRowSchema`, `terminalListOutputSchema`, `terminalOpenOutputSchema`,
  `terminalMutationOutputSchema`, `terminalReadOutputSchema`: the terminal rows, and the open, close,
  rename, write, resize and read of one. `terminalReadOutputSchema` answers `offset`, `data` (base64),
  `totalBytes` and the `exited` exit, or `null`. `terminalExitInputSchema`: the `exitCode` and
  `signal` that a client records for a terminal that ended.
- `MAX_TERMINALS` (8): the most live terminals one session can hold.
- `terminalStreamFrameSchema`, `terminalStreamOutputSchema`, `terminalStreamAttachInputSchema`: the
  SSE fallback lane — `ready`, `parked`, `output`, `exit`, `closed` and `gap`, the async iterable of
  those frames, and the cursors a client attaches with. `TERMINAL_STREAM_BUFFER_BYTES` (262 144) caps
  one socket's outbound queue.
- `terminalTicketInputSchema`, `terminalTicketOutputSchema`: the ticket that opens the browser socket to
  the pod. The input is `{sessionId}`; the output is the `wss` `url`, the `ticket`, its `expiresAt` in
  epoch ms, and the `sessionId` the daemon echoes back.
- `terminalSocketClientFrameSchema`, `TerminalSocketClientFrame`: the browser frames, tagged `t` —
  `attach` (`v: 1`, the ticket, and the cursors), `input`, `resize`, `read` with its `reqId`, and
  `ping`.
- `terminalSocketServerFrameSchema`, `TerminalSocketServerFrame`, `terminalSocketReadyTerminalSchema`:
  the daemon frames — `ready` with the terminals and their offsets, `output`, `exit`, `read` with its
  `reqId`, `lost`, `gap`, `closed` with `restarted`, `draining` or `replaced`, and `pong`.
  `terminalSocketCloseReasonSchema` names the `closed` reasons.
- `TERMINAL_SOCKET_CLOSE`: the close codes of the socket, `unauthorized` (4401) and `replaced` (4409).
  `TERMINAL_SOCKET_PORT` (47301): the daemon's terminal socket port, separate from the daemon link.
  `TERMINAL_SOCKET_PORT_ENV` and `WEB_ORIGINS_ENV` name the variables that give the daemon that port
  and the browser origins it accepts; `DEFAULT_WEB_ORIGINS` is the default list.

### Speak the session API

- `sessionListInputSchema`, `sessionSummarySchema`, `sessionListOutputSchema`: one page of sessions. `archivedOnly: true` searches the archive. The optional `projectId` and `search` filters narrow the results. Set `limit` to 1 through 100. For the next page, pass the last row's `{ createdAt, sessionId }` as `after`.
- `sessionId` loads one session, even after sandbox cleanup. An archived row can carry an `excerpt` and `sandboxRemoved`. Restore it with `sessions.archive` and `archived: false`.
- `podPowerSchema`, `PodPowerOutput`: the power phase of a session's pod as the API reports it — the
  phase, the time it began as `since`, and the park error — which `sessionSummarySchema` carries as
  its optional `power`.
- `sessionCreateInputSchema`, `sessionPostInputSchema`, `sessionEventsInputSchema`,
  `sessionEventsOutputSchema`: create a session, post a message and read its events.
- `sessionViewInputSchema`, `sessionViewOutputSchema`: the status, context meter, spend, checkouts,
  linked pull requests, subscriptions and open MCP tasks (`mcpTasks`) of one session.
- `sessionMcpTaskSchema` and `SessionMcpTask`: one open MCP task as the view carries it. Its `id` is the `taskId` of a stop.
- `sessionStopMcpTaskInputSchema`, `sessionStopMcpTaskOutputSchema`: stop one open task of a session and answer whether it stopped.
- `sessionMcpTaskLinkSchema`, `SessionMcpTaskLink`: a page a task asks the operator to open, with its `host` and whether it was `opened`. A task carries them in `links`. `sessionAnswerMcpTaskInputSchema`, `sessionAnswerMcpTaskOutputSchema`: accept or decline it by `key`.
- `promptMarkSchema`, `sessionPromptsOutputSchema`: the visible operator messages of a thread as the
  `prompts` part of a stream view, which travels on its own so the marks are not resent with every
  context meter change.
- `sessionWithdrawInputSchema`, `sessionRetryInputSchema`, `sessionStopInputSchema`,
  `sessionCommandInputSchema`, `sessionCommandsOutputSchema`: withdraw a queued message, retry,
  stop, run a command and list the commands.
- `sessionWakeInputSchema`, `sessionSleepPodInputSchema`, `sessionHoldPodInputSchema`,
  `sessionPodMetricsInputSchema`, `podMetricsFrameSchema`: the pod power of a session, and its
  metrics stream.
- `sessionDraftPutInputSchema`, `sessionDraftGetInputSchema`, `sessionDraftClearInputSchema`: the
  unsent message of a session, or of the composer before a session exists.
- `backlogListOutputSchema`, `backlogReadOutputSchema`, `backlogOutcomeSchema`: what the project
  backlog answers. `BacklogItemView` adds the `holderTitle`, the `routineName` and the `sessions` that
  `found`, `asked` about and `worked` on an item, each a `BacklogSessionLink` or `null`.
  `BacklogItemSummary` leaves out its `problem`, `evidence` and `report`. `backlogDecisionsOutputSchema`: the
  open questions of every project of the user, each with its `projectName`.
- `backlogListInputSchema`, `backlogReadInputSchema`, `backlogAddInputSchema`,
  `backlogUpdateInputSchema`, `backlogAnswerInputSchema`, `backlogReleaseInputSchema`,
  `backlogStartInputSchema`, `backlogTalkInputSchema`, `backlogStartOutputSchema`,
  `backlogAnswerOutputSchema`: the `backlog` router. An answer names the `askedAt` of its question
  and returns the session that got it. An update moves an
  item with `place` and closes or reopens it with `to`.
- `routineListInputSchema`, `routineCreateInputSchema`, `routineUpdateInputSchema`,
  `routineRunsInputSchema`: list, create, update and read the runs of a routine. A routine's
  `publisher` (`EPublisher` from core) says who publishes its runs: the operator or the Atlas bot.
  The create and update inputs take it as an option, and a create without it means the operator.
  `routineRunOutputSchema` answers the `sessionId` that a run starts.
  `isRoutineFinished(routine)` tells whether a one-time routine already had its run.
- `routineKpiSchema`, `RoutineKpi`: one KPI of a routine with its newest points, oldest first, and a
  `target` that is a number or `null`. A routine carries them in the optional `kpis`.
  `routineKpiRemoveInputSchema` and `routineKpiRemoveOutputSchema`: remove one by `key`.
- `factoryViewSchema`, `factoryListOutputSchema`, `factoryListInputSchema`, `factoryReadInputSchema`,
  `factoryTurnOnInputSchema`, `factoryProjectInputSchema`, `factoryUpdateInputSchema`,
  `factoryAddJobInputSchema`, `factoryJobInputSchema`, `factoryRepositorySchema`,
  `factoryJobSchema`, `factoryRunSchema`, `factoryProjectSummarySchema` and
  `factoryFailedJobSchema`: the `factory` router. A routine of a job carries `jobKind`.
  `routinePromptOutputSchema` answers what a run of a routine is told.
- `browserWorkspaceStateSchema`, `BrowserWorkspaceState`, `browserTabSchema` and `BrowserTabState`:
  the tab workspace of a session. A tab has at least one history entry, and its `index` names one.
  A tab also has a `viewport`: `full`, or a `fixed` width and height. `BROWSER_NEW_TAB_URL` is the
  URL of an empty tab. `MAX_BROWSER_HISTORY` (50) is the longest history of a tab.
- `sessionBrowserGetInputSchema`, `sessionBrowserPutInputSchema`, `sessionBrowserSchema` and
  `sessionBrowserGetOutputSchema`: the read and the write of that workspace. A stored workspace
  carries its `updatedAt`. A read answers `browser: null` when no workspace is stored.
- `sessionChangesInputSchema`, `sessionChangesOutputSchema`, `sessionChangeContentInputSchema`,
  `sessionChangeContentOutputSchema`: the changed files of each checkout, and one file at one side.
- `sessionSubscriptionSchema`, `sessionSubscribeInputSchema`, `sessionUnsubscribeInputSchema`: a subscription has no expiry. `mediaPresignInputSchema`, `mediaConfirmInputSchema`, `mediaUrlInputSchema`: a composer upload, its confirmation, and the signed read of a stored picture.
- `ECredentialSource`, `ESandboxStatus`: the sandbox credential source and status.
- `usageReportInputSchema`, `usageReportDtoSchema`, `usageWindowDtoSchema`: a plan account's usage
  as the API reports it, by account id or by provider, with the time of the reading.

### Carry a message payload

- `inboxMessageSchema`, `InboxMessage`: a message body: `text`, `clientId`, `via`, `media`,
  `uploads`, `attachments` and `files`.
- `inboxFileSchema`, `InboxFile`: a context file a spawn attaches for the child, `{path, base64}`.
  Any bytes, text or binary. A message carries at most 32. They belong to the child's context
  folder, not the model.
- `inboxTextFileSchema`, `InboxTextFile`: the `{path, text}` shape of spawns stored before files
  were carried as base64. It still parses, and is never placed again.

### Repair a diagram

- `diagramRepairInputSchema`, `diagramRepairOutputSchema`: repair a Mermaid diagram in place, and
  return the repaired source, or the reason that it failed. `diagramRepairListInputSchema`,
  `diagramRepairListOutputSchema`: list the repairs that a session holds.

### Speak the stream protocol

- `parseServerMessage(raw)`, `parseClientMessage(raw)`: parse a frame, or refuse it.
  `StreamParseResult` holds the `StreamServerMessage` or `StreamClientMessage` in `message` when `ok` is `true`.
  On failure, `unknown: true` identifies an unknown frame type. `issue` gives the schema error for an invalid frame.
- A session subscribe accepts an optional `cache` (`EStreamCacheOutcome`) that names the state of the
  client's local cache. It accepts the non-negative integer telemetry `hydrateMs`, `writeFailures`,
  `skippedEvents` and `unreadableBase`, the boolean `degraded`, and `writeError` and `hydrateError`
  as an error name of 64 characters at most.
- A session subscribe resumes from an optional `afterSeq` and `afterHash`, and `afterHash` requires
  `afterSeq`. Compute `tailViewKey` with `sessionViewKeyOf({ views })` from `@dltech/atlas-core`. The server opens a tail only when the key equals its own. The retired
  `tailViewVersion` still parses and never opens a tail.
- `STREAM_PROTOCOL_VERSION`, `STREAM_PROMPTS_VERSION` (4), `STREAM_MAX_CLIENT_FRAME_BYTES`,
  `STREAM_TAIL_EVENTS`: the limits. A server sends the `prompts` view only to a client that declares
  `STREAM_PROMPTS_VERSION` or a higher version, and `mcpTasks` on the `session` view only from
  `STREAM_MCP_TASKS_VERSION` (5), because an older client refuses a view with an unknown field. A
  client below `STREAM_MCP_TASK_LINKS_VERSION` (7) gets one of the `links` of a task at a time in
  `link`, and one below `STREAM_MCP_TASK_LINK_VERSION` (6) gets them as words in its
  `statusMessage`.
- `EStreamClose`, `EStreamErrorCode`, `EStreamSurface`: the close reason, error and surface. An
  `events` frame carries `cursor`, the stored `{seq, hash}` of its last event, and `head`, the stored
  position at the head of the thread. A client resumes from `cursor` or `head`, not from a hash of
  the frame.
- A `sessions` subscribe answers with `snapshot` rows, then `upsert` and `remove` deltas for sessions
  that join or leave the list. A `projects-changed` frame carries no rows: it says that the owner's
  project list or its order changed, and the client reads `projects.list` again. It is additive to
  `STREAM_PROTOCOL_VERSION`, so a client that predates it drops the frame as unknown. A
  `backlog-changed` frame works the same way: it names the `projectId` whose backlog to read again.
  So does `routines-changed`, for the routines of `projectId`.
- `EStreamBrowser`: the browser family that a session subscribe can declare in `browser`. It is the
  `@dltech/atlas-core` enum, re-exported.
- `streamCacheStoreSchema`: the optional `cacheStore` of a session subscribe. It accepts a lowercase
  UUID. Any other value is dropped, not refused.

### Run the daemon side of the link

- `DaemonEngine`: the engine that holds a connection, replays the journal and runs the ops.
  `open({resumeCalls})` opens it. With `resumeCalls: true` it first continues the journaled calls
  that still run, for a daemon that took over the processes of the one before it. `detach({graceMs})`
  leaves without stopping work: a resumable call stays journaled as running, and any other call gets
  `graceMs` to finish before it is answered as interrupted.
- `epochs?: EpochKeep` (`{held, keep}`) keeps the highest accepted epoch outside the process. The
  engine reads it when it is built. A `hello` that raises the epoch is answered once `keep` returns,
  or once the promise it returns resolves; a rejected promise is reported and the `hello` gets no
  answer. So a replaced daemon still refuses an older host, also when no call ran at the newer epoch.
- `defineOp({op, deadlineMs?, run, resume?})`, `DaemonGroup`, `DaemonGroupFactory`, `CallContext`:
  one op in one group. With `deadlineMs`, a call that runs longer fails with
  `deadlineMessage({op, deadlineMs})` and its `ctx.signal` aborts, so the op stops its process.
  `resume` continues a journaled call without starting anything, and answers `null` when there is
  nothing to continue, which reports the call as interrupted. A group can also give `resumed()`,
  called after the resume, and `detach()`, which replaces `stop()` when the engine detaches.
- `ctx.durable` (`DurableCall`): the call's output file and the hooks for a process that writes to
  it without the daemon: `outputFile`, `outputGrew({lost?})` and `afterPersist(task)`.
- `invokeOp({handler, op, ctx})`: runs one registered op to a `CallResult`, deadline included.
- `MemoryCallStore`, `CallStore`, `CallJournal`, `parseCallJournal`, `ECallJournalState`: the journal
  a restart replays, the port of a stored one, and the parse of a stored one. A store that survives a daemon replacement also gives `listRunning()` and `outputPath(key)`. After a restart the current holder can acknowledge a completed journal without replaying the call. Running journals stay available for recovery. A read-only op stays in memory and runs again after a restart or an eviction. The engine writes the finished `<scope>.<n>` reads of a call scope to the `CallStore` only when a changing op of that scope starts, so a replay sees what the scope saw.
- `CALL_RETENTION`, `CallRetention`: how long the engine keeps a finished call that no holder
  acknowledged: one hour of pod uptime and 256 MiB in total. The engine evicts older records in the
  background and never evicts a running call.
- `daemonToken({secret, sandboxName})`, `daemonTokenMatches({want, token})`: the token the host
  presents, derived from the sandbox name.
- `mintTerminalTicket({daemonToken, sessionId, userId, ttlSeconds, nowMs})`,
  `terminalTicketValid({daemonToken, ticket, nowMs})`, `TERMINAL_TICKET_TTL_SECONDS` (60): the `tt1`
  ticket the API mints and the daemon verifies offline for one pod. It rides the `./engine` subpath
  only, because it signs with `node:crypto`.

### Link to the Mac app

- `MAC_LINK_PATH`, `MAC_LINK_PROTOCOL_VERSION`, `jsonRpcMessageSchema`, `macServerTransportSchema`:
  the relay, the version the Mac app puts in its hello frame, and its transport.
- `MacLinkTransport` includes a session-bound `browser` channel for Atlas in addition to the MCP transports. `macServerTransportSchema` does not allow a configured MCP server to select that channel.
- `EBrowserAction`, `browserInputSchema`, `browserRequestSchema`, `browserActivitySchema` and `browserResultSchema` describe tab actions, their session and call IDs, confirmed execution and results. The actions are `tabs`, `open`, `snapshot`, `read`, `screenshot`, `navigate`, `click`, `hover`, `fill`, `type`, `select`, `press`, `scroll`, `back`, `forward`, `reload`, `close`, `wait`, `eval`, `console`, `network`, `dialog`, `upload`, `drag` and `batch`; `inspect` stays as a deprecated alias of `snapshot`. `open` takes a `url` and an optional `place` (`EBrowserPlace`: `mac` or `sandbox`): it starts a new tab of the session's browser and answers its `tabId`. No other action or step takes `place`. `tabs` refuses a `tabId`. Every other action needs one, so call `tabs` or `open` first. A `ref` (such as `e3` or `@e3`, normalised to `e3`) addresses one control from the snapshot on click, hover, fill, select, scroll, snapshot, read, drag, upload and wait; `type` and `press` go to the focused field and take no ref. A locator of `role` (such as `button`) and `name` (the accessible name or visible label) may stand in for a ref on the same actions; `name` may go alone, and so may `role`, which then finds the one element of that role (such as `main` or `dialog`); an exact case-insensitive match wins, then a unique substring, and several matches answer with their refs instead of guessing. `full` adds the page text to a snapshot, `read` returns the visible text of a ref, a locator or the whole page without `eval`, and `offset` skips that many lines of a snapshot or a read to pass the size cap (the cap note names the next `offset`). `click` adds `button` (`EMouseButton`) and `count` (1–3), `drag` adds `toRef` or `toX`/`toY`, `wait` adds `text` (with `gone` to wait for it to leave), `ref` or a locator with `gone`, `urlIncludes`, `networkIdle` (the network is quiet for 500 ms; a network that stays busy ends the wait without a failure) and `timeoutMs` (30,000 at most), `eval` adds `script`, `console` adds `clear`, `dialog` adds `accept` and an optional `text`, `upload` adds `paths` (1–10 workspace paths) and `batch` adds `steps` (1–20 actions, each validated like a top-level action; `open`, `tabs`, `screenshot`, `upload` and `batch` are not steps, and a step without a `tabId` uses the batch `tabId`; a `snapshot`, `read` or `eval` step keeps its full result). `press` takes a key name, a function key, one printable character or a modifier chord such as `Shift+Tab`. `browserRequestSchema` also carries an optional `files: [{name, mimeType, base64}]` that the API fills for `upload`. Import their `BrowserInput`, `BrowserStep`, `BrowserFile`, `BrowserRequest`, `BrowserActivity` and `BrowserResult` types from `/mac-link`. `browserStartedSchema` (`BrowserStarted`) is what a running `browser` call streams: that activity from the Mac, or `{ place: 'sandbox' }` once a sandbox action starts.
- `isPrivateAddress(url)`: whether a URL names this machine or a private network, such as
  `localhost`, `10.0.0.4` or `[::1]`. The API opens such an address in the sandbox browser, and
  clients use the same rule for a call that has no result.
- `copySignIns` takes `sites` (1 to `SIGN_IN_MAX_SITES` host names) and `path`, and `applySignIns`
  takes `path`. Both work on the browser profile, so they take no `tabId`, and neither is a `batch`
  step. The Mac app asks the operator each time.
- `signInFileSchema`, `SignInFile`, `signInCookieSchema`, `SignInCookie`: the sign-in file, version
  `SIGN_IN_FILE_VERSION` (1): `copiedAt`, `profileId`, `sites` and `cookies` in the shape of the
  DevTools `CookieParam`. `ECookieSameSite`, `ECookiePriority` and `ECookieSourceScheme` hold its
  enum values. A cookie outside `sites` fails the schema. A file is at most
  `SIGN_IN_FILE_MAX_BYTES` (6 MiB). `browserRequestSchema` and `browserResultSchema` carry it in
  `signIns`.
- `signInSiteSchema` trims and lowercases one host name, and refuses an IP address or a single
  label. `isHostInSites({ host, sites })` matches a host or a cookie domain against the sites at a
  dot boundary.
- `macLinkPresenceKey(userId)`, `macLinkChannel(userId)`: the presence key and frame channel of a
  user. The API writes them so that an instance from before several Macs can still reach one Mac.
  `MAC_LINK_PRESENCE_TTL_SECONDS` (60) is how long a presence lasts.
- `macLinkDevicesKey(userId)`, `macLinkDeviceKey`, `macLinkDeviceChannel`: the set of Macs of a
  user, the instance that holds one Mac, and the frame channel of that Mac. `macLinkDeviceKey` and
  `macLinkDeviceChannel` take `{ userId, deviceId }`, as do `macLinkDeviceSeenKey` and
  `macLinkActiveKey` (when the operator last used Atlas on that Mac).
- `macLinkEpochKey({ userId, deviceId })`: the counter that numbers the connections of one Mac. The
  connection with the highest number owns the Mac.
- `macLinkAffinityKey({ userId, sessionId })`: the Mac that holds a session's browser tabs.
  `MAC_LINK_MEMORY_TTL_SECONDS` (14 days) is how long affinity and activity last after their last
  use.
- `macLinkSeenKey(userId)` marks a Mac that connected lately and lasts
  `MAC_LINK_RECENT_TTL_SECONDS` (120). `macLinkReturnChannel(userId)` announces that a Mac connected.
- `MAC_LINK_PING_INTERVAL_MS` (20,000) is how often the host pings the Mac app.
  `MAC_LINK_SILENCE_LIMIT_MS` (45,000) is how long either side waits without hearing from the other
  before it drops the socket. The Mac app then reconnects.
- `macHostFrameSchema`, `macClientFrameSchema`, `macRelayFrameSchema`: the host frames, the client
  frames, and the relay envelope that carries one frame to a peer. The client frame `activity`, with
  an optional `sessionId`, says that the operator used Atlas on this Mac, and in which session.
- `macDeviceMessageSchema`: what travels on the channel of one Mac. It is a relay envelope, or the
  notice that the same Mac connected again to another instance, with the `supersededBy` number of the
  newer connection.

### Test against a fake daemon

- `createInMemoryDaemon({ version, sandboxName, secret, groups?, capabilities? })`: an async factory
  for a daemon that serves the link from memory. `capabilities` sets what its hello reply declares. `inMemoryDaemonToken`: the token that its hello frame needs.
- `FrameQueue`, `sessionOverQueue({ queue, sendText, close, closed })`: a queue of parsed daemon
  frames, and a host session that sends over it.
- `MemoryFileSystem`, `fakeDaemonGroups({ fs })`: an in-memory filesystem, and the fake op groups
  that run over it.
- `describeDaemonConformance(target)`, `DaemonConformanceTarget`, `DaemonHandle`: the suite that a
  daemon target must pass.

## Usage

```ts
import { daemonFrameSchema, type DaemonFrame } from '@dltech/atlas-protocol'

export function frameOf(text: string): DaemonFrame {
  const parsed = daemonFrameSchema.safeParse(JSON.parse(text))
  if (!parsed.success) throw new Error('the daemon sent an invalid frame')
  return parsed.data
}
```

## Rules

- Parse every frame with its schema. Do not cast a wire value.
- Add an op and register it in `callOpSchema` and `okCallResultSchema`. Never add a loose `unknown`
  payload to a frame.
- Change a schema and bump the matching version constant (`DAEMON_LINK_PROTOCOL_VERSION`,
  `STREAM_PROTOCOL_VERSION`) in the same change. `hostFrameSchema` also raises both daemon link
  constants and `DAEMON_LINK_SCHEMA_HASH`; `bun scripts/check-daemon-link-skew.ts` enforces it.

## See also

- [docs/architecture.md](../../docs/architecture.md) for the daemon and the link.
- [docs/decisions/0017-wire-protocol-skew.md](../../docs/decisions/0017-wire-protocol-skew.md).
- `apps/daemon` for the op implementations, and `@dltech/atlas-host` for the other end.
