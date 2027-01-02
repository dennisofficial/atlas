# @dltech/atlas-client

The headless client library that web, the TUI and the mobile app share.

## Owns

- The stream connection: follow a session, follow the session list, a watchdog that stalls a catch-up making no durable progress, and a backoff reconnect after a transient stream error.
- The client session log: one snapshot plus the events after it, in memory, in IndexedDB or in SQLite.
- The session window, the overlay of live steps, and the derived session views.
- The pod channel contract: the delta channel type, its signals and the turn outcome.
- The transcript model: the rows of a turn, the tool runs and the thinking folds. Session action rows quote the name of the session they act on, and use an unnamed description rather than an id.
- The crew readout and the sidebar partition: sub-agent state, background work, teammate nesting.
- The session rewind, the composer image upload and draft, the message input and the Atlas Cloud device login.
- The browser workspace sync: one tab workspace per session, its read and its debounced durable write.
- The browser return: the PKCE pair, the return store and, for Bun clients, the loopback listeners.
- The settings logic that web and the mobile app share: the pages, the scopes, the drafts and the copy of each page.
- The artifact data editor: the value text, its parse, the key rule, the size label, the entry order and the draft of one entry.
- The routine rules that web and the mobile app share: the schedule summary, the state, the meta line, the project groups and the run outcome words.
- The chat step types for the AI SDK.

## Does not own

- Frame and payload schemas, the channel protocol: `@dltech/atlas-wire`, `@dltech/atlas-protocol`.
- Records and the API transport: `@dltech/atlas-control`, `@dltech/atlas-api-router`.
- The visual components, their styles, and the held composer state that a surface draws.

## Entry points

| Import                                          | Use it for                                                                                                                                                                                                                         |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-client/stream`                   | The stream connection, the session follower, the log, the window and the overlay.                                                                                                                                                  |
| `@dltech/atlas-client/channel`                  | The pod delta channel type, its signals and the turn outcome.                                                                                                                                                                      |
| `@dltech/atlas-client/chat`                     | The chat transport, the step chunks and the step messages.                                                                                                                                                                         |
| `@dltech/atlas-client/crew`                     | The crew readout, the sub-agent state and the background work.                                                                                                                                                                     |
| `@dltech/atlas-client/session`                  | The session create input, the rename, the rewind, the summarise, the image upload, the composer attachments, the message input, the draft sync, the sandbox start view and the archived list page: its request, cursor and append. |
| `@dltech/atlas-client/account`                  | The Atlas Cloud device-code login and the PKCE pair a browser sign-in needs.                                                                                                                                                       |
| `@dltech/atlas-client/settings`                 | The settings pages and scopes, and the logic of each page: account, access, models, providers, instructions, memory, skills, MCP, GitHub, notifications, projects and groups.                                                      |
| `@dltech/atlas-client/speech`                   | The read-aloud player and the audio port. Import speech settings from `@dltech/atlas-client/settings`.                                                                                                                             |
| `@dltech/atlas-client/artifacts`                | The artifact data editor: the value text, its parse, the key rule, the size label, the entry order and the draft reducer.                                                                                                          |
| `@dltech/atlas-client/routines`                 | The routine schedule summary, the routine state, the meta line, the detail lines, the project groups, the run states and status, the routine page, and the draft and schedule form a routine is edited with.                       |
| `@dltech/atlas-client/backlog`                  | The groups, the filter, the moves, the words and the forms of a project backlog.                                                                                                                                                   |
| `@dltech/atlas-client/factory`                  | The words, the order, the job states, the status and the setup form of a software factory.                                                                                                                                         |
| `@dltech/atlas-client/browser`                  | The browser workspace state, its durable sync, the tab selection of its shortcuts, and the API it reads and writes.                                                                                                                |
| `@dltech/atlas-client/browser-return`           | The outcomes a browser sign-in brought back, held by the state of its start link.                                                                                                                                                  |
| `@dltech/atlas-client/loopback`                 | Bun-only browser-return and provider loopback listeners, shared by the TUI and the Mac host.                                                                                                                                       |
| `@dltech/atlas-client/transcript`               | The transcript rows, the tool runs, the tool view and the turn rows.                                                                                                                                                               |
| `@dltech/atlas-client/stream-fixture`           | A fake scheduler and transport, and the event factories, for a spec.                                                                                                                                                               |
| `@dltech/atlas-client/transcript-fixture`       | The event drafts and the step signals of a transcript, for a spec.                                                                                                                                                                 |
| `@dltech/atlas-client/transcript-tool-fixture`  | The tool call and result drafts, for a spec.                                                                                                                                                                                       |
| `@dltech/atlas-client/transcript-tools-fixture` | A sample tool call and shell call, for a spec or a prototype.                                                                                                                                                                      |

## Capabilities

### Read agent attachments

- `AgentSaidEntry`, `AgentReportedEntry` and `AgentEndedEntry` retain canonical `attachments`, with an empty list for messages without files.
- `ModelSaidEntry.attachments` holds the files an assistant message carries, when it has any.
- `attachmentSourceOf`, `attachmentFetchesOf`, `attachmentUriOf` and `attachmentIsImage` describe inline, stored-upload and media attachments. Surfaces provide authenticated URL transport and platform opening behavior.
- `videoSourceOf`, `videoSourceOnUrl`, `videoSourceOnError`, `videoSourceOnRenewed` and `videoSourceOnLoaded` decide which signed URL a shown video plays, as a `VideoSource`. A new signature for the same stored object keeps the current URL. A load error asks for one fresh URL (`EVideoSource.Renewing`) and a second error gives up (`EVideoSource.Failed`).
- `needsTranscriptUrl` skips pre-signing inline file references when the viewer can open a snapshot directly. It still signs images and videos, which show in place. `fileSnapshotOf` identifies a stored file by upload ID and name. Pass `allowLive` only for a link from the same session. `snapshotHrefOf` and `snapshotFromSearch` round-trip this `FileSnapshot` through an Atlas session link, without a signed storage URL.
- `Attachment.reference` marks a source the host captured on its own from the message Markdown. A surface draws it inline where the Markdown names it and skips its standalone attachment card. An explicit upload carries no `reference` and keeps its card.

### Follow a session

- `createStreamConnection({ transport, scheduler, networkSignal?, eventSchema?, knownEventTypes?, views? })`:
  the `StreamConnection`. `follow({ sessionId, threadId?, log? })` follows one thread (main by default)
  and returns a `FollowedSession`. A reopen of one of the last 8 closed follows shows it at once.
  `followSessions()` is the list, as a `FollowedSessionList`.
  The connection asks for a tail with `tailViewKey`, the `sessionViewKeyOf` of its `views`. Pass the same plugin views as the control plane folds, or the server sends no tail.
  A saved snapshot carries its `viewKey`; a restore refolds the cached view from the log when that key is not the key of the current `views`.
- `createSessionFollower(args)` returns a `SessionFollower`. Pass the transport phase (`EStreamConnectionState`) to `setConnection`.
  Read the session's `ESessionConnection` state from its `SessionSnapshot`.
- `hydrated` resolves to `{ outcome, ms }` within `HYDRATE_TIMEOUT_MS` (6 seconds). A failed restore adds `reason`.
  The follow request reports the `EStreamCacheOutcome`, optional `hydrateMs` and any `hydrateError`.
- `takeHealth()` resets the counts. The next subscription reports nonzero `writeFailures` (including retries), `skippedEvents` and `unreadableBase`.
  It also sends `degraded` when true and the first `writeError` since the last report.
  Both error fields carry the error `code` when it has one, and its `name` otherwise, never its message.
  A SQLite failure adds its result code, as `ERR_INTERNAL_SQLITE_ERROR:1`. The client uses at most 64
  characters, or `unknown` when the error has neither.
- `checkpoint()` saves the snapshot at once. The follower also saves at a tail base, on the first live page and when the subscription closes.
  `SessionLogSnapshot.completeFrom` marks the first sequence from which the cache holds every row the transcript shows.
- A restore shows every cached row of the transcript: each row that survives a rewind, including the rows a summary covers, with the summary marker in its place. `SessionWindow.agentEvents` is the same window read the way the agent reads it, and the context meter, the rewind and summarize points, the summary target and the view fold use that reading. A cached snapshot of another `SESSION_LOG_STRUCTURE_VERSION` is dropped and refetched. Once live, the follower fills gaps from sequence 1 to the tail in ranges of 1,000 events.
  A failed fill resumes when the follower next goes live. `close()` stops the fill.
- `createSessionsFeed({ follow, write, onProjectsChanged, onBacklogChanged })` holds the session list, as a `SessionsFeed`. `onBacklogChanged(projectId)` runs for a change of that project's backlog, and with `undefined` for every session snapshot, when any backlog can have changed. `onProjectsChanged` runs for a saved project-order change and for every session snapshot, including the reconnect and gap snapshots, so a surface refetches only projects and closes the read/subscribe race. A session upsert or remove never calls it.
- `StreamTransport`, `StreamScheduler`, `StreamNetworkSignal`, `systemStreamScheduler`,
  `browserNetworkSignal`: the ports that a surface supplies. `StreamTransport.events` is optional, and
  `StreamSubscriptionHandlers` is the frame, failure and end callback set it calls.
- `loadOlder()` on a follower adds one older page to the window and resolves the number of events it added. It reads the log first, then `StreamTransport.events`, and writes the events it fetched to the log. It resolves `0` when no older event is shown. A later call continues below the events that it already scanned. The background fill is the usual path; this is the fallback for scrolling up before the fill reaches that range.
- Use `loadThrough(seq)` for a rail jump outside the window. It returns the number of events it added toward `seq`.
  Each call requests at most `THROUGH_MAX_REQUESTS` ranges of `THROUGH_FETCH_LIMIT` events.
  The follower publishes only complete ranges. A later call waits for the current load and retries any incomplete range on its path.
- `SessionSnapshot.prompts` is every operator message the transcript shows, pushed by the server as its own `prompts` view part whenever the marks change. `railPromptMarksOf({prompts, events})` adds `loaded` from the events the window holds, and `railJumpKeysOf({marks, key})` gives the rows to try in order when a message merged into the one before it has no row of its own. A `RailPromptMark` is one mark with its `loaded` flag.
- `SessionSnapshot.toolOutputs` is the live stdout a running tool has emitted, keyed by `CallId`, filled from `tool-output` frames. It keeps the last 60,000 characters of each call. A followed session drops one the moment its `tool-result` or `tool-denied` lands, drops all of them on `turn-ended`, and clears the map on a disconnect or a resubscribe. Pass it to `assembleTranscript({ outputs })` so each `ToolCall` carries `liveOutput`, and clear it wherever the surface settles a turn itself.
- `watchCommandOutput({ call, subscribe, onText })` from `./session` streams the output of one running `bash` call, and returns the function that stops it. `toolOutputs` never holds `bash` output: the host sends it only while a client watches the call, so call this when the row opens and stop it when the row closes. `onText` gets the whole raw tail each time. It subscribes again after an error, `COMMAND_OUTPUT_RESUBSCRIBE_MS` later. `appendCommandOutput({ output, frame })` is the pure fold behind it.
- `nestPeers(rows)` nests each teammate under its spawner (re-exported from `@dltech/atlas-core`), as a `PeerTreeNode`. `peerBucketOf({ row })` and
  `EPeerBucket` give a row's bucket; `splitTeammates(rows)` gives its active and done teammates.

### Navigate settings scopes

- `ESettingsScopeKind`, `TSettingsScopeRef`, `settingsScopeBasePath(scope)`, `settingsPageHref({ scope, page })`,
  `settingsLocationOfPath(pathname)`, `settingsPagesOf(scope)`, `firstSettingsPageOf(scope)` and
  `isSameSettingsScope({ a, b })`: the personal, group and project scopes, their routes and their pages.
- `settingsHrefAtScope({ from, to })`: the route that a scope switch lands on. It keeps the current page when the
  target scope has that page. The personal `ESettingsPage.Integrations` page and the shared `mcp` page map to each other.
  Otherwise it gives the first page of the target scope.
- `scopeDirectoryOf({ userName, groups, projects })`, `entryOfScope({ directory, scope })`,
  `breadcrumbOf({ directory, scope, projects })`, `filterScopeDirectory({ directory, query })`: the scope
  picker rows (`name`, `caption`, `detail`), the breadcrumb of a scope, and a search over groups and projects.
- `settingsPageDescriptionOf({ kind, page })`: the description of a settings page for a scope kind, or `null`.
- `valueSourceOf({ current, layers, builtInLabel, page })`: where a setting value comes from. It gives an
  `IValueSource` with its `EValueSourceState` (`Set` or `Inherited`) and the chain of `IValueSourceRow`s with the winner and a link to each layer.
  It throws when `layers` has no `current` layer.
- `valueSourceParamOf({ title, source })`, `valueSourceSheetOfParam(raw)`: carry a chain in one route
  parameter, and read it back. A missing or malformed parameter gives `null`.
- `listItemSourceOf({ current, rowLayer, layers, page })`, `isListItemShadowed({ source, rowLayer })`,
  `listItemSourceHrefOf({ source, rowLayer })`, `scopeOfLayer({ layer, owner })`: the same chain for a list row
  that one layer defines and a higher layer can override.
- `sandboxSourcesOf({ layers, own })`, `sizeLabelOf(size)`, `diskLabelOf(diskGb)`, `SANDBOX_PAGE`: the size and
  disk chains of a sandbox owner. `sandboxUsageOf({ usage, viewer })` and `ESandboxUsageSubject`: the rows that
  name each group or project that overrides the sandbox, and a footer for the projects that inherit it.

### List settings

- `ESettingsPage`, `SETTINGS_NAV`, `labelOfPage(page)`, `filterNav({ groups, query })`: the user-level
  settings pages, in nav groups, labelled and searchable by label or keyword. `filterNav` keeps whatever a surface adds
  to an item, such as its icon.
- `PROJECT_NAV_GROUPS` groups the project settings by topic. `PROJECT_SECTIONS` gives the flat list in web order (`EProjectSettingsSection`).
- `GROUP_NAV_GROUPS`, `GROUP_SECTIONS`, `TGroupSection`: the same lists for a group. They are the project sections
  without `EProjectSettingsSection.PullRequests`.
- `ESettingFieldKind`, `ISettingField`, `fieldValuesFrom({ fields, values })`:
  the toggle, choice, range and text rows a settings page renders, read from flat setting keys.
  Use `CONTEXT_FIELDS` for Behaviour, including independent main thread, teammate and sub-agent rotation thresholds in thousands of tokens, and `EXPERIMENTAL_FIELDS` for Experimental.
- `appearanceFrom(values)`, `appearanceChanges({ saved, draft })`, `colorSchemeOf(theme)`:
  the `web.appearance.*` settings, the changes to write, and the colour scheme a theme asks for.
  Use `THEMES` and `FILE_ICON_STYLES` for the `ETheme` and `EFileIconStyle` choices.
- `agentSettingsFrom(values)` and `agentSettingsChanges({ saved, draft })`: the `images.model`
  setting, with `IMAGE_MODEL_ITEMS` for the `EImageModel` choices.
- `routineSettingsFrom(values)`, `routineSettingsChanges({ saved, draft })`, `ROUTINE_TIMEZONE_KEY`:
  the default routine timezone.
- `factorySettingsFrom(values)`, `factorySettingsChanges({ saved, draft })`: the merge policy that a
  new software factory starts with.
- `PAGE_ROLES`, `ROLE_GROUPS`, `roleTitleOf(role)`, `roleTipOf(role)`, `resolveRoles({ draft, models })`,
  `choiceOf`, `staleOwnerOf`, `ownsModel`, `affectedOf`: the model roles a Models & Effort page
  lists, the copy it shows and the model, effort and fast each role resolves to. The `ci` role follows the sub-agent model unless configured separately. The advisor row
  resolves to its own model while its setting is empty. `followNoteOf(role)` returns `undefined` for a role without a parent.
- `modelsDraftFrom(values)`, `modelsChanges({ saved, draft })`, `pickedModelDraft`, `effortDraft`,
  `fastDraft`, `followedDraft`, `unfollowedDraft`: the per-role draft and the flat changes it saves.
  `unfollowedDraft({ draft, role, inherited })` keeps the resolved model, effort and fast when a role stops following.
- `settingValue`, `settingString`, `settingBool`, `diffChanges({ saved, draft })`: read a flat setting
  from its registry entry, and diff two flat records into the keys to patch.
- `INSTRUCTIONS_CHAR_LIMIT`, `TInstructionsDoc`, `instructionsOf({ files, path?, decode })`, `charCountOf({ length, limit })`,
  `canSaveInstructions(args)`: one instructions document, its character budget, and whether a save is
  allowed. Use `INSTRUCTIONS_TREE` and `INSTRUCTIONS_PATH` for the personal file.
  `INSTRUCTIONS_DESCRIPTION` describes it. Use `INHERITED_INSTRUCTIONS_DESCRIPTION` for a group and `PROJECT_INHERITED_INSTRUCTIONS_DESCRIPTION` for a project.
- `inheritedInstructionsOf({ from, personal, group })`: the read-only personal and group texts a
  project's instructions page shows, each as a `TInheritedInstruction` with its label and a link to its scope.
- `skillUsageKeyOf(target)`, `skillUsageTargetOf(layer)`, `withSkillUsage({ skills, usage })`:
  cache keys and scope mapping for the separate `skills.usage` query. Merge counts without
  blocking the list or losing inherited-layer metadata. Pending or failed usage leaves each
  summary's `usagePending` marker intact; a received count clears it. Built-ins use personal usage.
  The key includes the scope and owner ID, not the period. Add the period to your query key.
- `EMemoryScope`, `EMemoryType`, `MemoryEntry`, `MemoryScopeGroup`, `MEMORY_TYPE_LABELS`,
  `buildMemoryGroups({ memories, groupNames })`, `memoryMatchesFilter({ entry, query, type })`,
  `memoryScopeOptionsOf(groups)`, `memoryScopeHintOf(group)`, `memoryClearDescriptionOf(group)`,
  `memoryKeyInput(key)`, `formatMemoryDate(updatedAt)`: the memory scopes, their rows, the page title `MEMORY_PAGE_TITLE` ("Memory") and the copy around them. `selectedMemoryNamesOf({ selected, memories })`, `memorySelectionOf({ selectedNames, name, selected })` and `memoryDeleteTitleOf(count)` share bulk selection and deletion copy. `MEMORY_DELETE_TAIL` is the line under the delete title.
- `memoryKeyOf({ group, name })` preserves the scope and owner. `memoryGroupLabel(group)` falls back to the group ID if the name is absent.
  Apply `MEMORY_MAX_DESCRIPTION_CHARS` and `MEMORY_MAX_BODY_CHARS` to the editor.
  `MEMORY_TYPE_OPTIONS` supplies the editor choices. `MEMORY_TYPE_FILTER_OPTIONS` also includes `MEMORY_ALL_TYPES`, which `isMemoryTypeFilter` accepts.
- `NOTIFY_MOMENTS`, `notifyEventKey(moment)`, `NotificationSettings`, `notificationsFrom(values)`,
  `notificationChanges({ saved, draft })`, `withDeviceZone(settings)`, `QUIET_HOUR_OPTIONS`,
  `NOTIFY_TIMEZONE_KEY` and the quiet-hour keys: the notification moments, quiet hours and their
  time zone. `NOTIFY_DEVICE_KIND_LABELS`, `notifyDeviceDetailOf({ kind, enabled })`,
  `withDeviceEnabled(args)`: a registered device's row and its pending switch.
- `timezoneNames()`, `timezoneChoicesOf({ query, selected })`, `deviceTimezone()`: the time-zone
  list, common zones first, searched as a user types.
- `findGithubRepo({ repos, fullName })` ignores case. `defaultBranchOf({ repos, repo })` returns `null` for an unknown repository.
  `branchChoices({ branches, defaultBranch })` omits the default branch.
- `pickedAdditionalRepository({ repositories, mainRepository, index, value })` applies a repository picker result to an overview draft, rejects duplicate or malformed names, and keeps the additional-repository limit.
- `repoChoices({ repos, query })`, `parseRepoInput(raw)`, `additionalRepoChoices({ repos, query, taken })` and `repositoryPickerChoices({ repos, query, taken })`: search GitHub repositories, accept pasted GitHub links, and exclude repositories already used by a project. The picker excludes all taken names, even when they match the search exactly.

### Edit an artifact's data

- `formatDataValue(value)`, `parseDataDraft(text)`: the two-space JSON text of a value, and the value back from a draft. The parse refuses empty text, invalid JSON and text over `ARTIFACT_DATA_VALUE_MAX_BYTES` in UTF-8, and gives a short message.
- `validDataKey(key)`, `EMPTY_DATA_KEY`, `LONG_DATA_KEY`, `PADDED_DATA_KEY`: the key rule of one entry. It refuses an empty key, a key over `ARTIFACT_DATA_KEY_MAX_CHARS` and a key with whitespace at either end. It gives the message, or `null` for a valid key.
- `dataSizeLabel(bytes)`: a size as `12 B`, `3.4 KB` or `1.0 MB`.
- `sortedDataEntries(entries)`, `filteredDataEntries({ entries, query })`: the entries in key order, and the entries whose key holds the query, case-insensitive and in key order too. A blank query keeps every entry. The entries are the `ArtifactDataEntry` rows of `@dltech/atlas-wire/web`.
- `initialDataEditorState`, `dataEditorReducer`, `EDataEditorAction`, `DataEditorState`, `DataEditorAction`: pass the text the server kept to `Saved`. An edit during the save stays dirty.
- `isDirty(state)`, `canSave(state)`, `draftError(state)`: whether the draft differs from the saved text, whether a save can start (dirty, valid JSON, not saving), and the problem that the parse of the draft gives.
- `artifactPreviewUrlOf(artifact)` gives the version-keyed JPEG URL for a live artifact or `undefined` for an unfinished build.
- `artifactStatusLabelOf(status)` shows `ready` as `Live`. `artifactHostOf(url)` removes the scheme and path but keeps the port.

### Show a routine

- `scheduleSummaryOf(cron)`, `scheduleSummaryIsExact(cron)`, `cronOf(cron)`, `isKnownTimezone(zone)`, `nextOccurrencesOf({ cron, timeZone, from, count })`: the plain-words schedule ("Every weekday at 07:00"), whether it reads back to the same cron, and the next fire times.
- `ERoutineState`, `routineStateOf({ routine, sessionState })`, `pushedSessionStateOf({ sessionId, sessions })`, `isRoutineSessionLive(state)`: working, idle, skipped, done or off, from the routine and the state of its last session. Only a one-time routine that ran is done.
- `metaLineOf({ routine, state, now, timeZone })`: the one line under a routine name, such as `Every day at 07:00, next in 3h`.
- `routineScheduleLineOf({ routine, timeZone })`: the schedule in plain words, or the date of a one-time routine.
- `routineGroupsOf({ routines, projects })`: the routines grouped by project, in project order, as a `RoutineGroup` list. Finished one-time routines come last in their group. A project needs only `id` and `name`.
- `routineGroupOpenOf({ key, collapsed, query? })`: whether a group shows its rows. A non-empty `query` opens every group.
- `searchRoutineGroupsOf({ groups, query })`: the groups that hold the query in the group name or in a routine name. A group that matches by its name keeps every routine. A blank query keeps every group.
- `relativeOf({ from, to })`, `dateAt({ iso, timeZone })`, `clockAt({ iso, timeZone })`: the time labels.
- `routineModelLineOf({ routine, models })`: the `RoutineModelLine`: the model label ("Account default" when none is pinned) and its effort and fast details.
- `ROUTINE_PUBLISHER_LABEL`, `ROUTINE_PUBLISHER_NOTE`, `ROUTINE_PUBLISHER_OPTIONS`, `routinePublisherLabelOf(publisher)`: the words for who publishes a routine, the operator or the Atlas bot.
- `ERoutineRunState`, `routineRunStateOf(run)`, `ROUTINE_RUN_WORD`, `liveSessionStatesOf(sessions)`: the state of a run from its outcome and session state, and its word. A run that waits for an answer or for model credentials is `Waiting`, not `Running`.
- `routineRunDetailOf({ run, lastRun, sessions })`: the state and reason of one row of `routines.runs`. The live session wins over the state of the row, and `lastRun` of a factory view serves a server that sends none. The state is `Started` when nothing says how the run ended. Only a failed or skipped run has a reason.
- `runStatusOf({ routines, timeZone, describeRunning })`, `EStatusKind`, `PageStatus`: what a page says first about its runs: a failed run, then one that waits for the operator, then a running one, else `null`.
- `standingRunOf({ routine, runs })`: the latest run that started or failed. A skipped run never hides an earlier session that still runs or waits.
- `routinePageStatusOf({ routine, runs, sessions, now })`: the `runStatusOf` rule for one routine, else that it is finished or paused. `routineHeadlineOf({ routine, now })` is the schedule line under its name.
- `routineShippedOf({ items, total, since, now })`: the shipped backlog items since the last visit, or of the last 7 days on a first visit, with a note when more shipped than was loaded.
- `routineFactsOf({ routine, projectName, models, now })`: the schedule, next run, project, publisher and model of a routine as label and value pairs.
- `pageVisitOf({ stored, now })`, `pageVisitFrom(raw)`, `PAGE_VISIT_GAP_MS`: the `since` of "shipped since your last visit". A visit lasts until 30 minutes pass without one.
- `timeWordsOf`, `dayTimeOf`, `dayWordOf`, `timezoneCityOf`: "Today at 18:00", "Monday · 08:00" and the city of a time zone.
- `ROUTINE_RECENT_RUN_LIMIT`: how many recent runs a routine detail shows.
- `createRoutineRunWatch()`: `observe({ sessions, routines })` on each live sessions feed returns the routines to reload, those whose run appeared or settled since the last feed. The first feed is the baseline. `routineRunsOf(sessions)` and `routineFeedInvalidationsOf({ seen, runs, routines })` are its steps.

### Edit a routine

- `RoutineDraft`, `RoutineModelChoice`, `UNSET_ROUTINE_MODEL`, `NEW_ROUTINE_WHEN`, `draftOf(routine, { projectId, defaultTimezone })`: the form state of a new or existing routine. Set `once` on the draft for a routine that runs one time.
- `scheduleOfDraft(draft)`, `modelPatchOf(choice)`, `sameModelChoice(left, right)`, `routineSaveOf(draft)`: the cron to save as a `DraftSchedule`, the model fields, whether two model choices save the same, and the checked save body of a new routine or the reason the form cannot save. The body holds `publisher` only when the draft changed it from `storedPublisher`, so a server that does not know the field still accepts a save.
- `oneRunAtATime()`: a guard for one screen that takes `{ key, request }` and ignores a second request with the same key until the first one ends, so two quick taps on Run now start one run.
- `routineFormOf({ routine, held })`, `heldRoutineEditOf({ routine, held, patch })`, `routineEditOf({ routine, draft })`, `CHANGED_ELSEWHERE`: the edit form of an existing routine. Fields nobody edited follow the newest routine, `conflicts` names the fields that both sides changed, and `routineEditOf` returns only the changed fields, with the model, effort and speed together, or `null` when nothing changed.
- `ESchedulePreset`, `ScheduleFields`, `DEFAULT_SCHEDULE_FIELDS`, `fieldsOfCron(cron)`, `cronOfFields(fields)`, `fieldsWithPreset`, `fieldsWithTime`, `timeOfFields`, `takesTimeOfDay`: the pick-from-a-list schedule, and the fields it starts from.
- `schedulePhraseOf(fields)`, `scheduleChoiceItems`, `scheduleNumberOf({ next, fallback })`: the sentence a pick writes, the labelled choice lists, and the number a choice gives.
- `ESchedulePreview`, `schedulePreviewOf({ cron, timezone, once?, from })`: the summary and next runs, or why there are none. Pass `once` to preview one run.
- `routineTimezoneOf(stored)` (from `./settings`): the stored default routine timezone, or this device's.

### Show and run a software factory

Import from `@dltech/atlas-client/factory`.
- `orderedFactoryProjectsOf(projects)`, `factoryProjectStateOf(summary)`, `factoryProjectLineOf({ summary, hasRun })`, `factoryProjectBadgesOf(summary)`, `hasFactoryRunOf({ routines, projectId })`: the list of all projects, with the factories that are on first. `withLiveProjectRuns({ projects, sessions })` matches the last run of each job with the live sessions and names the failed jobs from that, so call it before the line and the badges. A job whose last run waits for the operator is named too, below a failure, and `factoryProjectAlertsOf(summary)` says when a project that is on has either.
- `factoryStatusOf({ jobs, decisionCount, shippedCount, now, timeZone })`: what a project page says first: a failed job, a job that waits for the operator, a running job, a factory with no runs, or nothing to do. `null` when decisions or shipped work say enough. Pass `decisionCount: null` while the decisions are not known, so the page never says that nothing waits. `nextFactoryRunOf(jobs)` is the earliest scheduled run.
- `listedFactoryJobsOf(jobs)`, `headlineKpiOf(job)`, `factoryJobNoteOf({ job, now, timeZone })`: the job rows and the line under each name. A paused job starts its line with "Paused", before its KPI when it has one.
- `mergedFactoryRunsOf({ jobs, limit })`, `withLiveRunStates({ jobs, states })`, `isFailedFactoryJob`, `isRunningFactoryJob`, `isWaitingFactoryJob`: the runs of the jobs, and the live session states that replace the ones in the snapshot. The run states and words are those of `@dltech/atlas-client/routines`.
- `factoryDecisionsOf({ list, projectId, routineId })`: the decisions a project or job page lists from `factory.list`, the true count of them, and words for when some did not load. `factoryOldestDecisionsWordsOf({ shown, total })` says the same for the whole list, and `factoryShippedPartialOf({ shown, total })` for shipped work. `factoryJobShippedPartialOf({ loaded, total })` says it on a job page, where the total is that of the project.
- `factoryJobDraftOf(job)`, `factoryJobBlockerOf({ draft, kind, missing, savedEnabled })`, `factoryJobUpdateOf({ job, draft })`: the form of one job, and the `routines.update` input that holds only what changed, `null` when nothing did. A missing data source blocks turning a job on, not saving or pausing one that is on.
- `factoryJobFormOf({ job, held })`, `heldFactoryJobEditOf({ job, held, patch })`: an edited job form over a newer job. Fields nobody edited follow the job, edited fields keep the value of the operator, and `conflicts` names the fields that both sides changed.
- `factoryJobScheduleLineOf({ job, factoryOn })`: "Every day at 08:00 · City", "Paused" or "Factory is off".
- `jobScheduleOf(cron)`, `jobCronOf({ cron, frequency, time })`, `jobScheduleShortOf(cron)`, `JOB_FREQUENCY_OPTIONS`: the three schedule choices of a job. Any other expression stays as it is.
- `factorySetupDraftOf(view)`, `withJobChanged`, `withRepositoryPolicy`, `customJobRefusalOf`, `withCustomJobAdded`, `enabledJobCountOf`, `factorySetupBlockerOf({ draft, turningOn })`, `factoryJobSwitchLockedOf(job)`, `factoryTurnOnInputOf({ draft, projectId, timezone })`: the setup and settings form and the one call it sends. The call holds only what differs from the view, so saving an untouched form changes nothing. Turning a factory on needs a repository and one job that is on. A switch is locked only when turning it on needs a missing data source.
- `isUnsupportedFactoryError(error)`: the API is older than the app and has no factory procedure.
- `heldFactoryEditOf({ fresh, held, next })`, `rebasedFactoryDraftOf({ fresh, held })`, `factoryConflictsOf({ fresh, held })`, `FACTORY_CHANGED_ELSEWHERE`: an edited setup form over a newer view. `held` keeps each edited field with the value it replaced. Edited fields stay, every other field and each added or removed job and repository follows the view, and the conflicts name the fields that both sides changed.
- `factoryTimezoneOf({ view, preferred, device })`: the zone of the jobs a factory has, else the preferred routine zone, else the device. `factoryOtherZoneOf({ zone, heading })` is the words for a job that runs in another zone than the one a form is headed with, else `null`.
- `MERGE_POLICY_OPTIONS`, `timezoneLabelOf`, `decisionsWaitingWordsOf`, `FACTORY_TURN_OFF_CONFIRM`, `factoryJobRemoveConfirmOf(name)`: the words.

### Show and edit a project backlog

- `backlogGroupsOf(items)`: the open questions first, oldest question first, then the open items in rank order, then the closed ones, each as a `BacklogGroup`. An empty group is left out.
- `routineFilterOf(choice)`, `ofRoutine({ items, routineId })`, `ALL_ROUTINES`, `NO_ROUTINE`: the filter by routine.
- `backlogMoveOf({ numbers, number, to })`, `movedItems({ items, move })`: the place to send for a drag, and the order to show until the server answers.
- `BACKLOG_STATE_WORD`, `backlogMetaOf(item)`, `backlogEntryLineOf(entry)`, `backlogAnswerLineOf(decision)`, `backlogPullRequestUrlOf(pullRequest)`: the words of an item and of its history.
- `backlogSessionsOf(item)`, `sessionToOpenOf(item)`: the sessions that worked on, asked about and found an item, each once with its roles, and the one to open. While a question is open, that is the session that asked.
- `decisionOptionsOf(decision)`: the options of a question, the recommended one first.
- `backlogDraftOf({ item?, routineId? })`, `backlogSaveOf(draft)`: the add and edit form, and the body to send or the reason it cannot save. `backlogEditOf({ before, after })` gives only the fields an edit changed, or `undefined`, so an edit does not overwrite a field that someone else changed.
- `backlogActionsOf(item)`: whether the operator can start a session on an item, release it, drop it or reopen it.
- `backlogAnswerOf({ decision, choice })`, `NO_ANSWER`: the answer to send, an option, own words or both, or `undefined` while there is none.

### Read skills

- `matchesSkill({ skill, query })`, `orderSkills({ skills, sort })`, `cycleSkillSort({ current, key })`,
  `ariaSortOf({ sort, key })`: search, order and the ascending, descending, off cycle of a skills list.
  `ESkillSortKey`, `ESortDirection` and `SkillSort` are its model.
- `personalSkillTarget`, `projectSkillTarget({ projectId })`, `groupSkillTarget({ groupId })`,
  `skillsDescriptionOf(target)`: the `SkillScopeTarget` (the `skills.*` router input) for each scope, and the copy that says
  where that scope's skills load.
- `skillNameIsValid({ name })`, `SKILL_NAME_PATTERN`, `MAX_SKILL_NAME_LENGTH`, `EMPTY_SKILL_MD`,
  `SKILL_ENTRY_PATH`: a new skill's name rule, and the bare `SKILL.md` it starts as.
- `newSkillFileOf({ target, name, hashOf })`: the `skills.put` payload that creates a skill as its
  bare `SKILL.md`, hashed by the surface's own SHA-256.
- `visibleSkillsOf({ skills, query, sort })`, `liveSelectedOf({ selected, visible })`,
  `skillIsSelectable(skill)`: the rows a list shows, the selection that still matches them, and the
  built-in skills no delete can reach.
- `skillUsageViewOf({ skill, now, period? })`, `skillRelativeTimeOf({ iso, now })`, `SkillUsageView`: a
  row's usage text ("Used 3 times"), its last use as a relative time, and "Not used" or, for all
  time, "Never used". The text names no period; the period control does. Pending or failed usage
  reads "—".
- `SKILL_USAGE_PERIOD_OPTIONS`, `skillUsagePeriodOf(value)`: the labelled `7d`, `30d` and `all`
  choices of the skills usage period control and the narrowing of a control value to a period.
- `buildSkillTree(paths)`, `defaultSkillPath({ metas })`, `skillFileTargetOf`, `skillFilePathProblem`, `skillPathContains`, `skillRenamePlan`: the `SkillTreeNode` file tree, initial selection and validated file operations shared by web and iOS.
- `skillFileWriteOf`, `saveSkillTextWith`, `isSkillConflict`: hashed file writes and the `SkillSaveOutcome` of a save or a revision conflict, through surface-supplied read, write and hash ports.
- `initialSkillEditorState`, `skillEditorReducer`, `ESkillEditorAction`, `skillDetailIsReadOnly`: the text draft, discard/save/conflict transitions and built-in protection.
- `toBase64Utf8`, `fromBase64Utf8`, `base64OfBytes`, `bytesOfBase64`: a skill file's payload.
- `formatBytes(bytes)`, `formatSkillDate(updatedAt)`, `fileKindOf(path)`, `ESkillFileKind`,
  `SKILL_PRECEDENCE_COPY`: how a skill row reads.
- `inheritedTitleOf(ref)`, `overriddenLabelOf(layer)`, `overridesLabelOf(layer)`, `originNounOf(ref)`,
  `layersBelowOf(layer)`, `shadowedBelowOf(args)`, `inheritedIdsOf(args)`, `LayerRef`: how an inherited
  layer, its owner and its shadow are named.

### Provider accounts and classifier

- `providerAccountSchema` parses provider accounts. Use `EAccountKind` to distinguish a plan from an API key.
  `AUTH_PROVIDER_OF` maps the catalogue ID to the authentication provider. A blank key name falls back to `DEFAULT_API_KEY_LABEL`.
- `PROVIDER_CATALOGUE`, `providerGroupsOf`, `providerAccountDetailOf`, `providerKeyMaskOf`, `planNameOf`: provider choices, account groups and account labels. `EProviderId` is the catalogue ID of each provider.
- `repairActionSpecsOf(args)`, `repairCardViewOf(args)`, `repairCardActionsOf({ specs, accountKnown })`, `ERepairCardAction`, `retryTargetsOf(args)`, `otherAccountsOf(args)`, `accountKindOf(kind)`, `oauthProviderOf(id)`, `repairProviderIdOf(id)`: the credential repair card of a failed run. The specs are the repair actions, the card actions are the specs plus Retry (and Update key when no account can be repaired), and the targets are the main thread and sub-agents to retry.
- `EKeyDialogMode`, `providerKeyReady`, `providerKeyResult`: API-key form validation and trimmed save values.
- `createProviderSignIn`, `EProviderSignInState`, `EBrowserSignInResult`, `pollSignInUntilSettled`: the `ProviderSignInControl` state machine, with surface-supplied API, opener and clock ports. It runs the optional `browser` port first. When that port is absent or answers `EBrowserSignInResult.Fallback`, it runs the paste-code or device-code flow.
- `providerUsageWindowsOf`, `providerUsageAgeOf`: plan usage meter values and stale-read text.
- `classifierSettingsFrom`, `classifierChanges`, `classifierModelItems`, `classifierAvailabilityIn`, `classifierStatusOf`, `classifierSuggestionOf`, `classifierFeaturesOf`, `classifierTestLineOf`: classifier drafts, availability, suggestions and status text. A `ClassifierTestLine` is the line a test of a classifier model gives.

- `classifierModelOf(stored)` returns `undefined` for an empty value. `providerIdOf(provider)` throws for an unknown ID.
  `classifierPlanOnlyText({ providerLabel })` asks an OpenAI plan user for an API key.

### Access grants, secrets and file mounts

- `accessFileEditorOf`, `loadAccessFileEditor`, `accessFileEditorDirty` and `clearAccessFileEditor`: keep file editing separate from its reveal preview, preserve unsaved contents or mode changes until confirmed, and clear plaintext when editing ends.
- `accessGrantNameValid`, `accessGrantDraftValid`, `secretNameInvalid` and `secretDraftValid`: shared grant and secret form predicates. An `AccessGrantDraft` holds the id, name and instruction of one grant. The draft also checks `ACCESS_GRANT_NAME_MAX` and `ACCESS_GRANT_INSTRUCTION_MAX`.
- `beginRevealRequest`, `cancelRevealRequest`, `revealRequestPending` and `acceptRevealRequest`: the reveal request state machine. Cancelled or superseded results cannot be accepted.
- `accessFileValidation`, `AccessFileDraft`, `EditingFile`: shared file draft validation and save payload, including scope path rules, byte limit and permissions.
- `parseFileMode`, `formatFileMode`, `DEFAULT_MODE_TEXT`, `pickerChoices`, `TreeEntry`: octal mode labels and ranked repository path suggestions.

- `createAccessMemberApi({ api, scope })`: use `EAccessScope` to select the owner and `EAccessMemberKind` to distinguish secrets from files.
- `scopeKeyOf`, `moveTargetsOf`, `grantMoveBranchesOf`, `deleteGrantDescription`: grant identity, move destinations and delete confirmation copy.
- `accessGrantSaveOf`, `accessGrantMatchesQuery`, `accessGrantSummary`: grant save payloads, case-insensitive search and member count labels.
- `SECRET_NAME`, `parseEnvLines`, `SecretPair`: secret name validation and .env bulk parsing, with invalid line numbers.
- `accessScopeOfParams`, `accessParamsOfScope`: round-trip scope through settings routes.

### Read an account and its signed-in devices

- `createAuthAccountApi({ baseUrl, token, fetchFn })`: an `IAuthAccountApi` for the better-auth REST calls a surface makes
  with a bearer token: the current session, the name, the sessions, the sign-in methods, the unlink,
  the revoke of one session or of all other sessions, and the reset-link request. `AuthAccountError`
  carries the status and the code.
- Use `sessionSchema` for a device row and `accountSchema` for a linked account.
  `currentSessionSchema` accepts a missing session or user.
  Use `SETUP_LINK_SENT`, `GOOGLE_UNLINKED` and `PASSWORD_REMOVED` after the corresponding sign-in method changes.
- `relativeTime({ from, now })`, `shortDate(iso)`, `monthYear(iso)`: elapsed and calendar labels.
- `deviceNameOf(userAgent)`, `deviceKindOf(userAgent)`, `toDevice(args)`, `signedInDevicesOf(args)`
  and `EDeviceKind`: one session row as an `ISignedInDevice`, its device name and kind, and the current device first.
- `signInMethodsOf(accounts)`, `signInMethodRowsOf({ methods, busy })`, `ESignInMethodAction` and
  `ESignInMethodProvider`: which methods a user has, and the two rows a settings page shows.
- `linkReturnOf(params)`, `ELinkReturnKind`: the outcome a Google link came back with.
- `googleLinkMessageOf(outcome)`, `googleReauthCallbackPath(args)`, `confirmationMethodsOf(methods)` and `GoogleReauthBegin`: the shared browser-return copy, forced Google handoff callback and available confirmation methods.
- `revealWithTemporarySession(args)`: reveal only while a request is pending and always revoke the temporary password or Google session, including failures and cancelled requests.
- `createRevealConfirmation(deps)`, `RevealConfirmation`, `ERevealConfirmationStage`, `RevealConfirmationState`, `RevealConfirmationDeps`, `identityCodeOf` and `identityCodeComplete`: the reveal controller a surface drives. Pass `refusalCodeOf(error)` to read the API refusal code of an error, not its message. The controller reveals first, asks the server for confirmation methods when that code is `REAUTH_REQUIRED_CODE` of `@dltech/atlas-wire/web`, sends a code, confirms with a password or a code, retries the original reveal, and drops results that a cancel superseded. It proves the current session in place, with no temporary password or Google session.
- `createIdentityConfirmationApi({ api })`, `EIdentityConfirmationMethod`, `IdentityConfirmationMethods`, `IdentityConfirmationInput` and `IdentityConfirmationTransport`: the confirmation choices the server allows, a code sent to the account email, and the password or code that proves the current session, through a surface-supplied transport. It confirms without signing in again or replacing the session.
- `unlinkRefusalOf(args)`, `SESSION_NOT_FRESH`, `UNREACHABLE`: the refusals a settings page names.

### Read MCP and GitHub settings

- `McpScope`, `mcpServersInputOf(scope)`, `mcpServerPutInputOf({ scope, draft })` and
  `mcpOauthScreenOfScope(scope)`: the layer an MCP page reads and writes, and the screen its sign-in
  returns to, at user, project or group scope. A project or group `McpScope` names its owner as `id`.
- `mcpMoveBranchesOf({ scope, groups, projects })`, `McpMoveBranch`, `McpMoveTarget` and
  `mcpServerMoveInputOf({ name, scope, target })`: the scopes a server can move to and the payload of
  `mcpServers.move`, which keeps the server's sign-in.
- `McpOauthScope`, `mcpOauthServersInputOf(scope)` and `mcpOauthScreenOf(scope)`: the same for the sign-in
  calls. A project or group `McpOauthScope` names its owner as `projectId` or `groupId`.
- `transportKindOf(value)` defaults to stdio unless the value names HTTP.
- `rowOfServer`, `targetOf`, `transportOfDraft`, `upsertOfDraft`, `upsertOfServerDraft`,
  `upsertOfToggle`, `serverIdOf`, `mcpDraftIsValid`: the `McpRow` server row and the payload a settings form
  writes. `splitCommandLine`, `joinCommandLine` and `parseKeyValueLines` are the command and
  key-value text a form reads.
- `EMcpAuthState`, `authStateOf`, `cloudServerOf`,
  `mcpServerLabelOf`, `mcpResultMessageOf`, `mcpSignInResultOf`, `unreachableSignInResult`: what a
  server row says about its grant, and the message a browser return shows. `relativeTimeOf({ iso,
  now })` is the relative time a row prints.
- `githubFailureOf`, `githubCapabilitiesOf`, `githubLoginOf`, `GITHUB_REPO_SCOPE` and `GITHUB_ORG_SCOPE`:
  the message for a GitHub poll result that did not connect, the connected login, and what a connection grants.

### Edit a project or a group

- `ProjectDraft`, `emptyProjectDraft()`, `projectNameOf`, `projectNameErrorOf`, `canCreateProject`,
  `nextProjectStep`, `projectSaveBodyOf`, `projectSecretsErrorOf` and `submitProject`: the New project
  flow's draft, steps, validation and the create-then-save-secrets submission that a retry resumes. A
  `ProjectDraftPatch` applies one field change to the draft.
- `previousProjectStep` and `projectStepPosition` follow `ENewProjectStep`. `EProjectSource.NoRepo` skips the repository step.
  `canContinueFromRepository(draft)` requires a selection. `draftRepositoryPatchOf(repo)` clears the branch.
- `draftRepoOf(draft)` returns `null` without a repository. `draftAdditionalReposOf(draft)` ignores blank rows and returns `null` for invalid or duplicate names, even across owners.
  Show `BAD_ADDITIONAL_REPOS_MESSAGE` for that error. Use `SECRET_NAME_FORMAT_MESSAGE` for an invalid secret name.
- `visibleProjectNameError({ error, touched })` hides an empty name error until the first edit.
  Index `PROJECT_NAME_ERROR_MESSAGES` by `EProjectNameError` for the message.
- `projectPictureUrlOf({ photoUrl, repo, pixels })` from `/session` returns the custom project photo, or the GitHub avatar of the repo owner without one. It returns `null` when there is no picture. Use `projectInitialOf(name)` for an uppercase initial instead.

- `overviewDraftOf(project)`, `overviewSaveBodyOf({ project, draft })`, `overviewDraftsEqual`,
  `overviewDraftIsValid`, `identityOf(project)`: the project overview draft and its save body.
- `additionalRepositoryProblem({ value })`, `canAddAdditionalRepository`,
  `addAdditionalRepository`, `editAdditionalRepository`, `removeAdditionalRepository`: the
  additional-repositories list, capped at the wire limit.
- `groupNameProblem({ name })`, `groupMembersOf`, `groupCandidatesOf`, `groupMemberSummaryOf`,
  `GROUP_DESCRIPTION`, `GROUP_DELETE_DESCRIPTION`: a group's name rule and its membership.
- `SANDBOX_SETTING_KEYS`, `inheritedSandboxOf`, `ownValuesOf`, `sandboxOfValues`,
  `sizeSettingValuesOf`, `diskSettingValuesOf`: a sandbox's own and inherited size and disk.
  `savedSizeValueOf`, `sizeValueToSave`, `savedDiskValueOf`, `diskValueToSave`,
  `sandboxSizeOptionsOf`, `sandboxDiskOptionsOf`: its selections and the options including the
  account default. `DEFAULT_SANDBOX_SIZE`, `defaultDiskGbOf`, `sizeKeyOf`, `INHERIT_VALUE`.
  `SANDBOX_SIZE_TITLE`, `SANDBOX_SIZE_DESCRIPTION`, `SANDBOX_DISK_TITLE` and `SANDBOX_DISK_DESCRIPTION` give the "Size" and "Disk" headings and their copy.
- `sizeSettingChangesOf(size)` returns raw CPU and memory values. Pass `null` to clear both overrides.
  `SANDBOX_DISK_OPTIONS` lists the disk choices without the inherited option.
- `prCommentEditorsOf(values)`, `prCommentEditorChanges({ draft })`, `MUTED_EDITORS_KEY`,
  `URGENT_EDITORS_KEY`, `settingChangeOf`: the muted and urgent pull-request comment editors.

### Order projects and count their unread sessions

- `unreadCountsByProject({ sessions, isUnread, isWaitingForOperator })`: a `Map` from a `ProjectUnreadRow`'s project id,
  or `null` for no project, to the number of rows that `isUnread` accepts. An archived row never
  counts. A nested teammate counts only while `isWaitingForOperator` accepts it, and then under
  the project of its root spawner, the same nesting as `nestPeers`. Each surface passes its own
  predicates, so the web can skip the active row.
- `moveProjectId({ ids, projectId, beforeProjectId })`: the order after `projects.move`, for an
  optimistic update. `@dltech/atlas-core` owns it, and `/stream` re-exports it.
- `sidebarGroupsOf({ projects, sessions })`: one `{ project, sessions }` group per project, the
  no-project group first and then the supplied project order, empty groups included. A session
  whose non-null project is unknown is skipped. Rows sort by creation ascending, with an invalid
  timestamp as `0`, and `nestPeers` nests each teammate under its spawner. It returns active and
  archived roots together; partition them with `peerBucketOf`. `NO_PROJECT_KEY` and
  `NO_PROJECT_NAME` are the no-project group's key and label.
- `sortSidebarSessions({ sessions, threadOf })`: a sorted copy of the rows, the rows carrying
  legacy pinned metadata first, then creation ascending. `threadOf` gives a row's `createdAt` and
  optional `pinnedAt`.
- `sidebarProjectMove({ ids, projectId, to })`: the `{ projectId, beforeProjectId }` a drag of
  `projectId` into the slot at `to` produces, or `null` when the project is gone or nothing moves. `reorderedProjects({ projects, move })`
  applies such a move to any `{ id }` projects and keeps every field.
- `ESidebarDensity`, `sidebarDensityOf(stored)`, `SIDEBAR_DENSITY_CHOICES` and
  `SIDEBAR_DENSITY_TITLE`: the session row density of the sidebar view options. Comfortable shows
  two lines per row and Compact one. `sidebarDensityOf` reads a stored value and falls back to
  Comfortable. Each surface stores the choice on its own device.
- `createProjectMoveGate()`: the `ProjectMoveGate` that holds the move-in-flight rule every surface shares. `startMove()` counts a
  move that is under way, `requestRefresh()` answers whether to read the projects at once or hold
  until the last move settles, `settleMove()` closes one move and answers `true` when a held read
  is now due, and `isMoving()` reports an unsettled move.

### Keep the log and the view

- `memorySessionLog()`, `browserSessionLog(eventSchema)`, `createIndexedDbSessionLog(args)`: the
  `SessionLog` implementations. `defaultIndexedDbFactory()` returns `undefined` without IndexedDB. The browser then uses an empty log.
  IndexedDB reuses one connection and requests persistent storage. Open, read and write failures reject the operation.
- `createSqliteSessionLog({ db, createStoreId, eventSchema? })` uses a `SqliteExecutor`. Supply a UUID generator for `createStoreId`.
  Call `prepare()` once before the first read or write. It creates the tables, and it clears them when
  `SESSION_LOG_STRUCTURE_VERSION` changes.
  The optional `SessionLog.storeId()` gives the follow request its `cacheStore`. A new store gets a new ID after eviction.
  The connection waits at most 250 ms for the ID and omits it if unavailable.
- `restoredWindowResultOf` distinguishes an empty or unusable cache from a failed read. A successful restore includes `completeFrom`.
  The writer retries a failed write once. A second failure stops writes for that follower, even after a reopen from memory.
  A new follower starts without this `degraded` flag.
- `gcSessionLog({ log, sessions, now? })` reconciles `SessionArchiveState` rows with the local cache and ignores storage errors. `now` defaults to `Date.now()` in milliseconds. IndexedDB and SQLite implement `SessionLog.collectArchived({ sessions, now })` to keep a cached log for 24 hours after the first archive observation. Later updates can expire it even if the list omits it. Seeing it active cancels expiry. For logs without this method, `sessionLogDeletionsOf({ cached, sessions })` selects only explicitly archived sessions for immediate removal.
- `threadSessionLog({ log, threadId })` keeps one sub-agent thread in the device log of its session, under its own key. Pass it as `log` when you follow that `threadId`. Its `clear()` and `deleteSession(sessionId)` reach only that thread. `gcSessionLog` on the device log removes the thread with its archived session.
- `pluginViewOf({ views, name, schema })` returns `undefined` for an absent view and throws for an invalid one.
- Catch-up pages stay off the rendered snapshot until live, with a five-second safety flush. Restored windows and tail bases render at once.
- Live messages notify the snapshot's listeners at most once every `COALESCE_FLUSH_MS` (50 ms), so a burst such as a 256-frame shell replay renders once. A reader that calls `getSnapshot` still sees the newest state.
- `sessionSyncStatusOf({ snapshot, catchUpReady })` gives the status line and its catch-up spinner flag. Surfaces wait `CATCH_UP_STATUS_DELAY_MS` (400 ms) before setting `catchUpReady`; reconnecting, offline, stream errors and session failures show at once.
- `SessionWindow`, `applyPage`, `applyPageOutcome`, `withOlderEvents`, `OLDER_PAGE`: the paged window. Its `events` are the transcript, every row that survives a rewind with the summary markers in their places, and no render cap; `agentEvents` is the same window as the agent reads it. A page only re-runs the filters over earlier events when visibility changed.
- `transcriptEventsOf(events, pluginTypes?)`: the record events as the `Event` list that `deriveTranscript` reads. It carries each sandbox wake as a `sandbox-wake` event. It carries a plugin event only when its type is in `pluginTypes`. The same log and `pluginTypes` set return the same list. When the log grows, it preserves earlier event objects for caches such as `createTranscriptFold`.
- `transcriptEventsOf` finds the last `turn-started` in the log. It drops earlier `run-failed` and `turn-failed` events only for that turn's thread.
- `isSessionWorking(status)`, `isTurnRunning(status)`, `isWakingSandbox(status)`, `isSessionFailed(status)`, `workHintOf({ status, now? })`, `sandboxWaitLabelOf({ since?, now? })`, `sessionStateLineOf(snapshot)`, `canReconnectOf(snapshot)`: the work state of a session, the line that names a wait, failure or lost connection, and whether a reconnect can start. A sandbox wake has no work hint or status line. A first start counts the wait from `since` to `now`.
- `applyOverlayMessage`, `closeOverlay`, `closeOverlayForEvents`, `EMPTY_OVERLAY_STATE`: the live
  step overlay. `overlaySignalsOf` and `overlayRewrote` take an `OverlaySignalSource` and give its step signals, append or rewrite. A tool-input block
  (`EStreamBlockKind.ToolInput`, named by `tool`) becomes a live call whose partial input fills in,
  or `tool-input-start` and `tool-input-delta` signals.
- `derivedViewOf`, `deriveViewOf`, `deriveStatusOf`, `frameFactsOf`: the view of a followed session.
  `sessionDisplayOf({ state, power })`, `isSessionUnreadOf`, `startFailureOf`: the status, the unread
  mark, and the start failure as a `StartFailureView`. `sessionDisplayOf` reads the pod's `power.phase` as the one pod state.
  For an `Idle` or `WaitingForBackground` session, `starting` starts the row, and `asleep` and `stopping` park it.
  `failed` is `ESessionDisplay.PodFailed` unless a turn, command or setup still runs. A session with no
  status has no display;
  `blockingCommandOf`, `elapsedClockOf`: the command that holds the next turn, as a `BlockingCommand`, and its clock.
  `blockingCopyOf(name)` returns the `BlockingCopy` of the command label and queue text, or `undefined` for other commands.
  Use `BLOCKING_SEND_NOTE` beside the composer.
  `requestedCommandOf`, `acceptedCommandOf`, `failedCommandOf`, `requestedCommandDone` and
  `shownBlockingOf` show a blocking command from the moment the operator requests it, before the
  server lists it. The surface keeps the `RequestedCommand` between these calls.

### Read the pod channel

- `EConnectionView`, `ConnectionView`: the state and detail of the pod link. `wakesOnSend(state)` says that a send wakes the sandbox. `isTransitioning(state)` says that a spinner shows.
- `ChannelSignal`, `StepSignal`, `TurnOutcome`, `ETurnStatus`: the signals and a turn's outcome, with `StepId` as a step's id and `DeltaChannel` as the thread channel a pod publishes to and a surface subscribes to.
  `toStepId(value)` rejects an empty ID. `EStepEnd` describes the step, not the turn. `Unsubscribe` closes a subscription, and `RetryWaitingSignal` is the `retry-waiting` notice with its attempt, limit, delay and reason.

### Read a tool call

- `classify({ call, cwd })`: the `Classification` of one tool call. It gives the `EToolClass`, the
  `EGather` clause the call joins, the `line` a row shows, the `alone` label for a row with no
  column beside it, the `note` and `metric` measure, the `EDetail` renderer and the `failed` flag.
  An MCP call also gives `mcp`: the `server` and `tool` as shown, and the `key` the roster uses.
- `editBodyOf(call)`, `EEditBody`, `EditBody`: what a write or edit row shows. `Diff` carries the added and removed counts and the hunks with unchanged context collapsed to three lines; `Content` carries the first 20 lines a settled call dictated, or the last 20 while it is still arriving, with the line the text starts at and the total.
- `segmentsOf({ calls, cwd })`, `sentenceOf(reads)`, `measureOfSentence(reads)`, `runLabel(calls)`:
  the rows of a run of calls, the sentence its gathered calls make, the total that sentence adds up,
  and the label of its first row, or `WORKING` while no call settled. Each call is classified in the
  directory it carries, and `cwd` is the fallback for a call that has none. `CLAUSES`, `Read` and
  `Segment` are the words and types.
- `browserGroupsOf(calls, { active? })`, `browserSegmentsOf(calls, { active? })`, `isBrowserCall(call)`,
  `BrowserGroup`, `BrowserActionRow`, `BrowserSegment`: the browser work of a run as same-tab cards.
  Each adjacent stretch of `browser` calls on one tab is one group, keyed by its first call and named
  for its tab's host, with one row per call. `browserSegmentsOf` returns those cards in the order they
  happened beside the ordinary calls, so a renderer draws every browser call exactly once. Calls on
  the Mac and calls in the sandbox browser never share a card. A sandbox card is titled
  `Sandbox · <host>`, or `Sandbox browser` without a host, and an `open` that went to the sandbox
  because the Mac was away says so in its row. A call is `running` only when its `liveOutput` carries
  a confirmation for it (an activity from the Mac, or the sandbox start marker); pass `active: false`
  when the turn is no longer live so a call that never settled reads as unfinished rather than
  waiting, and no spinner outlives it. Labels and titles never carry typed text, a query string or
  page contents.
- `mcpToolOf(name)`, `toolLabelOf(tool)`, `McpTool`: the server and tool in a
  `mcp__<server>__<tool>` name, and a tool name as a sentence.
- `openTaskCallIdsOf(tasks)`, `isOpenTaskCall`, `McpTaskCall`, `MCP_TASK_RUNNING_NOTE`: the call ids
  of the open MCP tasks as one set, held between frames whose tasks are the same, whether a call is
  one of them, and the words its row shows in the elapsed slot: `Running on the server`.
- `imageOf(call)`, `imageSummary({ call, cwd })`, `humanBytes(byteLength)`, `ReadImage`: the picture
  a call read, its one-line summary and a byte count. `isMemoryTool(name)` says whether a call is a
  memory tool.
- `inputOf(call)`, `outputOf(call)`, `str(value)`, `num(value)`, `strings(value)`, `records(value)`:
  one part of a call's input or output. `detailOf(call)`, `commandLines(call)`, `commandLabel(call)`,
  `targetOf({ call, cwd })`, `writtenContentOf(call)`, `dictatedContentOf(call)`, `diffOf(call)`,
  `diffStatOf(call)`, `reasonOf(call)`, `relativise(path, cwd)`, `hostOf(url)`: the text that a row
  shows for the call.
- `toolViewOf({ call, cwd?, openTaskCallIds? })`, `ToolView`: one call as the shared view row, with its kind, class, tone, target, measure, detail, approval and elapsed time. A call whose id is in `openTaskCallIds` carries `serverTask: true`, and `cloudElapsedOf` gives it `MCP_TASK_RUNNING_NOTE`. `cloudTextOf(view)`, `cloudNoteOf(measure)` and `cloudElapsedOf(view)` give its Cloud wording, and `cloudImageReasonOf(image)` the reason an image was not sent. For a group of views, `cloudSentenceOf(views)` gives the sentence. `cloudMeasureOf(views)` gives the totals to append to it, with a leading `, `.

### Build the transcript

- `eventsFromWire(wire)` skips boot steps and unreadable rows, then sorts events by sequence. `unreadableWireCount(wire)` excludes boot steps.
- Use one `createTranscriptFold()` (`TranscriptFold`) per thread view. It returns the same rows as `durableEntries` and reuses entries for unchanged inputs.
  Pass the same event objects each time. `transcriptEventsOf` preserves them.
- `messageTimeOf({ at, now })` returns `undefined` for an absent or invalid date. `EAuthor` distinguishes the operator from the model.

- `deriveTranscript(args)`, `assembleTranscript(args)`, `durableEntries(args)`, `TranscriptEntry`,
  `TranscriptModel`, `EEntryKind`: the transcript rows, the model they build and the durable rows of a thread; `pluginEntries` adds a plugin's rows, one `TranscriptEntryFold` per plugin. `deriveTranscript` folds the log's directory and passes it as `directory`, which places a
  call still arriving in the project directory; without it, the last durable call's directory is the
  fallback. `withSummaryBoundaries(events)`: the events with a boundary added where the range of each summary ends, and the ids of the summaries written below their boundary (`moved`), which draw as a `SummaryWritten` line.
  Pass `working` to `assembleTranscript` for the turn's live state: adjacent `browser` runs on one tab merge across the
  durable/live seam, and a run whose call never settled is marked `interrupted` once the turn is not
  streaming, which is what stops its card spinning at rest.
- `turnsBySeq(args)`, `settledAtOf(entries)`, `turnEndedEntry(turn)`: the turn rows and the settled
  time. `turnStartedAtOf({ events, status? })`: the open turn's start, or a queued session's `since`. `TurnSpend`, `totalSpend`, `SpendTotals` and `NOTHING_SPENT`: what a turn spent.
- `ECallState`, `ECallKind`, `callKindOf(name)`, `ToolCall`, `ToolRun`, `attachmentsOf`,
  `settled(call)`: the tool runs, their attachments, and whether a call has finished. A `ToolCall`
  carries `cwd`, the project directory the agent stood in
  when it made the call (`''` when the log never says), so `targetOf({ call, cwd: call.cwd ?? '' })`
  reads as a path relative to the project. `agentsOf(args)`, `agentOf(args)`, `agentLabelOf(agent)`: a
  sub-agent's type, intent, state and `model`, which follows `agent-model-set`.
- `OperatorSaidEntry`, `PrEventEntry`, `McpTaskEndedEntry`, `OperatorRequestEntry`, `OperatorRequestState`, `SignInEntry`,
  `SystemContextEntry`, `SystemContextItem`, `ServiceEndedEntry`, `SandboxWakeEntry`: the row types a surface
  reads for an operator message, a pull request event, an MCP task ending, an operator request, a sign-in, the system context,
  an ended service and a sandbox wake.
- `HistoryCompactedEntry` carries `automatic: true` when Atlas wrote the summary by itself.
- `mcpTaskEndedLine(ending)`, `mcpTaskEndingToneOf(outcome)`, `mcpTaskEndingFailed(outcome)`,
  `mcpTaskEndingOpens(text)`, `EMcpTaskEndingTone`, `McpTaskEnding`: the shared wording and tone of the
  `mcp-task-ended` line. An outcome this client does not know reads as `unknown`, with the `attention` tone.
  Only the `failed` outcome counts as a failure. The entry carries `output` (the server's `text`) and
  `opens`, true only when that text is not blank.
- `entryNoticeOf(entry)`, `EntryNotice`, `ENoticeTone`, `noticeToneOfFailed(failed)`: the title, body and tone of a
  notice row, the same words on web and mobile. It returns `null` for an entry that is not a notice, and for the kinds
  a surface words itself: a sandbox wake, a sub-agent ending or report, a recap and an operator request.
- `spawnItemsOf({ events, lifecycle?, inbox? })`, `claimSpawn({ call, pool })`, `withInserted({ items, inserted })`,
  `spanMsOf(args)`, `spawnRunning(item)`, `spawnElapsedOf({ item, now })`, `spawnTitleOf({ item })`,
  `SPAWN_TOOL`, `SpawnItem`: the sub-agent spawns a thread's events record with their status, result
  and files, the `agent_spawn` call each one claims, the insert of unclaimed spawns and reports by
  time, and the card's running state, elapsed clock and title. A `SpawnItem` carries the `model`
  (an `AgentModel`) its spawn or its latest `agent-model-set` recorded, when there is one, and the `group` (the spawn step's
  first tool call ID) when available. A held ending sets the member's final status and `endedAt` immediately.
  `SpawnItem.files` updates from `agent-files-changed` while the sub-agent runs. The ending supplies the final counts.
  Use `lifecycle` to supply events that compaction hid from the window.
  Use `inbox` (a `SessionInbox`: the snapshot's `pending` and raw `events`) to settle a member as soon as it ends. An ending waits in the inbox until the parent's next step, and until then the item has its final status and a `queuedInboxId`. The run's `WorkSpan` closes when the member ended, not when the parent read it.
- `cardedInboxIdsOf({ agents, shells })`: the inbox ids of the queued endings that the docked card already shows. Hide those queued rows. An ending with no loaded card keeps its queued row.
  `SpawnItem.spans` holds one `WorkSpan` (`{ startedAt, endedAt? }`) per run: the spawn opens the first, an ending closes it, and a restart after an ending (a reused sub-agent) opens the next. A restart without an ending, such as a host resume, keeps the open run. `spawnElapsedOf` sums the runs, so the clock leaves out the time a reused sub-agent sat idle.
- `spawnSpansOf(item)`, `workRunStartOf({ spans, at })`: the runs of a spawn, and the start of the run that a report at `at` belongs to.
  For an item without `spans`, `spawnSpansOf` returns one span from `at` to `endedAt`.
- `spawnToneOf(status)`, `ESpawnTone`, `spawnModelOf(item)`, `SpawnModel`, `spawnDetailOf(item)`,
  `SpawnDetail`, `ESpawnDetailTone`, `spawnRunsOf(args)`, `SpawnRun`, `ESpawnRunKind`,
  `spawnGroupSummaryOf(args)`, `SpawnGroupSummary`: the sub-agent rows every
  surface shares. The model gives the provider ID, model ID and label without the `Claude ` prefix.
  The detail shows the first nonempty report line. A live member without a report uses the brief. A failed member shows the error.
- A single spawn also forms a group. Consecutive spawns share a group, also when separate steps spawned them.
  The summary counts each tone and measures the time at least one member worked, to now while one runs. Idle gaps between runs are not counted.
- `shellCardsOf({ events, pending? })`, `ShellCards`, `ShellCardItem`, `EShellTone`, `NO_SHELL_CARDS`: the
  background shells that draw in the card. It walks the depth-0 events' shell lifecycles, so a
  shell with no ending is `docked` and ticking, including a shell waiting for input; a lost shell
  that the sandbox dropped without an ending stays docked too. Only a shell that failed is
  `landed`, at its ending event's id, where the surface replaces that ending's notice row with the
  card. A shell that finished cleanly is in neither list: it is an ordinary command, so its ending
  folds into the work summary and it is not counted in the card. Services and foreground bash calls
  leave both lists. Each shell keeps its own position in the expanded transcript. With `pending`, a shell
  whose ending waits in the inbox stays docked with its final tone and a `queuedInboxId`.
- `cardSummaryOf({ members, now })`, `CardMember`, `ECardMemberKind`, `agentMembersOf(items)`,
  `shellMembersOf(items)`, `cardMemberRunning(member)`, `cardMemberFailed(member)`, `CardSummary`:
  one header for sub-agents, shells or both. One member uses its intent or shell description, with the agent type or command as fallback.
  Multiple members show counts by kind, such as `2 sub-agents, 1 shell`. The card shows failure only after all members stop.
  `stopped` is true only when every member was stopped.
  `spanMs` is the time at least one member worked, as in `spawnGroupSummaryOf`.
- `backgroundRunsOf({ rows, kindOf, running })` returns `BackgroundRun` groups. Use `EBackgroundRow` to classify the rows and `turnAnswerIdsOf(events)` to identify final replies. The transcript keeps the order of the timeline: a finished sub-agent or shell card, a report and every other boundary is its own run at the point where it happened, so the agent's next output follows it. Classify a settled row that may outlive the reply, such as a clean shell ending, as `EBackgroundRow.Settled`: it joins the run of the reply it follows, and that run folds to hide it. Each group keeps the original `rows` for expansion. A settled row after a boundary belongs to the run that follows.
- `spawnDockOf({ items })`, `spawnLanded(item)`, `SpawnDock`, `spawnCapOf(args)`, `SPAWN_TILE_CAP`, `SPAWN_LIST_CAP`: the sub-agent dock. Pass the items from `spawnItemsOf`. `docked` keeps active members and members whose ending the parent has not read yet, oldest first. `landedIds` includes the finished members whose ending is in the transcript, even before a group wakes the parent.
  Neither list includes teammates. Both caps default to five. `spawnCapOf` keeps every active member and the first `shown` settled members.
- `redundantEndingIds(events)` identifies nonfailed endings that repeat a report from the same agent. A held fleet member's ending stays where it was recorded, so its card lands when the member finishes.
- `noticeEntriesOf(event)` preserves `agentType` for reports and endings. An `AgentEnded` row can also show changed files and line counts.
  Use `agentMessageCaption`, `agentEndedLine` and `serviceEndedLine` for notice text. `agentEndingFailed` flags blocked and failed members.
- Use `shellEndedLine`, `shellAwaitingInputLine` and `shellMatchedNoticeLine` for shell notices.
  `shellEndingFailed` includes timeouts, lost contact, output overflow, memory exhaustion and nonzero exits.
- `thinkingVisibilityOf` defaults to `EThinkingVisibility.Keep` (`SHIPPED_THINKING`). Use `foldThoughts` and `toolsAboveThoughts` to group thoughts with tools.
- `sandboxWakeEntryOf`, `carriedWakeOf`, `SANDBOX_WAKE_EVENT_TYPE`: convert between the `SandboxWake` event and its row.
  `wakeLabelOf` adds the sleep duration after at least six hours. A shorter sleep keeps `Waking sandbox…`.
  Use `wakeDurationOf`, `wakingLabelOf`, `wakeElapsedLabelOf` and `wakeEntryLabelOf` to update the elapsed time.
- `workCallOf({ call, cwd })` classifies a `WorkCall` by `EWorkAction`. The call's directory takes precedence over `cwd`.
  `workSummaryOf(steps)` reads `WorkStep` items by `EWorkStep`. The `WorkSegmentSummary` names at most two action groups in order of first use.
  Edits and commands have priority, then reads, searches, web, browser and other tools. The remaining count includes each omitted call.
- Reads and edits count distinct paths and each call without a path. Thoughts alone give `Thought`.
  `live` names the last open call that does not wait for an earlier call, or a live thought. Pass the count of failed calls, including commands with nonzero exits, to `failuresLabelOf`.
- `podStartFactsOf(status)` preserves `agent37Status`, as a `PodStartFacts`. `wakeRowViewOf({ entry, latest, pod, now })` supplies the `EWakeRowTone` and `EWakeRowAction`.
  Only a live failure changes the latest open row to `POD_START_FAILED_TITLE`. A timer never fails it.
  `podStartFailedBodyOf(reason)` includes `POD_FILES_SAFE`. Setup and other generic failures use the recorded reason.
- `sandboxNoticeOf` uses `ESandboxNoticeState` for container start and failure notices, and `TranscriptSandbox` is the sandbox state that `assembleTranscript` takes.
- A deadline means Atlas stopped its wait. It shows attention, not a provider error, with `POD_DEADLINE_NO_REASON` and `POD_DEADLINE_RETRY`.
  Only the latest failed row offers Retry, and not while the pod runs or starts.
- `podStartHintShowsOf(phase)` accepts both start and stop phases. `podStartHintOf({ pod, openWake, now })` needs an open wake and uses its `startedAt`.
  `podStartStatusLineOf({ pod, elapsedMs })` includes the provider note and adds `POD_START_SLOW_NOTE` at `POD_START_SLOW_AFTER_MS`.
  `WakeRowView.replacePod` enables replacement on a retryable failure or the latest slow wake.
- `sessionAttentionOf({ events, working })`: a `RunAttention` for the run failure of a session's latest run, with its `RunAttentionRemedy` list, or `null`. A new turn clears the previous failure even before it produces text.
- `runFailureViewOf({ attention, accountLabelOf, pending? })` builds a `RunFailureView` with its title, detail, metadata and ordered `RunFailureAction` labels. `runFailureActionsOf(args)` always includes Switch model but disables it during Retry. Only a sub-agent failure offers View agent.
- `isPendingRemedy` identifies Retry and Resume as `PendingRemedy` values. Use `PENDING_LABELS` for their progress labels. `attentionKeyOf(args)` combines the failure sequence and run ID. `activePendingOf(args)` ignores a `PendingAction` with another key. It also returns `null` for Resume once the session starts work.
- `latestRunFailure(events)` ignores a dismissed failure or one before a later operator or assistant message.
  `failureDismissedForTail(events)` also checks legacy failures. `persistedFailureOf(events)` reads the legacy message as a `StepFailure`.
  `runAttentionCopy` uses `INTERRUPTED_TITLE` for an interruption. `BUSY_REASON` explains an unavailable retry.
- `revealedText({ key, text, gate })`, `runAttentionOf(args)`, `plural(many, one, rest?)`,
  `formatElapsed(ms)`: the revealed text, where a `RevealGate` holds the revealed length, and the helpers that a surface also uses. `stabilisedEntries(args)`: an unchanged entry carried onto its previous identity, and `stabilisedBy(args)` for a row.
- `promptMarksOf(entries)`: a `PromptMark` for each operator message with text, its preview on one
  line. `railPositionsOf({ offsets, total })`, `railRowsOf({ positions, rows })`,
  `railFocusOf({ offsets, anchor, reach? })` and `steppedMarkKey({ marks, offsets, ends, anchor, step })`
  place the marks on a transcript rail and give the mark that an `EPromptStep` moves to.
- `entryKeyOf({ eventId, part })`, `eventIdOfEntryKey(key)`: the key of one part of an event's
  entries, and the event id back from a key.
- `backgroundFoldSpanOf({ body, answer, opening })` summarizes an ended run that absorbed a settled row. Pass only the ordinary turn parts in `body`, without the answer. This fold can span a single work part or a whole turn. A running run never folds; each of its rows renders in place.
- `turnFoldSpanOf({ parts, running, opening, closing })` returns a `TurnFoldSpan` or `null`. Supply `TurnPart` items by `ETurnPart`.
  A fold requires work and at least two parts to hide. Active turns, unsettled calls and incomplete messages prevent a fold.
  A normal end leaves the final reply visible. A turn without a reply can fold after stopped work, a steer or a request.
- `ETurnClosing` determines `bodyLength`: a steer, a request or a final stopped work item puts the whole turn in the body.
  `shownWhenFolded` keeps retained replies visible. `keptCalls` identifies failures to show separately.
  `ETurnOpening` distinguishes new work from a continuation unless the turn stopped. Use `turnFoldLabelText({ label, duration })` with the `ETurnFoldLabel`.
- `retainedReplyIndexes({ body, closing, answer, stopped })` keeps the last message before a request if only work follows it.
  A steer also requires at least 120 characters after trim and a negative `isShortInterimNarration` test.
  A short final answer (`isThinReply`) can preserve a substantial earlier reply with only minor work after it.
- `keptCallsOf(body)`: the failed `FoldCall`s of a body that no later call of the same name
  recovered, as `KeptCall` part and call indices.
- `editStatOf(call)`: one file-changing `ToolCall` as an `EditStat` (`path`, `added`, `removed`), or
  null. `filesChangedOf(edits)`: the `FilesChanged` summary (`count`, `added`, `removed`) of a turn's
  edits. `isUnsettledCall(call)`: a call that is still pending or awaits approval.

### Show live steps

- `stepsOfSignals(signals)` builds `InFlightStep` rows. `stepKeyed(signal)` excludes tool output and turn activity.
  For incremental updates, pass an `emptyStep(stepId)` to `absorbChunk({ step, chunk, now? })`. Read the result with `settledStep(step)`.
- `overlayStepOf(open)` reads partial tool inputs from the overlay. `liveSteps({ steps, events })` drops steps that durable events supersede.
  `liveToolRuns({ calls, cwd })` groups adjacent calls at the same block position. `toolsRanEntry(run)` turns a run into a transcript row.
- `tailRunOfSteps({ steps, events })` selects the last block of the open step, as a `TailRun`. `runKey` combines the step, block kind and block ID.
  `attachedGate({ gate, tail })` resets the visible length when the key changes.
  Call `advancedGate({ gate, tail })` every `FRAME_MS` while `gateIsDraining({ gate, tail })` is true.

### Feed the chat transport

- `createSignalChatTransport({ now })`: returns a `SignalChatTransport` for the AI SDK.
  `absorb(signal)` adds a step signal to a stream and `dropAll()` closes every stream;
  `stepsOfMessages(messages)` gives the in-flight steps of an `AtlasStepMessage` list.
- `createStepChunker({ now })`: a `StepChunker`. `chunksOf(signal)` gives the AI SDK chunks of one step signal, and `reset()` forgets the open step.

### Read the crew

- `crewRowReading(row)`, `subagentReading(subagent)`, `subagentStateLabel(args)`,
  `subagentContextLabel(args)`: the state and the label of a sub-agent. `crewActivityOf(args)`,
  `shellBusyThreads(rosters)`, `lastVisitOf` and `recordDeparture`: the activity (`CrewActivity`) and
  the visits (`CrewVisits`). `CrewReadout` is the sub-agent state that the labels read.

- `isSubagentWorking(subagent)` includes blocked members and members with activity or `waitingOn`.
  `formatTokens(tokens)` abbreviates counts from 1,000. Start with `NO_VISITS` before the first departure.

### Rewind a session

- `seqByEventIdOf(events)`, `rewoundMessageOf(args)`, `rewindLanded(args)`, `rewindRefused(args)`,
  `rewindKillsOf(args)`, `mergedDraftOf(args)`: the picked message, its sequence, the draft ahead of the composer, and the shells and services still running that the rewind stops. `rewindPointsOf(events)` gives the ids of the messages a rewind can pick. It leaves out a message that a summary covers.
- `restorePlanOf(attachments)`, `requestRewind(args)`: the attachments back in their composer
  stores, and the queued command with its `ERewindScope`. `RewindApi`, `RewoundMessage`, `RestorePlan`, `RestoredMedia`,
  `RewindKillRow`: the types. `quickStopsOf(events)` folds the `QuickStopEvidence` for quick stops. `quickStopRestoresOf(args)`, `quickStopRestoresToApply(args)`: the composer text and attachments that a quick stop gives back, one `QuickStopRestore` for each rewind.

### Summarise a session

- `summarisePointsOf(events)`, `summariseCopyOf(pick)`, `requestSummarise(args)`: the messages a
  summary can reach up to, the confirm copy, and the queued command. `SummariseApi`,
  `SummariseCopy`: the types.

### Rename a session

- `renameSession({ api, sessionId, name })`: sends the `rename` control command with the trimmed
  name. It rejects a name that holds only whitespace, before it calls the API. The API enforces the
  name length. `RenameApi` is the command port, and `EMPTY_SESSION_NAME` is the refusal text.

### Resume a stopped turn

- `requestResume(args)`, `resumePendingOf(rows)`, `RESUME_COMMAND`: the queued `resume` command for a
  session or one sub-agent, and whether one is still queued. `ResumeApi`: the type.
- `STOPPED_LABEL`, `RESUME_LABEL`, `RESUMING_LABEL`: the words of the stopped line and its button.

### Message or stop a sub-agent

- `requestAgentSay(args)`, `requestAgentStop(args)`, `AGENT_COMMAND`: the queued `agent` command for one
  sub-agent. Pass the `clientId` of an optimistic send, and the sub-agent's log records the message
  under it. `AgentCommandApi`: the type.

### Start a session and upload a composer image

- `sha256Hex(bytes)`, `supportedMediaTypeOf(mediaType)`, `storeImage(args)` (optional `hashOf`
  without `crypto.subtle`): hash, type, presign-put-confirm. `messageInputOf(args)`,
  `postInputOf(args)`: draft and post input. Ports: `MediaUploadApi`, `PutImage`, `UploadHandle`.
- `EAttachmentStatus`, `HeldStatus`, `OCTET_STREAM`: the held attachment type. `planAttach({ files, held })`:
  `accepted` holds the files that fit the remaining count. `droppedOverflow` is a boolean, not a count. File size does not affect admission.
  `withProgress`, `withFailed`, `withoutAttachment`, `readyAttachments`, `isUploading`, `hasFailed`: the holder updates. `TOO_MANY_FILES`, `REMOVE_FAILED_FILES`, `uploadFailedNotice(name)`: the notices.
- `AttachmentTransfers`: per-composer `upload`, `cancel(id)` and `clear`. A retry with the same attachment ID resumes the multipart transfer while its signed link is valid.
- `MultipartUpload` (`new MultipartUpload({ reply, read, onProgress, fetchFn? })`): a file above the
  single-PUT cap, uploaded to the signed `/mpu` URL that the API returned. `reply` is
  `{ upload, uploadUrl, validUntil }`, `read({ start, end })` gives a `Blob` or `Uint8Array` for an
  exclusive range, and `onProgress(fraction)` reports committed bytes. `start()` returns an
  `UploadHandle` whose `done` settles and whose `abort()` stops the active fetch; a later `start()`
  on the same instance resumes from the parts it has kept. `expired` reports whether the signed
  link has passed. Parts transfer one at a time. Each request gets up to four attempts for network errors, unreadable replies, `408`, `429` or `5xx`.
  Backoff starts at 250 ms and doubles. Completion must name the signed pathname. `MultipartReply`,
  `MultipartRead`, `MultipartUploadArgs`: the types.
- `sessionCreateInputOf(args)`, `initialProjectIdOf(args)`: a new session's create input and project. A `preselected` of `NO_PROJECT_PRESELECTION` starts the session without a project. `sessionBootViewOf(args)` gives the sandbox start steps, `bootViewAt(args)` ticks a running start to `now`, and `BootView` types them.
- From `/session`, `orderedMcpTaskRows(tasks)` and `mcpTaskRowOf(task)` build one `McpTaskRow` per open MCP task, newest first. `server` is the display title, and `serverKey` is the raw name. `stopMcpTask({ api, sessionId, taskId })` sends the stop through an injected `McpTaskStopApi`. A `{ stopped: false }` answer means the task had already ended, so it is a success. `nextMcpTaskStop({ state, step })` holds the row's `EMcpTaskStop`: it stays `stopping` until the row leaves the view, and a failed call is `failed`. `mcpTaskStopViewOf(state)` gives the stop button as an `McpTaskStopView`.
- From `/session`, `mcpTaskLinkCardsOf(tasks)` builds one `McpTaskLinkCard` per page an MCP task asks the operator to open, and `mcpTaskLinkCardKeyOf(card)` names it. `mcpTaskLinkViewOf({ card, step })` gives the words of the card at an `EMcpTaskLinkStep`. `answerMcpTaskLink({ api, sessionId, card, action })` sends the answer through an injected `McpTaskLinkApi` and returns the next step.
- From `/session`, `archiveListRequestOf({ projectId, search, after, limit })` builds an `ArchiveListRequest` with `archivedOnly: true`. It trims `search` and omits a blank search, an empty project ID or a missing cursor.
- `archiveLastCursorOf(page)` returns the last row's `sessionId` and `createdAt` as an `ArchiveCursor`, or `undefined` for an empty page. `archiveNextCursorOf({ page, limit })` returns that cursor only if `archiveHasMoreOf({ count, limit })` is true: the page has at least `limit` rows.
- `archiveAppendPage({ items, page })` skips session IDs already in `items`. It returns the original list if no rows qualify.
- `composerSendStateOf`, `contextPercentOf`, `createDraftSync(args)`: send, context, draft write, as a `DraftSync` over a `DraftContent`.
- `queuedMessagesOf`, `queuedNoticesOf`, `stagedQueuedMessagesOf`, `optimisticPlacementOf(args)`: the queued rows. `ESendState` and `withSendState(args)` mark a staged message as sending or failed: it shows before its POST returns, reconciles by `clientId` with the durable rows, and a failed one moves to the queue. `WithdrawTarget`, `WithdrawIntent` (a target plus the request id it was minted for), `WithdrawSettlement`, `withdrawSettlementsOf(args)`, `withdrawRefusalNoticeOf(reason)`: the Edit or Remove of one queued row, settled by the durable `input-withdrawn` or `input-refused`. `requestWithdraw(args)`, `createWithdrawStore()`, `withdrawStore`: the withdraw request, through a `WithdrawApi` port, and the in-memory per-session intents that hide a row until the settlement for its target arrives; an answer that belongs to an older request for the same target leaves the newer intent held. `createStagedStore()` makes a `StagedStore`: the messages this client sent, per session, in memory. It holds the staged copies until they settle, the client IDs that a stop may give back, and the quick stops already handled. A client stages the first message of a new session on create, so a stop before the sandbox is up puts it back in the composer. `operatorSaidOf(said)`, `withdrawOwnedInboxIdsOf(args)`: the messages the operator owns, so the withdraw path alone restores the text and reports a refusal. `ToolPicture` and `firstPictureIn(args)` (in `transcript`) read the media ref a tool result carried.

- From `/stream`, `stagedOutcomesOf({ events, clientIds })` maps each known client ID to its latest `StagedOutcome` (`EStagedOutcome`). A `StagedInput` is a staged row with a `clientId` and an optional `sendState`. For a refusal, the outcome includes the `reason` and the original `text` if available.
  `stagedWithdrawOwnedIdsOf` matches the operator's inbox IDs to staged client IDs. `restorableStagedOf` excludes posted rows and `ALREADY_SENT_REASON`.
- `placementOf({ working })` chooses `EOutgoingPlacement.Queue` during work and the transcript otherwise.
  `stagedPlacementOf({ staged, events, working })` applies that choice only to pending rows.

### Sign in to Atlas Cloud

- `beginCloudLogin(args)`, `pollCloudLogin(args)`: the device-code ticket and the poll outcome.
  `CLOUD_CLIENT_ID`, `CloudLoginTicket`, `ECloudLoginPoll` and `CloudLoginOutcome` are the grant and its types. `DeviceLoginError` carries the HTTP `status`, `0` when the host is unreachable.
- `createPkcePair()`: resolves `{ verifier, challenge, state }` for an RFC 7636 sign-in. The verifier is
  32 random bytes and the challenge is its S256 hash. The state is 16 random bytes. All three are unpadded
  base64url, from Web Crypto, so every surface can mint one. `pkceChallengeOf(verifier)` resolves the challenge alone.

### Sync the browser workspace

- `createBrowserSync({ sessionId, api, read, apply, dirty, delayMs?, timers? })`: the `BrowserSync` of one session's tab workspace, as a `BrowserWorkspaceState`. `start()` reads and applies the stored workspace. `change(state)` records a user edit; `observe(state)` saves committed engine observations after hydration; before hydration it only updates an edit that already waits. A dirty local workspace or user edit made during hydration wins over an older remote copy. When the server holds no workspace, `start()` writes a local workspace that shows an open page, and leaves a local workspace of empty tabs alone. `flush()` drains writes, `retry()` retries failed reads or writes, and `dispose()` stops coordination.
- `SessionBrowserApi`: the `get(sessionId)` and `put({ sessionId, state })` transport supplied by a surface.
- `EBrowserSyncStatus`, `BrowserSyncStatus`: the sync state. `status()` and `subscribe(listener)` expose the current one.
- `BROWSER_SYNC_DELAY_MS`: the 400 ms write delay.
- `relativeBrowserTabId({ tabs, activeId, offset })` and `numberedBrowserTabId({ tabs, index })`: the tab a next, previous or numbered shortcut selects. The cycle wraps at either end, a missing active tab starts at the first one forward and the last one backward, and index 8 is the last tab.
- `BrowserSyncTimers`: the timer port a surface supplies. `after({ ms, run })` schedules `run` and returns a `BrowserTimer` that `cancel()` stops. `BrowserDirtyMarker` is the durable local cache of the dirty flag.

### Keep a browser return

- `createReturnStore()` gives a `ReturnStore`: `read(state)`, `remember({ state, outcome })` and
  `subscribe(listener)`. `browserReturns` is the store of the tab or the app.
- `createCardStates()` gives `CardStates`: `stateOf(key)`, `remember({ key, state })` and
  `subscribe(listener)`. `cardStates` keeps the state of the attempt each transcript card began.
- `beginCardSignIn({ key, begin, open })` runs the tap of an MCP card: it asks `begin` for a fresh
  `CardBeginAnswer`, opens a redirect, and turns a connected, unsupported or failed answer into a
  local outcome. `cardOutcomeOf({ key, durable })` and `subscribeCard(listener)` read it back.
  `ECardBeginOutcome` identifies the API answer. `cardSurfaceOf(surface)` maps an `EReturnSurface` to `ECardSurface`.
- A sign-in flow remembers the outcome the browser brought back under the state of its start
  link, and a card reads it with `read(state)`. `returnOutcomeOf` in `@dltech/atlas-core` picks
  the durable outcome over the kept one.

### Receive a browser return in a Bun client

The `loopback` entry point is Bun-only. It binds `Bun.serve` on loopback, so import it only in the
TUI or the Mac host, never in a browser or the mobile app. Other entry points remain portable.
- `startLoopbackListener({ spec, copy, port?, timeoutMs? })` binds a listener and returns its `port`,
  `outcome` and `stop`. The spec checks the path, allowed hosts and return state.
- `startLoopbackReturn({ url, open, copy, surface?, timeoutMs? })` opens a framework start link for the TUI,
  or for the `surface` it names (the Mac host passes `desktop`).
  `startLoopbackWait({ spec, open, copy, timeoutMs? })` uses the same listener for a PKCE login.
- `startProviderLoopback({ provider, begin, open, ports?, timeoutMs?, signal? })` binds a provider's
  registered address before calling `begin({ redirectUri })`. It opens the system browser and
  returns `attemptId`, `authorizeUrl`, `redirectUri`, `port`, `outcome`, `done` and `stop`.
  `outcome` preserves the code or provider refusal; `done` keeps only `{ attemptId, code }` for a
  successful return. The caller exchanges that code through its API client, not through this module.
  An unavailable port, refused begin or failed opener rejects start; cancellation and timeout close
  the port. `providerLoopbackOf`, `providerReturnOf` and `loopbackPageOf` expose the shapes and page.
  The arguments of `startLoopbackReturn` and `startLoopbackWait` are a `LoopbackStart` and a `LoopbackWait`, and both return a `LoopbackReturn`. `LoopbackAccepted` and `LoopbackCopy` are the read result and the page copy.

### Read a reply aloud

- Create a `SpeechPlayerController` with `synthesize`, `createAudio`, `rate` and `voice` (`ISpeechControllerArgs`).
  Supply `SpeechSynthesize` through `api.speech.synthesize`. Connect `ISpeechAudioEvents` to your `ISpeechAudio` adapter.
  The controller requests up to two clips at once (`concurrency`) and looks three clips ahead (`prefetchAhead`) by default.
- `open({ messageId, markdown })` starts a new reply. The same ID toggles playback instead.
  `seek({ index })` selects a segment. `seekFraction({ fraction })` selects a position in the reply.
  `setRate` updates the audio and calls `onRateChange`. A voice change clears the clips.
- Use `getState` and `subscribe` for a stable `ISpeechPlayerState` snapshot with `useSyncExternalStore`.
  `close()` stops playback and clears the clips. `dispose()` releases the audio adapter and listeners.
- `isNeedsGatewayKeyError` detects a missing gateway key. The controller closes and reports `ESpeechFailure.NeedsGatewayKey` through `onFailure`.
  Three failures of the current clip without a successful synthesis pause playback and report `Unavailable`. Failed prefetches do not increase the count.
- Import `SPEECH_SETTING_KEYS`, `speechSettingsFrom` and `speechSettingsChanges` from `/settings` for `speech.voice` and `speech.rate`.
  `speechRateOf` converts the stored rate to a numeric `TSpeechRate`. `speechRateSettingOf` converts it back.

## Usage

Adapted from the web session stream:

```ts
import { sessionStreamTransport } from '@dltech/atlas-api-router'
import { createStreamConnection, systemStreamScheduler } from '@dltech/atlas-client/stream'
import { EStreamSurface } from '@dltech/atlas-protocol'
import { api } from '@/lib/api-client'
import { sessionEventSchema, sessionEventTypes, sessionViews } from '../registered-plugins'

const connection = createStreamConnection({
  transport: sessionStreamTransport({ client: api, surface: EStreamSurface.Web }),
  scheduler: systemStreamScheduler,
  eventSchema: sessionEventSchema,
  knownEventTypes: sessionEventTypes,
  views: sessionViews,
})
connection.connect()
```

## Rules

- Import a `-fixture` subpath in a spec, or in a prototype. Do not import it in a product path.
- Supply the stream transport and the scheduler. The stream connection opens no socket of its own.
- Pass the events through the protocol schema of the surface, which the log and the connection take
  as an `eventSchema`. Keep the derivation pure: a transcript or a view is a function of its inputs.
- Send a message through the channel. `SignalChatTransport.transport.sendMessages` throws.

## See also

- `docs/decisions/0024-v2-realtime.md`: the stream, the resume by sequence and hash, the overlay.
- `docs/decisions/0020-v2-sub-agent-worktrees-and-peer-sessions.md` describes the crew.
