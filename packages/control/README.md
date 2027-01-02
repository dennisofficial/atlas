# @dltech/atlas-control

The control-plane library. It holds the thread record, the sessions, the leases, the inbox, the
subscriptions and the routines. The API and the Trigger.dev worker run it. It is the only writer of
a thread's event log.

## Owns

- `ControlPlane`: every write and read of the control plane, over a store port.
- The session lifecycle: create, title, rename, archive, mark read, and the peer and teammate messages.
- The thread record: the hash-chained event log, the reads, the blobs and the plugin views.
- The holder leases, the claims, the pod wakes, the pod park state and the host presence.
- The inbox, the subscriptions and their endings, and whether polling has to keep a subscription
  fresh (`pollBacked`, read from the App installations and active hooks that cover its repo).
- The MCP task rows: one row per task a server answered a call with, its lease, its polling cadence
  and its ending.
- The terminals, the worktree changes and the change-blob garbage collection.
- The routines: the rows, the runs and the due check.
- The software factory: its settings and its jobs.
- The project backlog: the items, their history, the claims, and the claims that end with a session.
- The sandbox run rows and the compute sum.
- Two store adapters: `PostgresControlStore`, and `InMemoryControlStore` for a spec.

## Does not own

- The event ids and the event body shapes. `@dltech/atlas-core` owns them.
- The HTTP procedures and the SSE stream service. `apps/api` and the agent host own them.
- The trigger.dev schedules. `apps/trigger` owns them.
- The database client and the migrations. `@dltech/atlas-db` owns them.

## Entry points

| Import                           | Use it for                                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-control`          | `ControlPlane`, the store port, the refusal kinds and the routine service.                                                      |
| `@dltech/atlas-control/postgres` | The Postgres store, `threadOwnerOf`, `NO_EXPIRY_AT` and the session write and view helpers.                                     |
| `@dltech/atlas-control/testing`  | `InMemoryControlStore`, the conformance suites and the fake content stores.                                                     |
| `@dltech/atlas-control/s3`       | The S3 change and context content stores, their settings, and `routineFolderAccessOf`, the credential for one routine's folder. |

## Capabilities

### Run a session

- `createSession`, `createSessionWithMessage`, `setSessionModel`, `renameSession`,
  `titleUntitledSession`, `setSessionArchived`, `markSessionRead`. `setSessionArchived` archives every unarchived nested descendant of the session, recursively, at the same stamp, and returns their ids; unarchiving it restores exactly the nested descendants whose `archivedAt` equals the session's own stamp. Sessions spawned with `spawn_session` (`nested: false`) are never touched.
- `archiveSpawned({ fromSessionId, sessionId })`: archive a session the caller spawned and record `session-archived` in its inbox. Returns a `SpawnedArchive` whose success carries the archived session's `title`, or null when it has none, and the ids of the nested descendants the cascade archived in `descendants`.
- `isReadableSession` distinguishes retained archives from deleted non-archive rows. Only the owner can read the transcript, including saved images and diagrams. Restoring acquires the pod retirement lock before the session row lock.
- `listSessions`, `listSessionDigests`, `countSessionBuckets`, `readSession`, `sessionsOf`,
  `readSessionBusy`. `ControlSessionRow` and `ControlSessionDigest` are the rows that `listSessions`
  and `listSessionDigests` return.
- A digest listing filters on the archived state, on a search of the title and the first message,
  and on a keyset cursor. A digest row always has `firstMessageAt`. It has `firstMessageText` only for a session without a title, for a search, or when `includeFirstMessageText` is set, because the text costs a parse of the whole message. Set `includeExpiredArchives` for an explicit archive or single-session lookup to include archived sessions after sandbox cleanup. Unarchiving restores their history in place without waking a sandbox. `listSessionDigests` adds each session's view only when `withView` is
  true. Pass a `timings: DigestTimings` from `emptyDigestTimings()` to get the phase times.
- A list never rebuilds a view inside its own transaction. A stale stored view keeps its last readable status and branch while `timings.staleRows` counts it; a missing or unreadable view is listed with `view: null`. The plane catches each stale session up in the background, one session per transaction, with no timer, and announces it so the sessions stream pushes the caught-up row, even when another writer completed the repair first. `viewCatchUpIdle()` settles that work. A failed catch-up reaches `ControlPlaneParams.onViewCatchUpFailure` as a `ViewCatchUpFailure` and leaves the row stale for the next list.
- `readMarkReadSnapshot({ sessionId })`: the `MarkReadSnapshot` (`readSeq`, `lastTurnSeq`, `headSeq`, `waiting`) of one session in one transaction, without the branch, pull request or sandbox reads of a digest. `readDigestPullRequest({ sessionId })`: only the `pullRequest` field of that session's digest view.
- `spawnPeer`, `messagePeer`, `reportToSpawner`, `podSessionsPlaced`, `podPeersPlaced`.
- `messagePeer({ ..., attachments? })` posts canonical `Attachment` references into the peer's inbox message, and `reportToSpawner({ ..., attachments? })` into the spawner's `agent-reported` notice. The files a message carries therefore reach the receiver from durable storage, not from the sender's sandbox.
- `sessionsOf({ sessionId, allProjects?, includeArchived? })`: the roster a session lists, up to 100 digests with views, newest first. It holds only the caller's project unless `allProjects` is true or the caller has no project, and leaves archived sessions out when `includeArchived` is false (the default is true). It returns the caller's `projectId` and `projectNames`, every project the user owns by name.
- `spawnPeer({ ..., projectId? })` creates the session in the spawner's project, or in `projectId` when the spawner's user owns that project; any other project is refused.
- `setSandboxInstanceId`, `setSandboxStatus`, `clearSandboxStatusReason`, `recordPodDesired`,
  `recordPodApplied`, `recordPodDisk`, `recordPodFailed`, `recordPodWaiting`, `parkPod`,
  `failPodPark`, `clearPodPark`. `clearSandboxStatusReason` drops the reason a failed start
  recorded. The pod keeps the status Agent37 last reported, so a `waking` or `starting` status
  with no reason reads as starting again instead of failed. `claimPodWait` takes one recorded wait.
  `cancelPodWait` reverts a resize that waits for the pod to go idle; both return false if none.

### Append to the thread record

- `createThread({ sessionId, threadId })`, `head({ threadId })`, `readThread({ threadId })`.
- `readCheckpoints({ threadId, foldVersion })`: the thread head, its visibility and up to three `ThreadCheckpoint` headers (every column but `state`) of that fold version whose `headHash` still equals `Event.hash` at their `atSeq`, newest first, plus `newest`, the first of them with its `state`. One statement outside a transaction, so a claim costs one round trip. `newest` is absent when the stored state cannot be unpacked.
- `readCheckpoint({ threadId, foldVersion, atSeq })`: one full `ThreadCheckpoint` row with its `state`, or `undefined` when no such row exists (pruned since its header was read) or its state cannot be unpacked. A claim reads an older row this way, so it never transfers the states of rows it does not use.
- `writeCheckpoint(row)`: stores a derived host-state row. It refuses (`{ written: false, refusal }`, `ECheckpointRefusal`) a digest that does not match, an `atSeq` past the head and a `headHash` that is not the event hash at `atSeq`. A row is stored in full at any size. The Postgres store compresses `state` (`zstd:` and base64) and reads a row an older release stored as plain JSON; `digest` and `stateBytes` describe the uncompressed state. An older `atSeq` never replaces a newer row of the same fold version. It keeps the three newest rows and one deep row (at least 1,000 events older) and drops the rows of every other fold version. It also sweeps up to 20 rows of other fold versions from any thread once they are an hour old. A row of `PENDING_INPUTS_FOLD` (core) is the stored count of a thread's waiting inputs: it keeps only its newest row, drops and sweeps no other row, and no other write drops or sweeps it, so it survives a change of the fold key. It holds no lease.
- `readThreadSummaries({ threadIds, foldVersion })`: per thread `{ headSeq, headHash, checkpoint?: { atSeq, headHash, pendingInputs, owesEnding }, inputs?: { atSeq, headHash, pendingInputs } }` from one statement. `inputs` is the stored count of waiting inputs, the same under every `foldVersion`. Either row is fresh when its `atSeq` and `headHash` equal the head.
- `queuedThreadIds({ sessionId })`: the threads of a session with an unconsumed inbox row, each once.
- `append({ threadId, epoch, events, blobs? })`: returns an `AppendOutcome`. A refused append
  carries its `refusal` and the current head.
- `readEvents({ threadId, afterSeq, limit, visible, hiddenTypes?, onlyTypes?, onlySeqs?, excludeTypes?, maxBytes?, throughSeq?, timings?, deferDecode? })`, `readBlob`,
  `blobReferencedBy`. `MAX_READ_LIMIT` and `MAX_SESSION_LIST_LIMIT` cap a read. The store applies
  `onlySeqs` alongside visibility and type filters before paging. An empty list matches nothing.
  `throughSeq` ends the read at that seq: no row past it, no `next` once it is reached, and no
  commit extension past it, so a caller can read seq ranges in parallel. With `maxBytes`, the
  Postgres store reads one page in one statement, however many summaries split the visible range.
  With `onlySeqs` or `onlyTypes`, a page does not add rows to finish a commit. The page's
  `lastHash` is the stored hash of its last row, for a resume. A `timings: ReadEventsTimings`
  out-param gains the milliseconds the read spent decoding rows into events. With `deferDecode`
  the page comes back with `events` empty and a `decodeLater()` that decodes its rows, so a
  caller can ask for the next page before it spends time decoding this one.
- `readEventCursor({ threadId, seq })`: the stored `{ seq, hash }` at exactly that sequence, without the event body; missing rows return `undefined`.
- `AppendHook`, `ViewChangeHook`, `ChangeFeed`: the hooks an append calls before it commits and
  after it moves the session view, and the change pointer it sends.

### Read a session view

- `readSessionView({ sessionId, threadId })`: the session view that a follow stream reads.
- `readTailBase({ sessionId, threadId, tailFrom })`: the `TailBase` of a catch-up frame. It includes each open call and never reads the body of a call that finished before the last resumable turn.
- `sessionViewKey()`: the `sessionViewKeyOf` of the plugin views that this plane folds. A stored `SessionView` row seeds a fold only when its `foldKey` matches. A null or another key is stale, and the next read catches that one session up. Digest listings can display its last readable core projection while repair runs, but never fold from it. Every plane that reads session views needs the same `pluginViews`, or the planes rewrite each other's rows.
- `SessionViewRow` has `foldKey: string | null` and no `version`.
- `tx.readDigestViews({ sessionIds, threadIds })` and the mark-read snapshot serve each view's last readable core projection: `state` with `pluginViews` emptied, which the digest reads and never folds. A row is served that way only while its `digestAt` equals its `updatedAt`; a row an older writer touched, or one written before the columns existed, serves the full `state`.
- `pricedView({ at, value, compute? })`: the priced `SessionViewOutput` of a control session value.

### Read the operator messages

- `readPrompts({ sessionId, threadId, afterSeq, held? })` extends a `PromptMarkFold` with operator messages, rewinds and summaries after `afterSeq`.
  It reads `PROMPTS_PAGE` rows at a time. Apply the visibility rules to the marks with
  `visiblePromptMarks` from `@dltech/atlas-core`.
  Keep the `PromptMarksRead.fold` as `held` for the next read. Resume at `throughSeq`, the greater of the head sequence and `afterSeq`.
- `sessionSummaryOf({ digest, now })`: returns the `SessionSummary` of a session digest. A session
  with no title is `naming` for `NAMING_WINDOW_MS` after its first message. `fallbackTitleOf(text)`
  cuts a message to a title of `FALLBACK_TITLE_CHARS` characters, or returns `null` for blank text.
- `readSessionStatus({ plane, sessionId, threadId })`: returns the status of a session view.
  `STATUS_EVENT_LIMIT` (1,000) is the default page size of the API's session events read.
- `idleReleaseGuardOf({ entries, failure, wantsHolder })`: returns an `IdleReleaseGuard` with the
  inbox head, the reasons, and the `heldIds` that a failed start holds back.

### Hold a lease

- `grant`, `revoke`, `currentLease`, `claimNext`, `leasesHeldBy`, `clearStartAttempts`,
  `clearStartHold`, `wake`, `hostPresent`.
- `revoke({ sessionId, wantsHolder, holdUntil? })` clears the holder and bumps the epoch in one
  write. A `holdUntil` also writes the instant until which the wanted lease holds the pod, which
  is how a Start press keeps the pod up for the message that follows.
  `clearStartHold({ sessionId, epoch })` drops that instant and refuses with a stale epoch when
  the lease has moved on since the holder read it.
- `LeaseConflictError`, `MainThreadOnlyKindError`, `MessageOriginRequiredError`,
  `UnknownThreadError`, `SeqConflictError`, `RecordCorruptError`: the errors a caller must read.
  `RecordCorruptError` means a stored event or its visibility state fails its check.

### Post, subscribe and open a terminal

- `post`, `withdraw`, `readInbox`, `readInboxEntry`; `INBOX_KIND_WITHDRAW`, `withdrawPayloadOf`.
  A `receipt` key makes a post once for good; a plain `clientId` dedupes in the last 200 entries.
  `post` throws `MessageOriginRequiredError` for a message that names no origin.
  `deleteInboxEntry({ sessionId, inboxId })` removes one entry and returns whether it did.
  `isMainThreadOnlyKind(kind)`: whether an inbox kind goes only to the main thread.
- `subscribe`, `unsubscribe`, `endSubscriptions`, `listSubscriptions`.
  `endSubscriptionsIn({ tx, rows, by, reason, at, endedBefore? })` ends rows inside a `ControlTx` you hold.
- A plane that reads the state of a subscription target takes `targetStates` in
  `ControlPlaneParams`. `@dltech/atlas-github` supplies the GitHub port.
- `listTerminals`, `readTerminal`, `createTerminal`, `renameTerminal`, `markTerminalOpen`,
  `endTerminal`, `endTerminals`, `deleteTerminal`. Use `CreateTerminalParams` and `EndTerminalParams` to start and end a terminal.
  Read `TerminalState` and `TerminalEndedReason` from the `ControlTerminalRow`.

### Follow an MCP task

- `startMcpTask({ sessionId, threadId, toolCallId, server, serverUrl, tool, serverTaskId, discover, pollIntervalMs })` opens one row under the session lock, reusing the open row for the same server and task id, and announces the session view. `claimMcpTasks({ owner, leaseMs, limit })` hands due rows to one owner with a `SKIP LOCKED` claim, cancel rows included once their `nextPollAt` is due; `updateMcpTask(update)` writes fenced on the lease owner; `nextMcpTaskPollAt()` names the earliest upcoming check.
- `finishMcpTask({ taskId, leaseOwner, outcome, text, reason? })` ends the row and posts the `mcp-task-ended` inbox event in the same transaction. `text` is server-supplied only. `stopMcpTask({ sessionId, taskId })` ends it at once with outcome `stopped` and leaves a best-effort `tasks/cancel` for the poller, given up 10 minutes after the ending. Archiving a session ends its open tasks without posting a wake.
- `listMcpTasks({ sessionId })` is the session view's `mcpTasks`: the open rows only, each with the `links` that the operator can still answer. `answerMcpTaskLink({ sessionId, taskId, key, action })` saves the operator's answer for the poller to send; `{ answered: false }` means that link no longer waits, and a decline after an `accept` stops the task. `releaseMcpTasks({ owner })` frees the leases of a host that stops claiming. `McpTaskRow` is a claimed row, and `McpTaskUpdate` is a fenced write.

### Keep the project backlog

`plane.backlog` is a `Backlog`. Every call takes the `BacklogScope` (`userId`, `projectId`) and
throws `BacklogNotFoundError` when that user does not own the project. The rules are in
`@dltech/atlas-core`, and `docs/slices/project-backlog.md` is the design.
- `list({ states?, routineId?, query?, limit? })`: summaries without `problem`, `evidence` and `report`, in
  rank order, and the last closed first when every state is a closed one. The open states are the
  default. `routineId: null` reads the items without a routine. `query` matches every word in the
  title, the problem, the evidence, the report or the drop reason. `total` counts past `BACKLOG_LIST_LIMIT`.
- `read({ number })`: one item with its history, or `undefined`.
- `add({ draft, place?, by })`: a `BacklogDraft` at the end of the list or at `place`.
- `change({ number, changes, place?, pullRequest?, by })`: applies every `BacklogChange` or none of
  them. `pullRequest` links one with the state it has now.
- `followPullRequestIn({ tx, pullRequest, previousState, at })`: moves the items of a pull request in
  the transaction that stores its state, and links a new one to the item its session works on.
- `claim({ number, sessionId, area?, by })`: one session wins, also when many ask at once.
- `start({ scope, by, request })`: creates a session, gives it the claim and posts the item as its
  first message. A refusal creates no session. `talk` opens a session with the item as context and
  claims nothing. Both return the `outcome` and the `modelRef` of the new session.
- `answer({ scope, by, request })`: stores the answer, gives the item back to the session that asked
  and posts the answer to it, in one transaction. An archived session is restored first. When the
  session is gone, a new one of the same routine gets the item and the answer. The same answer sent
  twice is posted once, and an answer to an older question throws `BacklogInvalidError`.
- `decisions({ userId })`: the open questions of every project of the user, oldest first.
- `backlogChangesOf(update)`: the `BacklogChange` list of a wire update.
- Each write that changes something announces the project on `PG_BACKLOG_CHANGED_CHANNEL`.
- `change` and `claim` return a `BacklogOutcome`. A refusal carries its kind, a `message` to show and
  the `holder`. An unknown item throws `BacklogItemNotFoundError`, and a wrong routine, place or
  session throws `BacklogInvalidError`. A `receipt` makes a write happen once for a retried call.
- Archiving a session and recording its failure end its claims in the same transaction.

### Track the worktree changes and the context mirror

- `upsertChanges`, `readChanges`, `readChangesSummary`, `readChangeFile`, `changesUpdatedAt`,
  `changeBlobsPresent`, `changeBlobsUnreferenced`, `deleteChangeBlobs`. `WorktreeChangesWrite` and `WorktreeChangesRead` include `ChangedFileWrite` rows. `WorktreeChangesSummary` omits them.
- `changeHashOf`, `changeBlobKey`, `ChangeContentStore`, `ContextContentStore` (`presignPut`, `exists`).
  Use the hash from `ChangeBlobRow` and a lifetime in milliseconds for `PresignPutArgs` or `PresignGetArgs`.
  Only a download accepts `contentType` and `downloadName`.
- `runChangesGc` and `runContextFilesGc({ store, content, graceMs? })`: remove blobs no row uses.
  `CHANGES_GC_GRACE_MS` and `CHANGES_GC_ROW_LIMIT` set the default of the first.
  `CONTEXT_FILES_GC_GRACE_MS` and `CONTEXT_FILES_GC_ROW_LIMIT` set the default of the second.
  `ChangesGcParams` pairs a `ChangesGcStore` with `ChangesGcContent`. Check `ChangesGcSummary.failures` for partial failure.
  `ContextFilesGcParams`, `ContextFilesGcStore`, `ContextFilesGcContent` and `ContextFilesGcSummary`
  are the same for the second.
- Context mirror: `upsertContextFiles`, `removeContextFiles`, `listContextFiles`, `contextFileOf`,
  `contextDigestsReferenced`, `commitContextFile` (locked), `removeContextBytesIfUnreferenced`.
  Omit `updatedAt` from a `ContextFileRow` to form a `ContextFileWrite`.
- Context restore after a pod replace: `markContextRestorePending({ sessionId, at })`,
  `readContextRestorePending({ sessionId })` and `consumeContextRestorePending({ sessionId,
  pendingAt })`, which clears the marker only when it still holds the value read.

### Record a sandbox run

- `sandboxRunRecorderOf({ store, ids, now })`: a `SandboxRunRecorder` with `open`, `close`, `meter`,
  `meterMany` and `compute`. `meterMany` meters several instances after one read of their rows.
  `PostgresSandboxRunStore` is the `SandboxRunStore` over a `Db`. A store adapter also implements
  `runsForInstances`.

### Run a routine

- `createRoutine`, `updateRoutine`, `deleteRoutine`, `listRoutines`, `readRoutine`,
  `listRoutineRuns`, `listRoutineRunsWithStates`, `runRoutine`, `runRoutineNow`. A run-now records its run as a scheduled run
  does (a `started` run row, `lastRunAt` and `lastSessionId`) and keeps `nextRunAt`. A `once`
  routine turns itself off when `runRoutine` starts its session, and keeps `nextRunAt`.
- `listRoutineRunsWithStates` adds the `state` of each run's session, read in one batch. A run
  whose session failed also gets that failure as its `reason`. `routineRunsOf` returns these runs.
- A routine's `publisher` says who publishes its runs: the operator or the Atlas bot. A run copies it
  to the session it starts, so a later edit does not change that run. `spawnPeer` gives the new
  session the publisher of its spawner.
- `RoutineRow`, `RoutineRunRow`, `RunRoutineResult`: the row of a routine, the row of its run, and
  the result of a scheduled run.
- `routineCreateOf(plane)`, `routineGetOf`, `routineListOf`, `routineUpdateOf`, `routineRemoveOf`,
  `routineRunNowOf`, `routineRunsOf`: the same operations over a `RoutinePlane`.
- `MINIMUM_ROUTINE_GAP_MINUTES` (5), `RoutineInvalidError`, `RoutineNotFoundError`.
- Routine creation, updates, deletion and manual runs accept a `receipt` (`{ threadId, stepKey }`) through either interface.
  `createSessionWithMessage` also accepts it. A scheduled run does not.
  A repeat call with the same receipt returns the first result. Use `readEffectReceipt(receipt)` to read it without another write.

### Run a software factory

`plane.factory` is a `Factory`. A job is a routine with a `jobKind`. The design is in
`docs/slices/software-factory.md`.
- `read({ userId, projectId, since? })`: the settings, the jobs with their KPIs, next and last run,
  the missing data sources, and what shipped since `since` (7 days by default): at most 200 items,
  with the true count in `shippedTotal`.
- `overview({ userId, since? })`: one line for every project of the user, and the 50 oldest open
  decisions with their true count in `decisionsTotal`. `lastRuns` of a project holds the last run
  of each of its jobs that has run. It reads jobs and backlog only for projects that have a
  factory, in a fixed number of queries.
- `turnOn`, `turnOff`, `change` and `addJob`: the writes. Each accepts a `receipt`, and a replayed
  call writes nothing. `turnOn` takes the jobs to create or change. Without them, a project that
  never had a factory gets the templates that start on. Its `timezone` is for new jobs only.
- `runPrompt({ userId, routineId })`: what a run of the routine is told.
- A scheduled run of a job whose factory is off answers `skipped` with `factory-off` and starts no
  session.
- `FactoryRefusedError` and `FactoryNotFoundError`: the refusals. `FactoryScope`,
  `FactoryTurnOnRequest`, `FactoryChangeRequest` and `FactoryAddJobRequest`: the request types.

### Keep the KPIs of a routine

`plane.routineKpis` is a `RoutineKpis`. Each call but `ofRoutines` takes a `RoutineKpiScope`
(`userId`, `routineId`, an optional `projectId`) and throws `RoutineNotFoundError` when the scope does
not own the routine. The field rules are in `@dltech/atlas-core`.
- `list(scope)`: the KPIs in the order they were defined, each with its newest 24 readings.
- `ofRoutines(routineIds)`: the same for many routines, as a map. It does not check an owner.
- `define({ draft, points? })`: a `RoutineKpiDraft`, with earlier readings to move in. A routine has
  at most three, also when two calls run at once.
- `change({ key, patch })`: a `RoutineKpiPatch`. A `null` target removes the target.
- `record({ key, value, sessionId })`: one reading per session. Recording again replaces it.
- `remove({ key })`: deletes the KPI and its readings and answers `{ removed, kpis }`.
- A refusal throws `RoutineKpiRefusedError` with the text to show. A `receipt` makes a write happen
  once for a retried call.
- Each write announces the project on `PG_ROUTINES_CHANGED_CHANNEL`. Deleting a routine deletes its
  KPIs.

### Use a store

- `ControlStorePort`, `ControlTx`, `StoredEvent`: the port that a store adapter implements. `readThreadWithClock` returns a thread row with the store clock of that read, and `listSessionDigests` returns its rows with the clock of the same statement, so a view, digest or roster read needs no separate clock call. A store can return `at` from `openAppend` for the view hooks. An injected clock takes precedence.
- `PostgresControlStore`, `controlTxOf(tx)`: the Postgres adapter, and its transaction wrapper.
- `InMemoryControlStore`: the in-memory adapter for a spec.
- `describeControlPlaneConformance(params)`, `describeControlPlaneSessions`,
  `describeControlPlaneClaims`, `describeControlPlanePeers`, `describeControlPlaneSessionBuckets`.
- `FakeChangeContentStore`, `FakeContextContentStore`: the change and context stores, in memory.
- `S3ChangeContentStore`, `S3ContextContentStore`: the S3 stores. Each takes `{ settings }`.
  `changesSettingsOf(env)` and `contextSettingsOf(env)` read the settings from the environment and
  throw `ChangeStorageMissingError` when a key is missing.

### Write inside a Postgres transaction

Import these from `@dltech/atlas-control/postgres`. Each takes a `tx` that you hold, but the `handle` of `threadOwnerOf` can also be a `Db`.
- `threadOwnerOf({ handle, threadId })`: the `ThreadOwner` (user, project and group) of a thread. It
  throws `UnknownThreadError` for an unknown thread.
- `postInboxEntryIn({ tx, sessionId, kind, payload, at })`: add one inbox entry and wake the session. It runs no checks.
- `sessionsTrackingHeadIn({ tx, headRepo, branch })`, `sessionsTrackingPullRequestIn({ tx, repo, number })`:
  the ids of the sessions that track a branch or a pull request.
- `announcePullRequestChangesIn({ tx, sessionIds })`: tell the clients of those sessions that their pull request changed.
- `softDeleteArchivedSessionsIn({ tx, cutoff, at })`: soft-delete sessions archived before `cutoff`
  whose pod has no unarchived session. Returns the count.
- `lockPodRetireIn({ tx, podSessionId })`, `lockPodRetireOfSessionIn({ tx, sessionId })`: take the
  transaction lock that serializes the retire of one pod.
- `livePodSessionsIn({ tx, podSessionId })`: the count of unarchived sessions on a pod.
  `podSessionIdOfThreadIn({ tx, threadId })`: the pod session id of the thread's session.

## Usage

Build a plane over the Postgres store, from `apps/trigger/src/changes/changes-gc.ts`:

```ts
import { ControlPlane, runChangesGc } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { changesSettingsOf, S3ChangeContentStore } from '@dltech/atlas-control/s3'
import { db } from '@dltech/atlas-db'

const store = new ControlPlane({ store: new PostgresControlStore(db) })
const content = new S3ChangeContentStore({ settings: () => changesSettingsOf(process.env) })
const summary = await runChangesGc({ store, content })
```

A plane that needs the plugin views and the event schema comes from `composedControlPlaneOver` in
`@dltech/atlas-pods`.

## Rules

- Write through `ControlPlane`. Use a function from `/postgres` only for an operation that the plane
  does not expose.
- Do not import `/postgres` in a browser or a client. It needs a database connection.
- Implement `ControlStorePort` for a new store, and run the conformance suites against it.
- Give `ControlPlane` a `clock` in a spec. Do not use the real clock in a test.
- Read an append refusal from `AppendOutcome`. Do not throw for a refused append.

## See also

- `docs/architecture.md` describes the control plane and the pod.
- `docs/decisions/0025-v2-connection-bound-leases.md` gives the lease rules.
