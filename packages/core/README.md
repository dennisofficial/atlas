# @dltech/atlas-core

Pure vocabulary and decisions shared by every Atlas package: ids, the event envelope, request
assembly, settings, ports, and the record folds. It imports `zod` and nothing else.

## Owns

- The ids and the event envelope, and the schema that decodes an event.
- The rules that assemble a model request, and the trace of that assembly.
- The settings definitions, the layers, their resolution and the port contracts.
- The record folds: log, inbox, lease, durability, retention, summary target, views and session status.
- The tool contract, the prompt fragment, the hook order, and the policy decisions.
- The context envelope, the compaction plan, the plan of a thread, the commands and the memory.
- The folds of the workspace (including which pod instance prepared it, and which Cloud file and signing key versions reached it), the sandbox boot step vocabulary, the pod, the services, the shells, the pull request, the GitHub repo, sign-in and stream schemas, the diff, the review and the artifact AI credential.
- The notices, the subscriptions, the notify moment, the report a failed teammate turn sends its spawner (`teammateFailureReportOf`), the moment a turn end will have, read before its append (`turnEndMomentOf`), and whether that end owes the spawner the report (`teammateRelayOwedAtEnd`), the provider account and the usage window.

## Does not own

- The loop that runs a turn: `@dltech/atlas-agent`.
- The wire schemas of the daemon and the API: `@dltech/atlas-protocol`.
- The plugin contract: `@dltech/atlas-plugin-sdk`.
- Storage and the control plane: `@dltech/atlas-control`.

## Entry points

| Import               | Use it for                                         |
| -------------------- | -------------------------------------------------- |
| `@dltech/atlas-core` | The full pure surface. The package has no subpath. |

## Capabilities

### Name an id and build an event

- `toThreadId(value)`, `toRunId(value)`, `toCallId(value)`, `toEventId(value)`: brand a string.
- `Event`, `EventDraft`, `RecordEvent`, `RecordEventBody`, `RecordBody`, `PluginEventBody`: the event and the draft.
- `chainEvents({threadId, runId, epoch, bodies, at})`: stamp bodies in order and chain them.
- `createRecordEventSchema({pluginBodies})`, `createEventBodySchema(...)`: the decoder for a log with plugins.
- `CORE_EVENT_TYPES`, `RECORD_ONLY_TYPES`: the types this package declares.

### Read the log

- `eventsOfType({events, type})`: the events of one type, narrowed.
- `openParkedCallsOf(events)`: the calls that still wait for a result.
- `OPERATOR_INPUT_TOOL`, `OPERATOR_SHELL_INPUT_TOOL`, `OPERATOR_TOOL_NAMES`, `operatorRequestSchema`, `operatorAnswerPayloadSchema`, `operatorOutcomeSchema`, `EOperatorRequestKind`, `EOperatorRequestOutcome`: the parked calls that wait for the operator. They name the two tools, the request that a parked call carries (a prompt, and a `shellId` for the `shell` kind), the payload of the `operator-answer` inbox entry (`{ callId, sealedValue }` or `{ callId, cancel: true }`) and the outcome that the result records.
- `latestResourceOf({events, resource})`: the newest value of a loaded resource.
- `repeatsResourceIn({state, resource, fingerprint, value})`, `resourceScopeOf(fingerprint)`: whether a loaded value repeats the newest recorded one under the same cloud version and directory (the daemon instance and watch sequence do not count), so the host records a resource only when it changed. A `resource-loaded` value above `RESOURCE_SPILL_BYTES` (8 KiB) is stored as a blob reference by `spillBody`, whatever threshold the caller passes.
- `repeatsLatestOf({events, draft})`: whether a draft repeats the body of the newest event of its type, so an announcement is not appended again.
- `pendingRotationOf(events)`: the `rotation-pending` notice a thread recorded after its latest `rotated` boundary, so a rotation that waited for the running sub-agents is still owed; it is `undefined` once the boundary lands. `RotationPendingAgent` is one sub-agent the notice lists. `subagentIdsIn(entries)`, `heldByRotationOf({running, delivering})`, `inboxIdsOfAgents({entries, agents})` and `heldByRotationIdsOf({entries, running})`: the inbox deliveries that wait for that rotation, so the last sub-agent's ending and report land after the boundary instead of in front of it. `heldByRotationIdsOf` gives the inbox ids of those entries.
- `recoverCall({facts, answer, bootId})`, `RecoverAction`, `planStep({scopeKey, recorded, consumed, op, digest, nextSlot})`, `StepFact`, `StepPlan`: what a new holder does with a call the log left open — ack, record the result, attach, run, rerun, interrupt, or wait — and how a tool call's daemon steps are named `<callId>.<n>`, reused only when op and digest match.
- `isDurable(type)`: whether a replay keeps that row. `summaryTargetOf({events, throughSeq})`: the range a summary can cover. `unfinishedCommandIdsOf(events)`, `COMMAND_OUTCOMES`: the consumed commands that still owe an outcome, which a new holder replays; a pane command owes one `command-applied`. An outcome with no `inboxId` closes only a command that lists its event type in `COMMAND_OUTCOMES`, so an automatic rotation does not close a running summarise. `closedByUnnamedOutcomeOf({name, seq, unnamedOutcomeSeqs})` is that rule. `uploadPlacementsOf(facts)`, `placementFactOf({fileId, placement})`, `UPLOAD_PLACEMENT_KIND`: where a file a message carried sits in the sandbox, read from the log as a `fact-recorded` fact keyed `upload:<fileId>` and written back as one. `FactRecord`, `FactDraft`: that fact.
- `LOOPLESS_TYPES`: the record types `toLoopEvent` drops, so a read of the model context can leave them out. `history-summarised` is not one of them, because it reaches the loop as a compaction watermark.
- `sandboxWakesOf(events)`, `openSandboxWakeOf(events)`, `ESandboxWakeOutcome`, `ESandboxWakeStage`, `ESandboxWakeState`: the `sandbox-wake-started` and `sandbox-wake-ended` pairs as rows, with the stage (`wake` or `setup`) a failed end names, and on the start the `sleptForMs` the sandbox slept before it woke. A row's `startedAt` is the `wakeStartedAt` the provider reports, or else the time of the start row. A wake that a later start or a `turn-ended` row cuts reads `interrupted`. `sleepAgeLabelOf(ms)` reads that age as `7 h 26 min`. `wakeFailureOf(events)`, `activeFailure(events)`: the failure that holds the messages up to its `inboxHead`; one exhausted wake holds them (`WAKE_FAILURES_BEFORE_HOLD` is 1, because the provider wake already retried for its own budget) until a `user-said` or a ready wake follows, so only a message newer than the head retries the wake. `failureHoldsResume({ failure, inputPending })`: true when a failure holds and no newer input waits, so a resumable loop must not start a turn on its own.
- `preparedOnOf(events)`, `preparedInstanceOf(events)`, `reusesPreparedWorkspace({ preparedOn, instanceId, origin })`, `EPodOrigin`: the pod instance that prepared the workspace, and whether a new pod of that `origin` can reuse the workspace. A created pod never reuses it. `preparedOnOf` is `undefined` before the first prepare and while setup runs.
- `cloudSyncedOf(facts)`, `cloudSyncFactsOf(synced)`, `ECloudSyncKey` (`files` or `signing`), `CloudSyncEntry`: the version of each Cloud file set and signing key that reached the pod, read from the `cloud-sync:files` and `cloud-sync:signing` facts and written back as facts.
- `podGuestDiskFullOf({usedBytes, limitBytes, usedInodes?, inodeLimit?})`, `podGuestDiskGrowthOf({limitBytes, maxGb})`: whether the pod's own statfs of `/atlas` shows the disk full (urgent bytes, or inodes at 90% used or under 50,000 free), and the doubled size to grow to, or `undefined` at the ceiling. `PodSample` and `PodCgroupCounters` carry optional `diskUsedInodes`, `diskInodeLimit` and `diskFullAt`. With `diskFullAt` and `now` the check is also true for an ENOSPC within `POD_GUEST_DISK_FULL_RECENT_MS` (120 s).
- `stopOwedKeyOf(scope)`, `stopPaidKeyOf(scope)`, `STOP_OWED_KIND`, `STOP_PAID_KIND`, `stopDebtMarkOf(fact)`, `owedStopScopesOf(marks)`: the pod work a stopped turn or child left running — owed as a `stop-owed:<scope>` fact, retired by a later `stop-paid:<scope>`, and voided once the same scope is dispatched again.
- `teammateRelayOwedKeyOf(turnId)`, `teammateRelayPaidKeyOf(turnId)`, `TEAMMATE_RELAY_OWED_KIND`, `TEAMMATE_RELAY_PAID_KIND`, `owedTeammateRelaysOfState(state)`: the failed teammate turns still owed to the spawner — owed as a `teammate-relay-owed:<turnId>` fact appended with the `turn-ended` row, retired by a later `teammate-relay-paid:<turnId>`.
- `HostState`, `initialHostState`, `stepHostState(state, event)`, `stepHostStateWith({state, event, views})`, `foldHostState({state, events, frame?, views?})`, `foldFrameOf({state, events})`: the host's per-thread state as seventeen incremental folds over the log (visibility, loop, bookkeeping, pending inputs, turns, workspace, resize, repair, meter, crew, commands, intake, marks, waits, posted-at, status facts, tool selection) and an eighteenth, `pluginViews`, a bag that folds the registered `PluginViewFold`s over the events a plugin context lists (`PluginViewFold.events` picks `EPluginViewEvents.Cached`, the default, or `Visible`). `pluginViewOf({views, bag, name})` reads one and throws `UnknownPluginViewError` for a name nobody registered. `resourcesViewOf({announced})`, `latchView` and `stepOpenLifecycles` are the views the SDK and the shells and services plugins build on. `foldHostState` takes the visibility the whole batch ends with, so a fold from an older checkpoint to the head agrees with a fold from seq 0. A caller that folds one batch in slices computes `foldFrameOf` once over the whole batch and passes it as `frame` to every slice; without it each slice would end on its own visibility and disagree with a one-pass fold. The batch functions stay as the oracle (`openTurnOf`, `pendingInputsOf`, `workspaceStepsOf`, ...), and `*OfState` projections (`logPendingInputIdsOfState`, `crewChildrenOf`, `turnNotifyFactsOfState`, ...) answer the same questions from the state. `foldKeyOf({views, corpus?, sha256?})` is the key that a checkpoint row carries as its `foldVersion`: it folds a fixed corpus of small logs (`FOLD_CASES`: one case per core and record event type, plus rewind, summary, spawn, stop and rotation cases, and the `probes` that each `PluginViewFold` declares for the events only it reads) through `foldHostState` with the given views, and hashes what each case changed (sha256 over canonical JSON, 64 hex characters). A case whose event leaves the state as it was, apart from the fields every event advances (`ADVANCED_BY_EVERY_EVENT`), adds nothing, so a change to a fold, to a view's step, or to the `announced` types that a view tracks moves the key, and an event type that no fold reads, or an unrelated edit, does not. `foldContributionsOf` lists the `{name, digest}` pairs behind the key. A view that reads an event the corpus lacks (a plugin's own event type, a `context-loaded` slot) lists `probes`: short logs whose last event is the one under test. No version is bumped by hand.
- `foldKeyOver({subject, views, corpus?, sha256?})`, `foldContributionsOver(args)`, `probeCasesOf(views)`, `FoldSubject`, `IgnoredPath`: the fold key of any fold. A `FoldSubject` gives the initial state, a `fold({state, events})` and the paths that every event advances. `foldKeyOf({views})` is the host's subject.
- `sessionViewKeyOf({views, corpus?, sha256?})`, `SESSION_VIEW_ADVANCED_BY_EVERY_EVENT`: the key of what the session view fold (`stepSessionViewWith` over `views`) produces for the fold corpus. A stored or cached `SessionViewState` is reused only when it carries this key, so a change to the fold moves it with no number to bump.
- `PromptMark`, `PromptMarkFold`, `EMPTY_PROMPT_FOLD`, `PROMPT_TEXT_LIMIT`, `PROMPT_PREVIEW_LIMIT`, `PROMPT_EVENT_TYPES`, `promptMarkOf(event)`, `stepPromptMarks(fold, event)`, `visiblePromptMarks(fold)`: the operator messages of a thread as `{ key, seq, preview, text }`, where `key` is the event id a transcript row carries and the text is capped at `PROMPT_TEXT_LIMIT`. The fold keeps every mark it met plus the visibility state the rewinds and summaries build. `visiblePromptMarks` filters it to what the agent reads, so a rewind that undoes a summary restores what the summary hid, and `shownPromptMarks` filters it to what the transcript shows, which keeps a message a summary covers and drops one a rewind removed. `transcriptWithin({ state, events })` and `transcriptSegments({ state, fromSeq, throughSeq })` apply the same transcript filter to any events.
- `encodeHostState(state)`, `encodeHostStateWith({state, sha256})`, `decodeHostState({json, digest, foldVersion, expected, sha256?})`, `digestOf(json, sha256?)`: the checkpoint row body. Canonical JSON with Maps and Sets as tagged arrays and a value above its inline limit (`INLINE_VALUE_BYTES`, `INLINE_FACT_BYTES`) stored as `{ ref: seq }`. Every state encodes in full, whatever its size. Decode returns `undefined` on a digest, version or shape mismatch.
- `canUseCheckpoint({row, head, events})`, `olderRowCutoffOf(events)`, `shouldCheckpoint({lastAtSeq, head, eventsSince, bytesSince, totalEvents})`, `windowFloorOf(state)`, `childSummaryOf(state)`, `editsHistory(event)`: when a row can start a claim (a contiguous, hash-verified suffix with no rewind or summary), when to write one, the lowest seq the loop still reads as events, and the two denormalised columns a finished sub-agent leaves.
- `RecordBookkeeping`, `turnNotifyFactsOf`, `spawnedChildrenOf`, `logPendingInputIdsOf`, `queuedPromptAtOf`, `stopSettledPromptOf`, `postedInboxIdsOf`, `drainOrderOf`, `loggedMessagesOf`, `supersededRewindIdsOf`, `heldEndingIdsOf`, `prepareAttemptOf`, `firstPostedMessageOf`: the host's batch readers of the log, kept in core as the oracles of the folds.
- `ERetention`, `EVENT_RETENTION`, `retentionOf(type)`, `eventRetentionOf(event)`, `isRetained(type)`, `RETAINED_TYPES`, `retainedOf({events, before})`, `resumableTurnStartOf({events, before})`, `CALL_TYPES`, `CALL_CLOSING_TYPES`, `SUPERSEDED_BY`: the rows that a tail keeps below a sequence number — all, the latest of a thread or a sub-agent, an open group's rows, or none — plus the rows that a kept failure supersedes and those of a resumable turn.
- `isAnswerReceipt(event)`, `answerReceiptScanOf(events)`: an `input-posted` row of kind `operator-answer` with a `callId` belongs to the call it answers, so a tail keeps it while that call stays parked; the scan names the open parked calls and the seq after which their receipts lie, for a reader that fetches `input-posted` rows outside `RETAINED_TYPES`.
- `PendingInputsState`, `pendingInputsOf(events)`, `stepPending(state, event)`, `pendingMessagesOf(state)`, `pendingNoticesOf(state)`, `pendingAnswersOf(state)`, `pendingInputIdsOf(state)`: the posted inputs not yet consumed, withdrawn or refused; the messages, the notices and the operator answers among them, and the inbox ids the next turn drains.

### Assemble the model request

- `assemble({rules, annotators, ctx})`: apply the rules in order and return `{ assembled, trace }`.
- `defineRule({name, apply})`, `defineAnnotator({name, apply})`: name one step of the pipeline.
- `defaultPipeline({...})`, `defaultRules(...)`, `plainPipeline({...})`, `plainRules(...)`, `defaultAnnotators()`: the pipeline Atlas uses, and the plain one with no worktree, shell, service or agent block. `toolResultChars` on the plain rules clips a kept tool result to that many characters. `additionalRepos` (an `AdditionalRepo[]` of path, `owner/name` and base branch) lists the project's additional repositories in the workspace note; `additionalReposLine(repos)` renders that line.
- `PINNED_SYSTEM_SLOTS`, `EPinnedSlot`, `EPinnedKey`, `pinnedContextOf({events, pins})`, `pinnedContextIds(...)`, `pinnedSystemContext({pins})`: pinned context. Per slot and key, the version recorded before the first model step after the latest compaction or rotation renders as a system block with the pin's `source`; `messagesFromEvents({pins})` leaves that version out, so later versions append as context messages and the system prompt stays byte-identical.
- `currentContextEvents(events)`: the newest `context-loaded` row of each slot and key. `withoutRepeatedContext({events, drafts})`: the drafts with each `context-loaded` draft removed that repeats the current content of its slot and key, or that retires a key that has no content. `contextCarriedAcrossRotation(events)` re-emits each current block as a `context-loaded` draft, so a rotation keeps the block.
- `ERuleFailurePolicy`, `EAssemblyStage`, `AssemblyTrace`: how the pipeline reports a failed rule.
- `messagesFromEvents` puts each `tool-called` back among the parts of its `assistant-said` after `precedingParts` parts, so a reply that interleaved reasoning and calls is resent in its original order. A call without `precedingParts` goes after every part.
- `withoutLatestReasoning(messages)`, `latestAssistantLayoutOf(messages)`: the request again with the reasoning of the latest assistant message dropped (`undefined` when it has none), and the part types of that message, for a provider that refuses its thinking blocks.
- `Assembled`, `ProviderPrompt`, `Chunk`: the request a provider gets and the answer it streams back. `requestSizeOf({assembled, tools})` measures it in characters, and `contextBreakdownOf({sizes, inputTokens, outputTokens})` splits the reported tokens by that measure. A message marked `volatile` is rebuilt every step; the live rosters the tail rules append also carry `liveReminder`, so a provider that caches only a stable prefix can move them out of it.
- `advisorRequestOf({assembled, question, keepReasoning})`, `ADVISOR_INSTRUCTION`: the advisor's request built from the main one. The system, the tools and the message order stay identical; an unsettled call and its placeholder result are dropped, reasoning too unless the advisor is the main model, and the instruction plus the question are appended as the last user message. Every Anthropic `cacheControl` marker is stripped, so the advisor call writes no prompt cache.

### Declare a tool

- `ToolDefinition`: abstract class with `name`, `description`, `effect`, `inputSchema`, `invoke`.
- `SchemaTool`: a `ToolDefinition` that parses its input against its schema.
- `EToolEffect`: `Read`, `Write`, `Destructive`. `ToolCall`, `ToolRun`: a call and its run.
- `ToolOutcome`, `ToolSpanDetail`, `ToolInvocation`, `ToolDeclaration`: result, span detail, call, model view. An outcome may carry `usage`, the tokens and cost that a tool spent on another model, so the session spend counts it. It may also carry `envelope`, so the model reads that part of the result wrapped in its lane while the record keeps `modelText` as plain text.
- `ThreadRequestPort`, `ThreadRequest`: a tool reassembles the thread's own request for a given provider identity, so it can ask another model what the main model sees.
- `ToolSandboxPort`: the sandbox that a call receives as `sandbox`, with `files()`, `processes()` and `workspaceRoot()`.
- `ToolDefinition.cloudSettingsChangedBy(input)`: the `ECloudSetting`s a call changes. `cloudSettingsChangedOf({tool, input, result})` reads them off a successful call, `resourcesChangedBy({changed, resources})` picks the resources that follow them, and `cloudSyncNeededBy(changed)` says whether the change is a file mount or the signing key.
- `CallHandedOffError`: an append throws it after the holder hands the record back. A tool call that throws it ends the turn as `relocation-paused`, and the loop records no failure.
- `typedDeferredInputOf({declaration, input})`, `toolJsonSchemaOf(declaration)`: the typed arguments of a deferred tool, and its JSON schema.
- `toolSearchAnswerOf({declarations, query})`, `activeDeclarationsOf({declarations, selected})`: the answer `tool_search` gives from the deferred tools that hold every query word, and the declarations a step offers. The answer carries the text the model reads and `discoveredTools`, the at-most-five names it showed; an empty query or a query that matches nothing lists every deferred name and discovers none. `activeDeclarationsOf` keeps every eager declaration and appends the selected deferred ones in first-discovery order, so a discovered tool is callable without reloading the catalogue. `selectedToolNamesOfState(state)` reads that selection back from a `HostState`.
- `enteredWorktreeOf(output)`, `exitedWorktreeOf(output)`, `WorktreeEntry`: the worktree that a tool result says it entered or exited, or `undefined` when the result names none.

### Place text on a model lane

- `ELane`, `Envelope`: the lane that a model reads a message in, and the `{ lane, source?, body }` that a tool or a renderer puts on one.
- `renderFetchedPage(page)`, `renderFindings(findings)`: the `LaneText` (`{ text, envelope? }`) of a fetched page or a search result. Their input is `FetchedPage` or `WebSearchFindings`.

### Write a prompt fragment and order a hook

- `CODING_GUIDANCE`: shared coding instructions. The host and embedded SDK select the parts that fit their capabilities. A host can supply `PromptContext.toolNames` for fragments that depend on the tools active in a step.
- `PromptFragment`: abstract class with `id`, `applies(ctx)`, `text(ctx)`. `PromptContext`: what it reads; `promptContextFor({...})` builds one. `EPromptGroup` names the groups a fragment can require in `applies`; `ALL_PROMPT_GROUPS` holds every group, and `SUB_AGENT_PROMPT_GROUPS` is the set a sub-agent gets, with the main-thread groups left out. `promptContextKey(ctx)` is the key that a host memoises a compiled prompt under.
- `EHookPhase`, `EStage`, `orderHooks(hooks)`: the nine phases and the order inside a stage.
- `HookRegistrations`: optional lists of `RegisteredHook` values for the nine phases. Each hook has a name, an order and a `run` function. A hook that sets `awaited: true` runs past the hook budget, so the loop waits for its result. `RegisteredBeforeTurn` can also supply `prepare`.
- `HookOutcome`, `hookOutcomeDrafts({hookName, outcome})`, `HOOK_CONTEXT_KEY`: what a hook hands back.
  `additionalContext` becomes a `context-loaded` event keyed by `contextKey` when the hook names one,
  so each finding stays current; `drafts` ride along untouched.
- `resolveBeforeTool({...})`, `EBeforeToolDecision`: the decision a tool hook returns.

### Resolve a setting

- `ESettingId`, `ATLAS_SETTINGS`, `SETTING_PAGES`: the catalogue of settings. The accent defaults to graphite; sky, clay, slate, moss and plum remain available.
- `resolveSettings({...})`: the effective value of each setting, with the layer that won. `EConfigLayer`, `CONFIG_LAYER_ORDER`, `layeredByKey({layers, keyOf})` and `effectiveByKey({layers, keyOf})` layer any other domain by key, from built-in to project, and name the layer that overrides an item.
- `choiceValueOf`, `textValueOf`, `rangeValueOf`: read one resolved value.
- `encodeSettingValue(value)`, `decodeSettingValue(stored)`, `SettingScalar`: the stored form of one value, such as `atlas-setting:v1:"anthropic/claude-opus-5-5"`. `decodeSettingValue` returns the text as it is when it has no prefix or holds no scalar.
- `resolveCloudSetting({ values, key, schema })`, `validateCloudSetting({ key, stored })`, `CLOUD_SETTING_REGISTRY`: read and check a Cloud setting from the stored values of one scope, and the registry that names each key.

### Bind a port

- `ModelPort`, `ProcessPort`, `FileSystemPort`, `ClockPort`, `ClassifierPort`: the contracts.
- `SpawnCommand`: `timeoutMs` stops the command after that many milliseconds. `outputLimitBytes` stops it when stdout and stderr together reach that many bytes. Both are optional. Request one extra byte to distinguish an exact fit from overflow.
- `EToolChoice` (`auto` or `none`) is the optional `toolChoice` of a `ModelPort.step`. It reaches the provider, so a caller can forbid a tool call for that step.
- `ModelPort.step` takes an optional `call: ModelCallTag` (`purpose: EModelPurpose`, `threadId?`) that names what the call is for in its trace span, and an optional `onUsage(usage)` that receives usage as soon as the provider reports it, also on a call that fails later. `ClassifierPort.classify` takes an optional `purpose` the same way.
- `ModelPort.failover?({ failure, tried })` is the optional way a port offers another credential after a failure, and it answers `EFailover.Switched` with the account it left, or `EFailover.None`.
- `IdPort`, `CredentialPort`, `AccountStorePort`, `DecisionPort`, `AgentFileSystemPort`: the other contracts.
- `runsInParallel(toolName)`: whether the host runs neighbouring calls of this tool together, for a reader that has only the tool's name. An MCP tool, or a tool that is parallel only for some inputs, counts as running alone.
- `AgentFileSystemPort.readLines({ path, firstLine, limit, threadId? })` returns a `LineRead`: the stat, and a `FileContent` (`EFileContent`) with the selected lines, the head of a file that is not text, or the fact that the path is not a file. The default reads the whole file; a port over a link overrides it to send only the lines.
- `LineScanner`, `LineScan`, `fileContentOf({ bytes, range })`, `isTextHead(head)`: select a line range from bytes that arrive in chunks, clipped at `MAX_LINE_CHARS` and `MAX_READ_BYTES`.

### Describe a model, its spend, a secret, and an account

- `EModelRole`, `ModelCard`, `EEffort`: the model a role resolves to. `contextWindowLabel(tokens)`:
  the label of a context window in a picker, such as `200k` or `1.5M`.
- `contextToneOf({ used, window, warnAtTokens, dangerAtTokens })` → `EContextTone` (unknown,
  neutral, warning, danger): the colour of every context ring. Warning at the token threshold or
  70% of the window, danger at the token threshold or 90%, whichever comes first; a threshold of 0
  leaves the percent. `contextToneCaptionOf` explains it (`412k of 1M, red from 400k`).
  `contextToneThresholdsOfSettings(values)` reads `context.warnAt` and `context.dangerAt`
  (thousands of tokens, defaults 200 and 400) from a personal settings map.
  `DEFAULT_CONTEXT_TONE_THRESHOLDS` holds those defaults in tokens.
- `resolveModelChoice`, `resolveModelChoices`, `EStalePolicy`, `ROLE_DEFAULT_REFS`: that resolution.
  A role with a default ref (the advisor, on Claude Fable 5.2) runs on it while its setting is
  empty, and a default that cannot run falls back to Main under `EStalePolicy.Follow`.
- `Account`, `accountOf`, `chooseAccount`, `refreshDecision`, `EAccountStatus`: the account a turn uses.
- `rotatesOn(failure)`, `nextRotationAccountOf({ accounts, fromAccountId, tried })`: whether a failure is a used-up credential, and the next account of the same provider and kind to move it to, skipping `expired` and tried accounts.
- `formatUtilization(value)`: a usage figure for the operator.
- `formatCountdown({ resetsAt, now })`: how long a usage window has left. `shownWindowsOf(usage)`: the plan windows to show; a window that the plan does not report is hidden, and both show when none is reported.
- `UsageReport`: a reading and the time it was fetched, so a surface can show its age.
- `usageProviderOf(choice)`: the plan provider a session's model bills. `planUsageReadingsOf(usage)` returns one reading for each shown window: `kind`, `short`, `utilization` and `band`. `planUsageLabelOf(usage)` returns the text "Plan usage: 5-hour 68%, 7-day 41%". `WINDOW_SHORT` (`5h`, `7d`) and `WINDOW_LONG` name the windows.
- `parseAnthropicUsage(body)`, `parseCodexUsage({ body, nowMs })`: the 5-hour and 7-day windows of a provider's plan usage body. A window the body does not state is `null`.
- `maskTypedSecret(value)`, `maskStoredSecret(value)`: a secret with its core hidden.

### Name an artifact's AI credential

- `ArtifactAiCredentialName`, `parseArtifactAiCredential(value)`: the provider and the optional kind that a name in an artifact's `ai.env` gives, from `<provider>` or `<provider>:<kind>`, or `undefined` when the name is not one.
- `ArtifactAiActiveAccount`, `chooseArtifactAiAccount({ accounts, activeAccounts, name })`: the account that answers for that name. It prefers the account that the artifact already reports as active for the provider, and `isChosenAccount(choice)` narrows a chosen choice.
- `isArtifactAiEnvName(value)`, `ARTIFACT_AI_ENV_RESERVED_NAMES`: whether an `ai.env` name is usable, and the host binding names that it must not use.

### Read the record and decide the next move

- `Lease`, `startVerdict({...})`, `claimGrant({...})`, `revoke({...})`: the lease rules.
- `START_HOLD_MS` (5 minutes), `startHoldUntil({now})`, `holdActive({holdUntil, now})`,
  `holdLease({lease, holdUntil})`, `clearHoldIfEpoch({lease, epoch})`: the start hold. A Start
  press writes `holdUntil` on the lease for `START_HOLD_MS`, and `holdActive` is the only rule
  that says whether that instant still holds the pod: the held decision and the drain both wait
  while it does, and the holder stops waiting on a shell count once it has passed.
  `clearHoldIfEpoch` drops the instant, and refuses with a stale epoch when the lease has moved
  on since the holder read it.
- `activeStartFailure(events)`: the latest `session-start-failed` row that no later message, prepare, run failure or `session-start-retried` row ends, or `undefined`. `startRetriedDraftsOf({events, inboxId})`: the `session-start-retried` draft that a new inbox entry records while a start failure is active.
- `consume({entry, seq})`, `InboxEntry`, `InboxRefusal`: the inbox rules. A consumed entry is refused. `INBOX_KIND_WAKE_RETRY` marks the entry that retries a sandbox wake which the provider could not start, so the holder wakes again with no message. `EStopCause`, `stopCauseOf(entry)`, `hasUnconsumedArchiveStop(entries)`, `ARCHIVE_STOP_PAYLOAD`, `isArchiveStopPayload(entry)`: the cause a stop entry carries, where `archive` ends an archived session and an absent or unreadable payload is `operator`, and whether a list holds an unconsumed archive stop. `ARCHIVE_STOP_PAYLOAD` is the payload that writes such a stop, so a query can match it.
- `decideHeldAction({...})`, `HeldOutcome`, `EExecutionLocation`: the host's next action. An unconsumed archive stop (`HeldSnapshot.archiveStopPending`) aborts a running turn and otherwise asks for `EHeldAction.ReleaseArchived`, a forced release with no holder. A held ending left by a finish while its sibling still runs (`HeldSnapshot.heldEndingPending`) asks for `EHeldAction.RecordHeldEndings`: the host appends it to the parent record still `held`, with no turn, so a client reads it at once instead of at the fleet's release. `resumePointOf({events})`, `EResumePoint`: how a stopped turn resumes, or the reason it cannot; `resumeMarkedDraft({...})` stamps the resume.
- `retryReopenDraftsOf({events})`: the drafts that reopen a turn that a provider error cut. It returns one `resume-marked` draft that discards the cut reply, or no draft. It returns no draft when a `user-said`, `assistant-said`, `nudge` or `resume-marked` row follows the failure, when the loop waits for a reply, or when no reply was cut.
- `endingHeld({input, crew})`: whether a clean sub-agent ending waits for a sibling spawned in the same assistant step. `crew` holds `CrewRoomMember` values: `agentId`, `agentType`, `group` and `running`. `heldDraftOf({...})` stamps `held: true` on that ending, and `unheldDraftOf(draft)` strips it. `heldEndingRecordedKeyOf(inboxId)`, `HELD_ENDING_RECORDED_KIND`: the record fact that says a held ending already reached the parent record, so a host drain, a SIGKILL or a pod restart never appends it twice.
- `spawnStepKeyOf(events)`: the call id of the first tool call in the latest model step, which names the group a spawn belongs to. `spawnsInStepOf(events)`: how many `agent_spawn` calls that step made. The crew plugin and the SDK sub-agent plugin both group children by them.
- An `assistant-said` row may carry `attachments` beside its parts. `captureSourceOf({ kind, destination, ordinal, baseDirectory })` decides one Markdown image or file destination and returns a `SourceCapture`, or `undefined` when the link is not a capture. `ECaptureKind` names the `kind` of the link. The capture keeps the destination as the Markdown AST spells it, and resolves the filesystem path separately: percent-decoded, with the fragment removed. It accepts a remote or `data:` URL for an image only. A `sandbox:/` or `sandbox:///` prefix is a local alias, read case-insensitively from an absolute path; a relative or authority form is not a capture. A captured `Attachment` carries `reference: true`, so a client can keep it out of the attachment row. Prose is never rewritten.
- `agent-spawned` carries the optional `group` that names its spawn step. A held `agent-ended` row carries `held: true`. An `agent-reported` or `agent-ended` row carries the same optional `attachments` a `user-said` row does, so both a report and an automatic child ending can retain captured files. An `agent-ended` row also carries the optional `filesChanged` (`count`, `added`, `removed`) that a child's edit results reported. `isTurnTaking(event)` is false for a held `agent-ended` row, and for a `service-ended` row that has an `agentId`, restarts the service, or follows a pod restart. `reachesModel(event)` is false for a notice arrival, a bookkeeping ending, a restarting service, and any service row of a sub-agent. `isTeammateType(type)` names a teammate. `supersededEndingIds(events)` names the session-end stops that a later ending of the same agent replaces before the model's next step; the model fold and the transcript drop them.
- `routineFailureNotificationOf({routineId, routineName, reason, enabled, quiet, now})`: the push for a scheduled run that did not start, or `null` when settings keep it silent. Its `routineId` is the tap target.
- `credentialRepairOf({mainThreadId, events})`, `repairActionsOf({...})`, `ERepairAction`: the credential repair a session shows.

### Compact the log

- `compactionDisposition`, `ECompactionDisposition`, `compactionTarget`, `compactionWatermark`: what a compaction keeps, summarises and drops, and the range it covers.
- `withCarriedRequest({summary, carried})` appends the latest messages under `CARRIED_REQUEST_HEADING`. `summaryPartsOf(text)` separates the Markdown from that verbatim exchange for display.
- `planCompaction({events})`, `autoRotateAfterTurn`, `autoRotateBeforeStep`, `projectedRequestTokens({events, nextRequestChars})`: the plan, and when the budget starts one, at a turn end or before a model step.
- `compactionDue({ events, projected, window, settings? })`, `CompactionSettings`, `DEFAULT_COMPACTION`: the prefix that the default compaction covers, or `undefined` when the thread is not due. `DEFAULT_COMPACTION` sets the threshold, the tokens kept word for word and the clip on a kept tool result.
- `reliefDecisionOf({ events, used, window, policy, threadKind, failures, allowNudge })`, `EReliefDecision`, `EReliefTrigger`: whether a thread holds, gets the context nudge or rotates, and why (a `rotate_context` request, the hard token threshold, or the percent). `reliefPolicyOf({ settings, threadKind })`, `mainThreadKindOf(settings)`, `sessionThreadKindOf({ spawnedBySessionId, nested, routineId })`, `EContextThreadKind`: the thresholds that apply to a thread. `RotationSettings` holds separate nudge and rotation thresholds for `main` (top-level, spawned and routine sessions), `teammate` and `subAgent` in tokens; multiply a setting value by `TOKENS_PER_SETTING_UNIT` (1000). `rotateRequestOf(events)`, `ROTATE_CONTEXT_TOOL_NAME`, `rotateContextInputSchema`: the agent's own request to rotate. A `Nudge` decision carries the notice `text`: the request at the nudge threshold, the reminder halfway to the rotation threshold, or the last reminder halfway between those two. A sub-agent gets its own text for the first two, because its whole brief is one request, and no last reminder. A thread gets each one at most once per window. `contextNudgeSince(events)`: the last one sent in this window. `rotationRefusedText({ trigger, reason })`, `ROTATION_REFUSED_NOTICE_STEPS`: the one-step notice that tells a thread its rotation before a model step failed.
- `rotationProjection({ events, turn })`: the model window from the latest rotation. `RotationProjection.rotationPromptIds` names the operator messages carried over from before that rotation. `rotationCarriedIds` names those messages, the reply before them and the last reply.
- `splitWindowOf(events)`, `SplitWindow`, `SplitPoint`, `ESplitKind`: the points an automatic summary may cut at, measured in percent of context weight over the visible events after the latest rotation and summary. One moment gives one point: a turn start and the operator message that belongs to it, in either order, are one message point that shows the message, operator messages that arrive together with no agent work between them are one point, a turn that starts because of notices is one turn point that says what woke the agent, and notices the agent worked through are one notice point (a notice joins a turn only before the agent works after the turn start). A turn point exists only once the agent has replied since the point before it. The moments are a small pure state machine in `split-moments.ts`, and the event text and weight live in `split-text.ts`. A point at a tool call carries `toolOnly` and stays unnumbered: it is only ever the fallback for a band with no other point. `bandPointsOf`, `askablePointsOf`, `tierPointsOf`, `askedKindsOf`, `fallbackSplitOf`, `scoredSplitOf({ points, scores })`, `ESplitDecidedBy`, `decideSplit({ window, classify? })`, `SplitDecision`, `SplitAsk`, `SplitClassify`, `ESplitFallback`, `SPLIT_MIN_RANGE_PERCENT`: the 30-70% band, the kind order (operator message or turn start, then a notice, then a step), the kinds the outline tells (the asked tier and the tiers above it), the point nearest the middle, the classifier's multiplication of its two questions, and the one decision the host and the replay run: the points of the winning tier in batches of eight, one retry per batch, and the fallback with the reason it happened (`classifier-off`, `no-points`, `no-scores`). When the band holds no point at all, the fallback takes the point nearest the middle outside it whose percent leaves at least `SPLIT_MIN_RANGE_PERCENT` of the window in the range, so one huge parallel step does not leave the window unsplittable. `splitStateOf({ points, kinds })`, `splitQuestionsOf`, `splitBatchesOf`, `splitPointLimitOf`, `SPLIT_TIMEOUT_MS`, `SPLIT_PER_POINT_BUDGET_CHARS`, `SPLIT_POINT_TEXT_SHARE`, `SPLIT_POINT_CHAR_LIMIT`, `SPLIT_STATE_CEILING_CHARS`, `SPLIT_REQUEST_CEILING_CHARS`, `factsLineOf`, `SPLIT_FACTS_CHARS`, `SPLIT_FACTS_MIN_LIMIT`: the outline and the batched questions the classifier reads, where each field of an outline entry gets the smaller of 420 characters and `50,000 / points / 1.4` (357 for a hundred points), the state may pass 50,000 characters and stays under 85,000, the whole request stays under 165,000 characters (about 55,000 tokens at three characters per token) and the text shrinks only past that, and each point carries the work since the one before it (edits, commands, reads, agents, a long gap, the task list) while there is room for that line. `split-facts.ts` counts that work from the events. `splitRangeOf({ events, window, splitSeq })`, `SummaryRange`, `survivingRequestLines({ events, visibility, throughSeq, carryReplySeq? })`: the range to summarise (it never splits a tool call, and it ends just before the last reply with text only when that still keeps 30% of the window's weight; otherwise it ends at the split point and names the reply in `carryReplySeq`) and the operator message plus the reply it answers when the range covers them, with the agent's last reply added once when the range covers that too. `survivingRequestLines` reads the record's visibility state, so a message a rewind removed is never carried while a message hidden only by a summary still counts; the automatic summary and `/summarise` both use it.
- `summaryThresholdOf({ settings, window })`, `summaryDecisionOf({ used, window, settings, failedAtTokens, doneAtTokens })`, `summaryDueOf({ used, window, settings, failedAtTokens, doneAtTokens })`, `summaryGrowthGapOf({ window })`, `nearlyFullOf({ used, window })`, `SummarySettings`, `SUMMARY_RETRY_GROWTH_TOKENS`, `SUMMARY_RETRY_GROWTH_PERCENT`: when an automatic summary is due (70% of the window at most), how far the context must grow past a failed or a finished one (5% of the window, at most 50k), and when the next step must wait for it. `summaryDecisionOf` also returns the gates to keep: a reading below the threshold clears both, so the next summary runs at the threshold again rather than one growth gap higher.
- `transcriptOfRange({ events, fromSeq, throughSeq, proseOnly, payloadLimit, proseLimit })`, `proseLinesOf(events, { limit })`: the transcript text of a range of events, one line for each event that reaches the model, or the prose lines alone. An operator message, an agent reply, a sub-agent report and a summary are never cut; `payloadLimit` (20,000 characters by default) clips a tool input or result, and `proseLimit` caps prose only when a caller asks for it, as the session-title excerpt does. `transcriptForWindow({events, fromSeq, throughSeq, windowTokens, carriedChars, charsPerToken, budgetChars, payloadLimit})`, `transcriptReserveCharsOf({windowTokens, carriedChars, charsPerToken})`, `TRANSCRIPT_CHARS_PER_TOKEN` (3, because JSON and code are denser), `TRANSCRIPT_RESERVED_TOKENS`, `TRANSCRIPT_PAYLOAD_LIMIT`: the same transcript fitted to a window for an automatic summary, a `/summarise` or a rotation, which lowers the payload clip and then the clip on other prose. It never cuts an operator message, so the result can pass the budget. `charsPerToken` narrows the budget once a provider measured the real ratio, and `budgetChars` sets it outright. `measuredTokensOf(message)`, `measuredWindowTokensOf(message)`, `nextCharsPerToken({attempt, charsPerToken, requestChars, message})`, `TRANSCRIPT_OVERFLOW_ATTEMPTS` (3), `TRANSCRIPT_OVERFLOW_MARGIN`, `TRANSCRIPT_CHARS_PER_TOKEN_FLOOR`: the next transcript budget after a provider refused a request as too long — the measured tokens and window read out of `Got=` and `Max Input Tokens=`, the margin kept, and `undefined` once the attempts are spent. `withoutEarlierSummaries(events)`: the events of a range without the summaries inside it, for a summary that must not repeat one that stays in context.

### Read a derived view and the plan of a thread

- `deriveStatus`, `sessionViewOf`, `checkoutsOf`, `meterOf`, `failureMessageOf`: the views a surface shows. `agentFailureOf({status, failureCause})` gives the cause text of a failed sub-agent, or `NO_RECORDED_FAILURE_CAUSE` when the record holds none. It gives `undefined` for a sub-agent that did not fail.
- `EAgentStatus`, `EShellStatus`, `EServiceStatus`, `ESessionStatus`, `ETurnOutcome`: the states that the folds report. `sessionActivityOf(state)` and `ESessionActivity` say what a session status means (setup, a turn, a command such as summarise, a wait, or settled), and `isSettledStatus(state)` reads it.
- `foldPlan`, `planView`, `PLAN_TOOL_NAME`, `planReminder`: the plan a thread keeps.
- `COMMAND_CATALOGUE`, `commandLineOf`, `ECommandKind`: a slash command and its arguments.
- `shellName(shell)`, `quotedShellName(shell)`, `shellLabel(shell)`: the name that a shell or a service shows, from its description or else its command. `fallbackShellName(command)`: the first 80 characters of the command. `withFallbackShellName(schema)`: a schema that fills a missing description from the command.
- `programNameOf(command)`: the program that a shell command runs, such as `bun test` or `git commit`, and `other` when the command names no program.

### Read the model of a sub-agent

- `AgentModel`, `agentModelSchema`: the `ref`, `label`, `effort` and `fast` that `agent-spawned` and `agent-model-set` record. Older logs lack `effort` and `fast`.
- `agentModelOf({choice, label})` builds it, `agentChoiceOf(model)` reads the `ModelChoice` back (`undefined` without an effort), and `agentModelSetOf({events, agentId})` gives the latest one of a log. `sameModelChoice(left, right)` compares two choices.

### Read a KPI block

- `kpiSchema`, `Kpi`, `KpiPoint`, `EKpiBetter`, `MAX_KPIS`: one KPI: `label`, `unit` (empty when absent), `better` (`lower` or `higher`), an optional `target`, and `points` of `{ at, value }` with `at` as an ISO date or date-time, oldest first. A fence holds one KPI or an array of 1 to 3.
- `parseKpiBlock(source)`: the KPIs of a `kpi` fence body, or `null` for a body that is not valid.
- `kpiChangeOf({ values, better })`, `IKpiChange`, `EKpiDirection`, `EKpiTone`: the last value against the one before it, or `null` for one reading.
- `kpiViewOf(kpi)`, `IKpiView`: the words every surface shows (`value`, `suffix`, `change`, `delta` (the short signed change: `−6`, `+2`, `0`, or the reading words), `isGood`, `target`, `summary`) and the `trend` of the newest 24 values scaled from 0 to 1, empty for one reading. With no reading, `value` is `—`, `change` and `delta` are `no reading yet` and `isGood` is `null`; the target still shows. `formatKpiNumber(value)` writes a number.
- `kpiFenceOf({ source, closed })`, `KpiFence`: what to draw for a fence: `{ kpis }`, `{ pending }` with the number of placeholders while an open body is still arriving, or `null` for a code block. `isKpiLanguage(language)` names the fence, and `KPI_FENCE_LANGUAGE` is `kpi`.
- Routine KPIs: `routineKpiViewOf(kpi)` is `kpiViewOf` for a stored KPI (`target` is a number or `null`, `points` may be empty). `routineKpiKeySchema`, `routineKpiLabelSchema` and `routineKpiUnitSchema` bound the fields. `importedKpiPointsOf({ points, now })` checks earlier readings moved in with a definition. `kpiLimitRefusal`, `unknownKpiRefusal` and `existingKpiRefusal` word the refusals. A screen gets the newest `ROUTINE_KPI_POINTS` readings.

### Read a diff

- `FileChangeCounter.add(patch)` returns whether the totals changed. `totals()` returns a snapshot of distinct paths and cumulative added and removed lines, or `null` before the first file. `agent-files-changed` carries the running totals for one sub-agent without taking a turn.
- `parseUnifiedDiff(patch, { headerless? })`, `ParseUnifiedDiffOptions`, `DiffFile`, `DiffHunk`, `DiffLine`, `EDiffLine`: the files of a unified diff, with the path, the line counts, the created and deleted flags, and the hunks. `headerless` keeps a patch that holds only hunks and no file header. A hunk carries the counts that its header declared as `oldLines` and `newLines`.
- `capHunks({ hunks, cap })`, `collapseUnchanged({ hunk, context })`, `sideBySideRows(hunk)`, `DiffRow`: the hunks a view shows. The cap keeps the head of the diff and books the rest as one overflow elision. Unchanged runs collapse to `context` lines at each end. A split view pairs each line with its counterpart.
- `filesChangedOf(patches)`, `FilesChanged`, `filesChangedSchema`: the `count`, `added` and `removed` of a set of patches, or `null` when no patch names a file.

### Track a GitHub pull request

- `githubRepoSchema`, `gitBranchSchema`, `ERepoTracking`, `GithubRepoSummary`: the shape of a repo name and a branch name that GitHub accepts, and the way Atlas tracks a repo.
- `githubRepoOfRemoteUrl(remoteUrl)`, `normalizedPrRepo(repo)`, `repoFullNameOf(repo)`: the `owner/name` that a git remote or a GitHub payload names. `normalizedPrRepo` lowercases the name and drops a `github.com/` prefix. `repoFullNameOf` drops the prefix and keeps the case.
- `repoIdentityOf(repo)`: the lower-case `owner/name` of any GitHub spelling — `owner/name`, a `github.com/` path, an `https`, `ssh` or `git` URL, and a `.git` suffix. `undefined` for another host or a value that names no repo.
- `repoTrackingIndexOf(entries)`, `pollingNoticeOf({ repos, tracking })`, `emptyRepoTrackingIndex`, `RepoTrackingWireEntry`, `RepoCoverage`, `RepoTrackingIndex`, `RepoTrackingNotice`: the repository tracking index over the `github.repoTracking` answer. `coverageOf`, `isPolled` and `installUrlOf` read a repo by any spelling. `pollingNoticeOf` picks the first repo of a project that still offers the App install. Every client reads the polled state through them, never from a subscription.
- `pullSampleOfPayload(payload)`, `mergeabilitySampleOfPayload({ ... })`, `checkSampleOfPayload(payload)`, `PullSample`, `MergeabilitySample`, `CheckSample`, `PrObservation`: the samples that a GitHub payload gives, and the observation that the fold takes.
- `pullStateOfSample({ state, draft, mergedAt })`, `EPrState`: the state of a pull request from the GitHub fields. A closed pull request with no `mergedAt` is `Closed`. Only an open pull request can be `Draft`.
- `foldPrObservations({ observations, state })`, `applyPrObservation({ observation, state })`, `withDerivedChecks({ derived, state })`, `PrFoldState`, `PrFoldResult`, `PrFoldChange`, `PrUncertainty`: the state of one pull request after its observations. The result names the fields that changed and the facts that the state does not hold yet.
- `comparePullSamples({ a, b })`, `instantOf(iso)`: the order of two samples of one pull request. The later `updated_at` wins. `updated_at` has a resolution of one second, so within one second a merged sample wins, then the sample of the read whose request started last (`readAt`). A webhook has no `readAt` and ranks below every read. The text fields break the last ties.
- `pullReadsDueOf({ held, incoming })`, `EPullReadTiming`, `pullShapeOf(sample)`: the reads of the pull request to queue when two samples of one second differ in head, base or state. A webhook queues a read now and one later. A read queues only the later one, but a read that reopens a closed sample queues both.
- `storedPrColumnsOf(state)`, `foldStateOfStoredPr(row)`, `StoredPrRow`, `StoredPullColumns`, `StoredMergeabilityColumns`: the map between a fold state and the columns of its stored row.
- `checksRollup(outcomes)`, `checksTally(outcomes)`, `checkRunOutcomeOf({ status, conclusion })`, `statusContextOutcomeOf(state)`, `latestCheckAttempts({ attempts })`, `EChecksState`, `ECheckOutcome`, `ChecksTally`: the state of the checks of a pull request. A failed check outranks a running check. `latestCheckAttempts` keeps the newest attempt of each check name and app.
- `storedChecksStateOf({ outcomes, missingRequiredContexts })`, `missingRequiredContextsOf({ requiredContexts, reportedContexts })`, `checksSummaryOfStored({ checksState, counts, headSha })`, `EStoredChecksState`: the checks column that a client reads. A required check that GitHub has not reported yet reads as `expected`.
- `PrFailedCheck`, `prFailedCheckSchema`, `FAILED_CHECK_LIMIT`, `clipCheckText(text)`, `failedCheckConclusionLabel(check)`, `failedCheckLogCommand({ check, repoFullName })`: a failed check with its annotations, the label of its conclusion, and the `gh` command that reads its log.
- `stripHtmlComments(text)`, `reviewCommentPlace({ path, line })`: the body of a review comment without its HTML comments, and the `path:line` that it names.
- `nextDueOf({ nowMs, kind, transport, lookedUp, outcome, failures, liveUntilMs })`, `ETargetKind`, `ETrackingTransport`, `ETargetOutcome`: when to look up or to poll a tracked branch or pull request again, and the new count of failures.
- `githubPrStreamFrameSchema`, `EGithubPrStreamFrame`, `GithubPrState`: the frames of the pull request stream: a state, an event, or a heartbeat.

### Name a rewind checkpoint

- `ERewindScope` (`chat-only` or `code-and-chat`), `REWIND_SCOPE_LABELS`, `REWIND_SCOPES_IN_ORDER`: the two ways that a rewind treats the code, the label that each one shows, and their order in a menu.
- `CHECKPOINT_REF_ROOT`, `REWIND_BACKUP_REF_ROOT`, `CHECKPOINTS_KEPT_PER_THREAD` (50): the ref namespaces of a checkpoint and of a rewind backup, and the checkpoints that a thread keeps.
- `checkpointRefOf({threadId, seq})`, `checkpointRefPrefixOf(threadId)`, `refPrefixOf(ref)`, `rewindBackupRefOf({threadId, inboxId})`: the ref of the code at a message, the prefix that names a thread, the prefix of a ref, and the backup ref that a rewind writes before it restores.
- `checkpointForRewind({refs, threadId, messageSeq})`: the newest checkpoint ref of the thread before the message, or `undefined` when none covers it. `prunedRefsOf({refs, prefix, keep})`: the refs that a prune removes once `keep` newer ones stay.
- `REFUSAL_NO_CODE_CHECKPOINT`: the text that a rewind shows when no checkpoint covers the message, so the operator can rewind the chat only.
- `RewoundCode`, `rewoundCodeSchema`: the `code` that a `history-rewound` row carries, which is the checkpoint that it restored and the backup that it wrote.

### Name a sandbox boot step

- `EBootStep`, `EBootStepState`, `EBootStepOutcome`: the step of a sandbox boot, the state of a step
  and how the step ended.
- `BOOT_STEP_ORDER`: the seven steps in order. Settings comes before setup.

### Locate a path in the sandbox

- `ATLAS_ROUTINE_DIR_ENV`, `ROUTINE_DIRECTORY_NAME`: the variable and the directory name of the folder that lasts between the runs of a routine.
- `SANDBOX_VOLUME_PATH`, `SANDBOX_HOME_PATH`, `WORKSPACES_PATH`: the persistent volume of a sandbox,
  the Atlas home on it and the folder that holds the clones.
- `workspaceDirectoryOf({ remoteUrl })`: the clone directory of a project. A project with no
  repository gets `NO_REPO_WORKSPACE_PATH`.

### Report a sandbox that does not answer

- `SandboxUnavailableError`, `SANDBOX_UNREACHABLE_GUIDANCE`: the failure of a sandbox call that never
  ran. Its message gives the reason and tells the model to end its turn. `wakeFailure`
  (`SandboxWakeFailure`) names why the wake failed (`provider`, `deadline` or `error`), with the
  provider's own message.
- `sandboxWakeFailureOf(error)`: the `wakeFailure` of an unknown error, or `undefined`.
- `DAEMON_READY_DEADLINE_MS` (2 minutes): how long the daemon of a running pod may take to answer.

### Refresh a stored sandbox status

- `sandboxStatusIsStale({ sandboxStatus, sandboxStatusAt, wakeRequested, now })`,
  `SandboxStatusFacts`: whether to read the status again from the provider. A `waking`, `starting`
  or `stopping` status is stale when it is older than `SANDBOX_STATUS_STALE_AFTER_MS` (20 s), and
  when it has no time. A `sleeping` or `stopped` status is stale while a wake has been requested.
  Any other status is never stale.
- `sandboxStatusReadDue({ lastReadAt, now })`: whether a session may read the status again. A
  read is due when none is recorded, or when `SANDBOX_STATUS_READ_WINDOW_MS` (10 s) has passed.
- `sandboxStatusIsTransitional(status)`: whether the provider is still moving the pod, which is
  true for `waking`, `starting` and `stopping`.
- `sandboxStatusIsAsleep(status)`: whether the pod is at rest and a start can bring it back, which
  is true for `sleeping` and `stopped`. A `deleted` pod is not asleep.

### Report the power phase of a pod

- `podPowerOf({ sandboxStatus, sandboxStatusAt, sandboxStatusReason, parkError })`,
  `EPodPowerPhase`: the power phase that the stored sandbox status gives. It is `unknown` before
  the first status and for a status that no phase covers. A `failed` or `error` status gives
  `failed`, and so does a `sleeping` or `stopped` status that carries a reason, which is how
  Agent37 reports a wake it gave up on; a `waking`, `starting` or `updating` status gives
  `starting` whatever reason the row still carries, because Agent37 is still working on the
  instance. Another known status gives `starting`, `running`, `stopping` or `asleep`. The stored
  park error rides along as `error`, and the status time as `since`.

### Cap a pod's disk

- `agent37MaxDiskGbOf(shape)`, `agent37ShapesForDiskGb(diskGb)`: the largest disk that Agent37
  accepts for a pod shape, 60 GB on 2 vCPU and 4 GB and 100 GB on every larger shape, and the
  shapes that hold a given disk.

### Name a file a spawn attaches

- `SpawnFile`: one file a spawn hands to the child, `{path, base64}`: any bytes, text or binary.
- `spawnFileOfText({path, text})`, `spawnFileByteLengthOf(file)`: carry a text file, and count the bytes a file decodes to.
- `contextFilePathOf({directory, relativePath})`: resolve a name under the context folder, or the reason to refuse it: absolute, `.`, `..`, an empty segment, or more than 200 characters.
- `contextRelativePathOf({directory, path})`: strip the context folder or a `$ATLAS_CONTEXT_DIR/` prefix from a path, so an absolute path inside the context folder becomes a relative one. Another absolute path is refused with the reason.
- `spawnFilesRefusalOf(files)`: the reason a payload is unusable, or `null`: a bad path, content that is not base64, or a file over the limits.
- `SPAWN_FILES_MAX_COUNT` (32), `SPAWN_FILE_MAX_BYTES` (2 MB), `SPAWN_FILES_MAX_BYTES` (4 MB), `ATLAS_CONTEXT_DIR_ENV`: the limits and the folder variable.
- `attachedFilesLineOf(files)`, `spawnBriefOf({brief, files})`: the line that names the attached paths. `contextFileKindOf({path, head})`, `contextMediaKindOf(path)` (a `ContextMediaKind`, or null), `contextMimeOf(path)`, `EContextFileKind`: whether a context file is text, an image, bytes, video or audio, and its media type. A mirrored file has no size limit.

### Size an upload

- `SINGLE_PUT_BYTES` (100 MiB): the largest file a client sends with one PUT.
- `usesMultipartUpload(size)`: whether a file above that cap goes up in parts instead.
- `multipartPartSize(size)`: the size of one part: at least 8 MiB, rounded to a whole MiB so 10,000 parts carry the file.

### Resolve a link between viewed files

- `fileLinkOf({href, path})`, `FileLink`: the file a Markdown link names, resolved from the viewed file's directory, with a rooted link resolved from its scope root. `undefined` is not a file link; `null` is one that leaves the scope or has no target.
- `normalizedFilePathOf(path)`: normalize an already decoded slash-separated filesystem path: collapse `.` and `..`, refuse a path that leaves the root or names nothing, and leave literal `?`, `#` and `%` in a filename untouched.
- `ESessionFileLinkKind` (`context` or `workspace`), `SessionFileLinkTarget`: a file a session link names, either a path in the session's context folder or a checkout id and a path in it.
- `sessionFileLinkTargetOf({href, sessionId, options, selectedId, base?})`: resolve a transcript href to a session file, stripping a query and a hash and decoding once, so a filename keeps a literal `%`, `?` or `#`. A `sandbox:/` or `sandbox:///` prefix is read case-insensitively as a local absolute alias before the href is resolved. An explicit context path (env prefix, flat context folder or this session's pod path) wins; then a checkout whose root is the longest match for an absolute path. An ordinary relative path resolves from the directory of the optional `base` target and keeps its kind and checkout; without a base it resolves from the selected checkout. A rooted path with a base resolves from that scope root. `undefined` for a link that is not a file, is malformed or leaves its root.
- `contextPathOf({path, sessionId})`, `checkoutPathOf({path, options, selectedId})`: the context path, or the checkout id and relative path, that an already decoded href names, or `undefined`. `contextPathOf` also accepts a raw `sandbox:/` image URL and decodes it once.

### Return a browser sign-in to the surface that started it

- `EReturnSurface`, `returnTargetOf({ state, cookie, recorded })`: the surface a sign-in returns to.
  The cookie for the same state wins, the recorded target is the fallback, and a `tui`
  or `desktop` target without a usable port returns to the web.
- `startLinkOf`, `startLinkFor({ url, surface, port })`, `stateOfStartLink`, `isStartLink`: the
  `/return/start/<state>` link a client opens.
- `returnLinkOf(...)`, `browserReturnOf(url)`, `withoutReturnParams(url)`: the one redirect URL for
  each surface (iOS app scheme, Mac or TUI loopback, else the web page) and its parser.
  `returnOutcomeOf({ durable, local })`: the durable result wins.
- `loopbackReplyOf({ method, address, url, port, state })`: the checks a TUI loopback listener makes. It accepts only a `GET` from a loopback address to `/atlas-return` with the same `state`. `loopbackRequestOk({ method, address, url, port, path, hosts? })` is the request check alone. `LOOPBACK_TIMEOUT_MS` (10 minutes) is how long a listener waits.
- `EReturnResult` (`connected` or `failed`), `ReturnOutcome`: the result that `returnLinkOf` carries. `returnSurfaceOf(value)` and `returnPortOf(value)` parse a surface and a port from 1024 to 65535, or give `undefined`. See `docs/browser-return.md`.

### Name the browser of a stream client

- `EStreamBrowser`, `streamBrowserOf(userAgent)`: the browser family of a web stream client
  (`safari-ios`, `safari`, `chrome`, `firefox`, `edge`, `other`) from its user agent, for
  telemetry. Every iOS browser is WebKit, so any iPhone or iPad agent maps to `safari-ios`.

### Check a provider sign-in loopback

- `openaiLoopbackRedirectOk(uri)`, `anthropicLoopbackRedirectOk(uri)`: whether a redirect URI is a bare `http` loopback URL that the provider accepts. OpenAI takes `127.0.0.1` on `OPENAI_LOOPBACK_PORTS` (1455 or 1457) with the path `/auth/callback`. Anthropic takes `localhost` on a port from 1024 to 65535 with the path `/callback`.
- `openaiLoopbackRedirectUriOf(port)`, `anthropicLoopbackRedirectUriOf(port)`: build that URI for a port. `PROVIDER_LOOPBACK_HOSTS` lists the two hosts.

### Name a session from its transcript

- `SESSION_TITLE_INSTRUCTION`, `sanitizedTitle(generated)`: the instruction for the namer model, and a generated title cut to a short title, or `null` for an empty or refused one.
- `sessionExcerptOf({ events, limit? })`: the first prose line of a session and the newest lines that fit `limit`, with `SESSION_EXCERPT_GAP` between them when lines are skipped. `limit` defaults to `SESSION_EXCERPT_CHARACTER_LIMIT` (6,000 characters).

### Clip and flatten text

- `clipText({ text, limit })`: cut the text to `limit` UTF-16 code units and end a cut with `…`.
- `clipCodePoints({ text, limit })`: cut the text to `limit` code points and end a cut with `…`, so a
  character outside the basic plane stays whole.
- `messageOf(failure)`: return an `Error`’s message unchanged, even if empty. For any other value, return `String(failure)`.
- `oneLine(text)`: replace each run of whitespace with one space, then trim both ends.
- `codeSpanRanges(text)`, `rangesCover({ ranges, at })`: the ranges that the Markdown code spans of
  a line cover, and whether a position falls inside one.

### Read untyped JSON

- `isRecord(value)`: whether a value is a non-null object that is not an array, narrowed to
  `Record<string, unknown>`.

### Nest teammates under their spawner

- `nestPeers(rows)`, `PeerRow`, `PeerTreeNode`: session rows as a tree by `spawnedBy`, the same nesting on the sidebar and in `list_sessions`. A row with `nested: false`, a row with no spawner, a row whose spawner is not in the rows and a row whose spawner is archived all become a root.
- `peerFamilyOf({ root, childrenOf })`, `peerParentOf({ roots, childrenOf, isTarget })`: every teammate below a session, depth first, each with its own parent; and the parent of one session in a forest. Any tree shape works through `childrenOf`.

### Move an item of the project backlog

- `stepBacklogItem({ item, change, by, at })` and `claimBacklogItem({ item, sessionId, area?, board, by, at })` return the next `BacklogItem` with the `BacklogEntry` rows of its history, or a `BacklogRefusal`. A `BacklogBoard` is the other open items and the limit of the project. `backlogRefusalText` names the holder in words.
- `placeInBacklog({ seats, number, place })`: the position for a `BacklogPlace`, and the seats to move when a gap is used up. `pathsOverlap({ left, right })`: whether two claimed paths can touch the same file.
- `sessionJustFailed({ before, after, now })`: whether this append is the one that made a session fail. `autoLinkTargetOf(held)`: the one item that waits for the pull request of its session. `backlogStartText({ item, note?, refusal? })`, `backlogAnswerText({ item, refusal? })` and `backlogTalkText({ item, note })`: the messages that a session gets when the operator starts it on an item, answers its question, or talks about the item.

### Run a software factory

- `EJobKind`, `jobKindOf(raw)`, `JOB_TEMPLATES`, `jobTemplateOf(kind)`, `JobTemplate`: the seven jobs the factory offers, each with its name, one-line description, data source, default cron and whether it starts on. `custom` is a job of the operator's own.
- `EDataSource`, `DATA_SOURCE_NAMES`, `missingDataSourcesOf(accessNames)`: the data sources that no secret or grant name mentions. `missingSourceOf`, `missingSourceText` and `plannedJobOf({ draft, missing })`, `JobDraft`, `PlannedJob`: the rules for a new job, or the reason it is refused.
- `EMergePolicy`, `FactorySettings`, `factorySettingsSchema`, `factorySettingsOf(stored)`, `repositoryPoliciesOf({ repos, settings })`, `RepositoryPolicy`: the settings of a factory. A repository with no entry is `manual`. `FACTORY_MERGE_POLICY_SETTING` is the personal setting for a new factory. `DEFAULT_OPEN_WORK_LIMIT` is 3 and `MAX_OPEN_WORK_LIMIT` is 50.
- `composeJobPrompt(input)`: what a run of a job is told. `storedJobPromptOf` is the prompt a job keeps, and `jobInstructionsOf` reads the operator's instructions back from it.
- `isFailedFactoryRun({ outcome, state })`: whether a run of a job failed, before or after its session started.

### Order projects on the sidebar

- `moveProjectId({ ids, projectId, beforeProjectId })`: the ids with `projectId` moved before `beforeProjectId`, or to the end when it is null or not in the list. An unknown `projectId` leaves the order as it is. The API renumbers a user's projects with it, and a surface applies the same move optimistically.

### Name an MCP server

- `mcpServerTitleOf(name)`: the display name of an MCP server, shared by every surface. A known server gets its brand spelling (`posthog` gives `PostHog`, `wispr-flow` gives `Wispr Flow`), matched without case and without a `-mcp` or `_mcp` suffix. Any other name is title-cased word by word, split on `-`, `_` and spaces. Show it where a reader meets a server. Keep the raw name for keys, icon lookups and actions.

### Follow an MCP task

- `EMcpTaskStatus`, `EMcpTaskOutcome` and `EMcpTaskEndReason`: the states a server-side task and its ending take. A task that asks for input other than a link ends as `failed`. A task that expires, or whose server is gone, ends as `unknown`.
- `decideMcpTaskCheck({ task, nowMs, startedAtMs, unknownSinceMs, server })`: the one decision after a poll — wait with a cadence, a status message and the `links` the task asks for, or end with an outcome and a reason. `McpTaskCheck` is `{ kind: 'wait' }` or `{ kind: 'end' }`.
- `mcpTaskPollIntervalOf(ms)`, `MCP_TASK_POLL_MIN_MS` (1 s), `MCP_TASK_POLL_MAX_MS` (30 s), `MCP_TASK_POLL_DEFAULT_MS` (2 s), `MCP_TASK_POLL_BACKOFF_MS` (30 s), `MCP_TASK_UNKNOWN_GRACE_MS` (5 min) and `MCP_TASK_MAX_OPEN_MS` (7 days): the cadence and the limits.
- `mcpTaskAnswerSchema`, `McpTaskAnswer`: one `tasks/get` answer. Only `taskId` and `status` are required.
- `mcpTaskLinksOf(inputRequests)`: one `McpTaskLink` per URL elicitation, or `undefined` for a form, a URL that is not plain `https`, or more than `MCP_TASK_LINKS_LIMIT` (16) requests. `McpTaskLinkAnswer` is the operator's `EMcpTaskLinkAction` for one key. `openMcpTaskLinksOf({ status, links, linkAnswers })` gives the links that still wait, `mcpTaskLinkAnswerOf({ key, answers })` the answer to one key, `sentMcpTaskLinkAnswersOf({ answers, keys })` marks answers as sent, and `statusWithOpenLink({ status, openLink })` turns a quiet session into `waiting-for-operator`.
- `mcpTaskServerTextOf({ answer, resultText })`: the text the server itself supplied when a task ends — its result, its error message or its question.
- The `mcp-task-ended` event body: its `text` comes from the server and may be empty. The model reads Atlas's own notice in the system lane, and the server's `text` in an untrusted envelope for `mcp:<server>`.

### Read a reply aloud

- `splitSentences(text)`: the sentences of one block of display text. It keeps abbreviations, decimals, versions and file names whole, and splits a piece over 280 characters.
- `spokenFormOf(display)`: the text a voice says. It turns a URL into `link`, an arrow into `to`, `≈` into `about` and `×` into `x`, and it drops emoji and leftover Markdown symbols.
- `ESpeechSegment` (`prose`, `code`, `table`, `diagram`), `ISpeechSegment` (`key`, `kind`, `display`, `spoken`): one spoken piece and its kind.
- `speechSegmentsOf(markdown)`: the segments of a reply, in document order. A code block, a mermaid diagram and a table become one skipped segment each. `plainInlineOf(markdownInline)` flattens one line of inline Markdown to the text a renderer shows.
- `createSpeechKeyer()`, `ISpeechKeyer`: the key of each segment. `prose(display)` gives `s:<normalized>#<n>` and `block(kind)` gives `<kind>#<n>`, so a renderer marks each sentence with the same key that `speechSegmentsOf` produced.
- `ESpeechClip`, `ESpeechAction`, `SpeechAction`, `ISpeechPlayerState`, `initialSpeechPlayerState`, `speechPlayerReducer`: the player state and its reducer.
- `SPEECH_RATES`, `TSpeechRate`, `DEFAULT_SPEECH_RATE`, `SPEECH_WORDS_PER_SECOND`, `SPEECH_RESTART_THRESHOLD_MS`: the speed ladder and the player constants.
- `segmentDurationMs`, `speechPositionMs`, `speechTotalMs`, `speechTicks`, `speechSeekIndexAt`, `clipsToFetch`, `activeSpeechKey`, `isSpeechKeyDone`, `nextSpeechRate`: the player selectors. `clipsToFetch` names the idle clips to load ahead, and `isSpeechKeyDone` says whether a key sits before the current segment.

## Usage

```ts
import { chainEvents, toRunId, toThreadId } from '@dltech/atlas-core'

const [event] = chainEvents({
  threadId: toThreadId('thread-1'),
  runId: toRunId('run-1'),
  epoch: 1,
  at: '2026-11-02T12:00:00.000Z',
  bodies: [{ type: 'user-said', text: 'hi' }],
})
```

## Rules

- Import no Node module and no other Atlas package. The package has no filesystem, network, clock or randomness.

## See also

- [docs/core-contract.md](../../docs/core-contract.md) for the contract this package implements.
- [docs/architecture.md](../../docs/architecture.md) for the package boundaries.
- [docs/decisions/0019-v2-package-map.md](../../docs/decisions/0019-v2-package-map.md) for why the packages are split this way.
