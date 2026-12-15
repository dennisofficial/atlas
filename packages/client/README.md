# @dltech/atlas-client

The headless client library that web, the TUI and the mobile app share.

## Owns

- The stream connection: follow a session, follow the session list, a watchdog that stalls a catch-up making no durable progress, and a backoff reconnect after a transient stream error.
- The client session log: one snapshot plus the events after it, in memory or in IndexedDB.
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

| Import                                          | Use it for                                                                                                                                                                             |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-client/stream`                   | The stream connection, the session follower, the log, the window and the overlay.                                                                                                      |
| `@dltech/atlas-client/channel`                  | The pod delta channel type, its signals and the turn outcome.                                                                                                                          |
| `@dltech/atlas-client/chat`                     | The chat transport, the step chunks and the step messages.                                                                                                                             |
| `@dltech/atlas-client/crew`                     | The crew readout, the sub-agent state and the background work.                                                                                                                         |
| `@dltech/atlas-client/session`                  | The session create input, the rename, the rewind, the summarise, the image upload, the composer attachments, the message input, the draft sync and the sandbox start view.             |
| `@dltech/atlas-client/account`                  | The Atlas Cloud device-code login and the PKCE pair a browser sign-in needs.                                                                                                           |
| `@dltech/atlas-client/settings`                 | The settings pages and scopes, and the logic of each page: account, access, models, providers, instructions, memory, skills, MCP, GitHub, notifications, projects and groups.          |
| `@dltech/atlas-client/speech`                   | The framework-free read-aloud player controller, the audio port each surface implements, and the typed speech settings.                                                                |
| `@dltech/atlas-client/artifacts`                | The artifact data editor: the value text, its parse, the key rule, the size label, the entry order and the draft reducer.                                                              |
| `@dltech/atlas-client/routines`                 | The routine schedule summary, the routine state, the meta line, the detail lines, the project groups, the run outcome words, and the draft and schedule form a routine is edited with. |
| `@dltech/atlas-client/browser`                  | The browser workspace state, its durable sync, the tab selection of its shortcuts, and the API it reads and writes.                                                                    |
| `@dltech/atlas-client/browser-return`           | The outcomes a browser sign-in brought back, held by the state of its start link.                                                                                                      |
| `@dltech/atlas-client/loopback`                 | Bun-only browser-return and provider loopback listeners, shared by the TUI and the Mac host.                                                                                           |
| `@dltech/atlas-client/transcript`               | The transcript rows, the tool runs and the turn rows.                                                                                                                                  |
| `@dltech/atlas-client/stream-fixture`           | A fake scheduler and transport, and the event factories, for a spec.                                                                                                                   |
| `@dltech/atlas-client/transcript-fixture`       | The event drafts and the step signals of a transcript, for a spec.                                                                                                                     |
| `@dltech/atlas-client/transcript-tool-fixture`  | The tool call and result drafts, for a spec.                                                                                                                                           |
| `@dltech/atlas-client/transcript-tools-fixture` | A sample tool call and shell call, for a spec or a prototype.                                                                                                                          |

## Capabilities

### Read agent attachments

- `AgentSaidEntry`, `AgentReportedEntry` and `AgentEndedEntry` retain canonical `attachments`, with an empty list for messages without files.
- `ModelSaidEntry.attachments` holds the files an assistant message carries, when it has any.
- `attachmentSourceOf`, `attachmentFetchesOf`, `attachmentUriOf` and `attachmentIsImage` describe inline, stored-upload and media attachments. Surfaces provide authenticated URL transport and platform opening behavior.
- `Attachment.reference` marks a source the host captured on its own from the message Markdown. A surface draws it inline where the Markdown names it and skips its standalone attachment card. An explicit upload carries no `reference` and keeps its card.

### Follow a session

- `createStreamConnection({ transport, scheduler, networkSignal?, eventSchema?, knownEventTypes?, views? })`:
  the `StreamConnection`. `follow({ sessionId, threadId?, log? })` follows one thread (main by default),
  and a reopen of one of the last 8 closed follows shows it at once; `followSessions()` is the list.
  The connection asks for a tail with `tailViewKey`, the `sessionViewKeyOf` of its `views`. Pass the same plugin views as the control plane folds, or the server sends no tail.
  A saved snapshot carries its `viewKey`; a restore refolds the cached view from the log when that key is not the key of the current `views`.
- `createSessionFollower(args)`: a session's follower, its `SessionSnapshot` and its
  `ESessionConnection` state. `HYDRATE_TIMEOUT_MS` bounds the first load at six seconds. `hydrated` resolves to `{ outcome, ms }`, plus a `reason` that names the failure when the restore failed; stream follows report the `EStreamCacheOutcome`, optional `hydrateMs` and, for a failed restore, `hydrateError`. Each subscribe also sends the preceding subscription's non-zero `writeFailures` (including retries), `skippedEvents`, `unreadableBase` and true `degraded` from `takeHealth()`, plus `writeError`; counts reset when read, while degraded stays true for the follower's lifetime, including memory reopens, and a new follower after app restart starts clean. Both error fields carry the first failure's `error.name` since the previous report, cut to 64 characters (`unknown` when the failure has no name), never its message. `checkpoint()` saves the snapshot to the log at once; the follower also saves at a tail base, on the first live page and when its subscription closes.
  The log holds every visible event of the session: a restore paints all of it, and once the follower reaches live it fills the rest in the background from seq 1 to the tail, one 1,000-event range at a time. The snapshot's `completeFrom` is the lowest seq at which the log is known to hold every visible event. A failed fill stops and resumes on the next reach-live. `close()` stops it.
  `createSessionsFeed({ follow, write })` holds the list.
- `StreamTransport`, `StreamScheduler`, `StreamNetworkSignal`, `systemStreamScheduler`,
  `browserNetworkSignal`: the ports that a surface supplies. `StreamTransport.events` is optional.
- `loadOlder()` on a follower adds one older page to the window and resolves the number of events it added. It reads the log first, then `StreamTransport.events`, and writes the events it fetched to the log. It resolves `0` when no older event is visible. A later call continues below the events that it already scanned. The background fill is the usual path; this is the fallback for scrolling up before the fill reaches that range.
- `loadThrough(seq)` on a follower loads every visible page down to `seq` and resolves the number of events it added. It asks for `THROUGH_FETCH_LIMIT` events a request and stops after `THROUGH_MAX_REQUESTS`, so a message twenty thousand events back takes about twenty round trips rather than one per page. A page that fails is not published, so the window keeps no hole and the next call retries it, and a call that lands while a load is running waits for it and then loads its own target. A transcript rail clicks through it to reach a message the window does not hold.
- `SessionSnapshot.prompts` is every visible operator message of the thread, pushed by the server as its own `prompts` view part whenever the marks change. `railPromptMarksOf({prompts, events})` adds `loaded` from the events the window holds, and `railJumpKeysOf({marks, key})` gives the rows to try in order when a message merged into the one before it has no row of its own.
- `nestPeers(rows)` nests each teammate under its spawner (re-exported from `@dltech/atlas-core`). `peerBucketOf({ row })` and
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
  `EValueSourceState` (`Set` or `Inherited`) and the chain of layer rows with the winner and a link to each layer.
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
- `EProjectSettingsSection`, `PROJECT_SECTIONS`: the project settings sections in web order.
- `GROUP_SECTIONS`, `TGroupSection`: the group settings sections. They are the project sections
  without `EProjectSettingsSection.PullRequests`.
- `ESettingFieldKind`, `ISettingField`, `fieldValuesFrom({ fields, values })`:
  the toggle, choice, range and text rows a settings page renders, read from flat setting keys.
  `diffChanges` turns a field draft into the keys to patch. `CONTEXT_FIELDS` and `EXPERIMENTAL_FIELDS`
  are the field lists the Behaviour and Experimental pages share.
- `appearanceFrom(values)`, `appearanceChanges({ saved, draft })`, `colorSchemeOf(theme)`:
  the `web.appearance.*` settings, the changes to write, and the colour scheme a theme asks for.
  `THEMES` and `FILE_ICON_STYLES` are their options.
- `agentSettingsFrom(values)` and `agentSettingsChanges({ saved, draft })`: the `images.model`
  setting, with `IMAGE_MODEL_ITEMS`.
- `routineSettingsFrom(values)`, `routineSettingsChanges({ saved, draft })`, `ROUTINE_TIMEZONE_KEY`:
  the default routine timezone.
- `PAGE_ROLES`, `ROLE_GROUPS`, `roleTitleOf(role)`, `roleTipOf(role)`, `resolveRoles({ draft, models })`,
  `choiceOf`, `staleOwnerOf`, `ownsModel`, `affectedOf`: the model roles a Models & Effort page
  lists, the copy it shows and the model, effort and fast each role resolves to. The advisor row
  resolves to its own model while its setting is empty.
- `modelsDraftFrom(values)`, `modelsChanges({ saved, draft })`, `pickedModelDraft`, `effortDraft`,
  `fastDraft`, `followedDraft`, `unfollowedDraft`: the per-role draft and the flat changes it saves.
  `unfollowedDraft({ draft, role, inherited })` keeps the resolved model, effort and fast when a role stops following.
- `settingValue`, `settingString`, `settingBool`, `diffChanges({ saved, draft })`: read a flat setting
  from its registry entry, and diff two flat records into the keys to patch.
- `INSTRUCTIONS_CHAR_LIMIT`, `instructionsOf({ files, path?, decode })`, `charCountOf({ length, limit })`,
  `canSaveInstructions(args)`: one instructions document, its character budget, and whether a save is
  allowed. The page descriptions travel with them.
- `inheritedInstructionsOf({ from, personal, group })`: the read-only personal and group texts a
  project's instructions page shows, each with its label and a link to its scope.
- `skillUsageKeyOf(target)`, `skillUsageTargetOf(layer)`, `withSkillUsage({ skills, usage })`:
  cache keys and scope mapping for the separate `skills.usage` query. Merge counts without
  blocking the list or losing inherited-layer metadata. Pending or failed usage leaves each
  summary's `usagePending` marker intact; a received count clears it. Built-ins use personal usage.
  The key names the scope only; a caller adds the usage period to its own query key.
- `EMemoryScope`, `EMemoryType`, `MemoryEntry`, `MemoryScopeGroup`, `MEMORY_TYPE_LABELS`,
  `buildMemoryGroups({ memories, groupNames })`, `memoryMatchesFilter({ entry, query, type })`,
  `memoryScopeOptionsOf(groups)`, `memoryScopeHintOf(group)`, `memoryClearDescriptionOf(group)`,
  `memoryKeyInput(key)`, `formatMemoryDate(updatedAt)`: the memory scopes, their rows, and the copy
  around them. `selectedMemoryNamesOf({ selected, memories })`, `memorySelectionOf({ selectedNames, name, selected })` and `memoryDeleteTitleOf(count)` share bulk selection and deletion copy.
- `NOTIFY_MOMENTS`, `notifyEventKey(moment)`, `NotificationSettings`, `notificationsFrom(values)`,
  `notificationChanges({ saved, draft })`, `withDeviceZone(settings)`, `QUIET_HOUR_OPTIONS`,
  `NOTIFY_TIMEZONE_KEY` and the quiet-hour keys: the notification moments, quiet hours and their
  time zone. `NOTIFY_DEVICE_KIND_LABELS`, `notifyDeviceDetailOf({ kind, enabled })`,
  `withDeviceEnabled(args)`: a registered device's row and its pending switch.
- `timezoneNames()`, `timezoneChoicesOf({ query, selected })`, `deviceTimezone()`: the time-zone
  list, common zones first, searched as a user types.
- `pickedAdditionalRepository({ repositories, mainRepository, index, value })` applies a repository picker result to an overview draft, rejects duplicate or malformed names, and keeps the additional-repository limit.
- `repoChoices({ repos, query })`, `parseRepoInput(raw)`, `additionalRepoChoices({ repos, query, taken })` and `repositoryPickerChoices({ repos, query, taken })`: search GitHub repositories, accept pasted GitHub links, and exclude repositories already used by a project. The picker excludes all taken names, even when they match the search exactly.

### Edit an artifact's data

- `formatDataValue(value)`, `parseDataDraft(text)`: the two-space JSON text of a value, and the value back from a draft. The parse refuses empty text, invalid JSON and text over `ARTIFACT_DATA_VALUE_MAX_BYTES` in UTF-8, and gives a short message.
- `validDataKey(key)`, `EMPTY_DATA_KEY`, `LONG_DATA_KEY`, `PADDED_DATA_KEY`: the key rule of one entry. It refuses an empty key, a key over `ARTIFACT_DATA_KEY_MAX_CHARS` and a key with whitespace at either end. It gives the message, or `null` for a valid key.
- `dataSizeLabel(bytes)`: a size as `12 B`, `3.4 KB` or `1.0 MB`.
- `sortedDataEntries(entries)`, `filteredDataEntries({ entries, query })`: the entries in key order, and the entries whose key holds the query, case-insensitive and in key order too. A blank query keeps every entry. `ArtifactDataEntry` is the wire row.
- `initialDataEditorState`, `dataEditorReducer`, `EDataEditorAction`, `DataEditorState`, `DataEditorAction`: the draft of one entry, with the actions `Loaded`, `Edited`, `SaveStarted`, `Saved`, `SaveFailed` and `Reverted`. `Saved` takes the text that the server kept, so an edit during the save stays dirty.
- `isDirty(state)`, `canSave(state)`, `draftError(state)`: whether the draft differs from the saved text, whether a save can start (dirty, valid JSON, not saving), and the problem that the parse of the draft gives.
- `artifactStatusLabelOf(status)`, `artifactHostOf(url)`: the label of an artifact status, and the host name of an artifact URL.

### Show a routine

- `scheduleSummaryOf(cron)`, `scheduleSummaryIsExact(cron)`, `cronOf(cron)`, `isKnownTimezone(zone)`, `nextOccurrencesOf({ cron, timeZone, from, count })`: the plain-words schedule ("Every weekday at 07:00"), whether it reads back to the same cron, and the next fire times.
- `ERoutineState`, `routineStateOf({ routine, sessionState })`, `pushedSessionStateOf({ sessionId, sessions })`, `isRoutineSessionLive(state)`: working, idle, skipped or off, from the routine and the state of its last session.
- `metaLineOf({ routine, state, now, timeZone })`: the one line under a routine name, such as `Every day at 07:00, next in 3h`.
- `routineGroupsOf({ routines, projects })`: the routines grouped by project, in project order, as a `RoutineGroup` list. A project needs only `id` and `name`.
- `routineGroupOpenOf({ key, collapsed, query? })`: whether a group shows its rows. A non-empty `query` opens every group.
- `searchRoutineGroupsOf({ groups, query })`: the groups that hold the query in the group name or in a routine name. A group that matches by its name keeps every routine. A blank query keeps every group.
- `relativeOf({ from, to })`, `dateAt({ iso, timeZone })`, `clockAt({ iso, timeZone })`: the time labels.
- `ROUTINE_RUN_OUTCOME_WORD`: the word of each run outcome.
- `routineModelLineOf({ routine, models })`: the `RoutineModelLine`: the model label ("Account default" when none is pinned) and its effort and fast details.
- `routineCurrentRunOf({ routine, sessionState, now, timeZone })`: the live last session as a `RoutineCurrentRun`, with its "started 07:00, 3m ago" line, or `null`.
- `ROUTINE_RECENT_RUN_LIMIT`: how many recent runs a routine detail shows.
- `createRoutineRunWatch()`: `observe({ sessions, routines })` on each live sessions feed returns the routines to reload, those whose run appeared or settled since the last feed. The first feed is the baseline. `routineRunsOf(sessions)` and `routineFeedInvalidationsOf({ seen, runs, routines })` are its steps.

### Edit a routine

- `RoutineDraft`, `RoutineModelChoice`, `UNSET_ROUTINE_MODEL`, `NEW_ROUTINE_WHEN`, `draftOf(routine, { projectId, defaultTimezone })`: the form state of a new or existing routine.
- `scheduleOfDraft(draft)`, `modelPatchOf(choice)`, `routineSaveOf(draft)`: the cron to save as a `DraftSchedule`, the model fields, and the checked save body or the reason the form cannot save.
- `ESchedulePreset`, `ScheduleFields`, `DEFAULT_SCHEDULE_FIELDS`, `fieldsOfCron(cron)`, `cronOfFields(fields)`, `fieldsWithPreset`, `fieldsWithTime`, `timeOfFields`, `takesTimeOfDay`: the pick-from-a-list schedule, and the fields it starts from.
- `schedulePhraseOf(fields)`, `scheduleChoiceItems`, `scheduleNumberOf({ next, fallback })`: the sentence a pick writes, the labelled choice lists, and the number a choice gives.
- `ESchedulePreview`, `schedulePreviewOf({ cron, timezone, from, count })`: the summary and next runs, or why there are none.
- `routineTimezoneOf(stored)` (from `./settings`): the stored default routine timezone, or this device's.

### Read skills

- `matchesSkill({ skill, query })`, `orderSkills({ skills, sort })`, `cycleSkillSort({ current, key })`,
  `ariaSortOf({ sort, key })`: search, order and the ascending, descending, off cycle of a skills list.
  `ESkillSortKey`, `ESortDirection` and `SkillSort` are its model.
- `personalSkillTarget`, `projectSkillTarget({ projectId })`, `groupSkillTarget({ groupId })`,
  `skillsDescriptionOf(target)`: the `skills.*` router input for each scope, and the copy that says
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
- `buildSkillTree(paths)`, `defaultSkillPath({ metas })`, `skillFileTargetOf`, `skillFilePathProblem`, `skillPathContains`, `skillRenamePlan`: the skill file tree, initial selection and validated file operations shared by web and iOS.
- `skillFileWriteOf`, `saveSkillTextWith`, `isSkillConflict`: hashed file writes and revision-conflict recovery through surface-supplied read, write and hash ports.
- `initialSkillEditorState`, `skillEditorReducer`, `ESkillEditorAction`, `skillDetailIsReadOnly`: the text draft, discard/save/conflict transitions and built-in protection.
- `toBase64Utf8`, `fromBase64Utf8`, `base64OfBytes`, `bytesOfBase64`: a skill file's payload.
- `formatBytes(bytes)`, `formatSkillDate(updatedAt)`, `fileKindOf(path)`, `ESkillFileKind`,
  `SKILL_PRECEDENCE_COPY`: how a skill row reads.
- `inheritedTitleOf(ref)`, `overriddenLabelOf(layer)`, `overridesLabelOf(layer)`, `originNounOf(ref)`,
  `layersBelowOf(layer)`, `shadowedBelowOf(args)`, `inheritedIdsOf(args)`, `LayerRef`: how an inherited
  layer, its owner and its shadow are named.

### Provider accounts and classifier

- `PROVIDER_CATALOGUE`, `providerGroupsOf`, `providerAccountDetailOf`, `providerKeyMaskOf`, `planNameOf`: provider choices, account groups and account labels.
- `repairActionSpecsOf(args)`, `repairCardViewOf(args)`, `repairCardActionsOf({ specs, accountKnown })`, `ERepairCardAction`, `retryTargetsOf(args)`, `otherAccountsOf(args)`, `accountKindOf(kind)`, `oauthProviderOf(id)`, `repairProviderIdOf(id)`: the credential repair card of a failed run. The specs are the repair actions, the card actions are the specs plus Retry (and Update key when no account can be repaired), and the targets are the main thread and sub-agents to retry.
- `EKeyDialogMode`, `providerKeyReady`, `providerKeyResult`: API-key form validation and trimmed save values.
- `createProviderSignIn`, `EProviderSignInState`, `EBrowserSignInResult`, `pollSignInUntilSettled`: the provider sign-in state machine, with surface-supplied API, opener and clock ports. It runs the optional `browser` port first. When that port is absent or answers `EBrowserSignInResult.Fallback`, it runs the paste-code or device-code flow.
- `providerUsageWindowsOf`, `providerUsageAgeOf`: plan usage meter values and stale-read text.
- `classifierSettingsFrom`, `classifierChanges`, `classifierModelItems`, `classifierAvailabilityIn`, `classifierStatusOf`, `classifierSuggestionOf`, `classifierFeaturesOf`, `classifierTestLineOf`: classifier drafts, availability, suggestions and status text.

### Access grants, secrets and file mounts

- `accessFileEditorOf`, `loadAccessFileEditor`, `accessFileEditorDirty` and `clearAccessFileEditor`: keep file editing separate from its reveal preview, preserve unsaved contents or mode changes until confirmed, and clear plaintext when editing ends.
- `accessGrantNameValid`, `accessGrantDraftValid`, `secretNameInvalid` and `secretDraftValid`: shared grant and secret form predicates. The grant draft adds length limits to the web form's name predicate.
- `beginRevealRequest`, `cancelRevealRequest`, `revealRequestPending` and `acceptRevealRequest`: the reveal request state machine. Cancelled or superseded results cannot be accepted.
- `accessFileValidation`, `AccessFileDraft`, `EditingFile`: shared file draft validation and save payload, including scope path rules, byte limit and permissions.
- `parseFileMode`, `formatFileMode`, `DEFAULT_MODE_TEXT`, `pickerChoices`, `TreeEntry`: octal mode labels and ranked repository path suggestions.

- `createAccessMemberApi({ api, scope })`: select personal, group or project secret and file operations using a surface-supplied transport.
- `scopeKeyOf`, `moveTargetsOf`, `grantMoveBranchesOf`, `deleteGrantDescription`: grant identity, move destinations and delete confirmation copy.
- `accessGrantSaveOf`, `accessGrantMatchesQuery`, `accessGrantSummary`: grant save payloads, case-insensitive search and member count labels.
- `SECRET_NAME`, `parseEnvLines`, `SecretPair`: secret name validation and .env bulk parsing, with invalid line numbers.
- `accessScopeOfParams`, `accessParamsOfScope`: round-trip scope through settings routes.

### Read an account and its signed-in devices

- `createAuthAccountApi({ baseUrl, token, fetchFn })`: the better-auth REST calls a surface makes
  with a bearer token: the current session, the name, the sessions, the sign-in methods, the unlink,
  the revoke of one session or of all other sessions, and the reset-link request. `AuthAccountError`
  carries the status and the code.
- `relativeTime({ from, now })`, `shortDate(iso)`, `monthYear(iso)`: elapsed and calendar labels.
- `deviceNameOf(userAgent)`, `deviceKindOf(userAgent)`, `toDevice(args)`, `signedInDevicesOf(args)`
  and `EDeviceKind`: one session row, its device name and kind, and the current device first.
- `signInMethodsOf(accounts)`, `signInMethodRowsOf({ methods, busy })`, `ESignInMethodAction` and
  `ESignInMethodProvider`: which methods a user has, and the two rows a settings page shows.
- `linkReturnOf(params)`, `ELinkReturnKind`: the outcome a Google link came back with.
- `googleLinkMessageOf(outcome)`, `googleReauthCallbackPath(args)`, `confirmationMethodsOf(methods)` and `GoogleReauthBegin`: the shared browser-return copy, forced Google handoff callback and available confirmation methods.
- `revealWithTemporarySession(args)`: reveal only while a request is pending and always revoke the temporary password or Google session, including failures and cancelled requests.
- `createRevealConfirmation(deps)`, `ERevealConfirmationStage`, `RevealConfirmationState`, `RevealConfirmationDeps`, `identityCodeOf` and `identityCodeComplete`: the reveal controller a surface drives. It reveals first, asks the server for confirmation methods on `REAUTH_REQUIRED`, sends a code, confirms with a password or a code, retries the original reveal, and drops results that a cancel superseded. It proves the current session in place, with no temporary password or Google session.
- `createIdentityConfirmationApi({ api })`, `EIdentityConfirmationMethod`, `IdentityConfirmationMethods`, `IdentityConfirmationInput` and `IdentityConfirmationTransport`: the confirmation choices the server allows, a code sent to the account email, and the password or code that proves the current session, through a surface-supplied transport. It confirms without signing in again or replacing the session.
- `unlinkRefusalOf(args)`, `SESSION_NOT_FRESH`, `UNREACHABLE`: the refusals a settings page names.

### Read MCP and GitHub settings

- `McpScope`, `mcpServersInputOf(scope)`, `mcpServerPutInputOf({ scope, draft })` and
  `mcpOauthScreenOfScope(scope)`: the layer an MCP page reads and writes, and the screen its sign-in
  returns to, at user, project or group scope. A project or group `McpScope` names its owner as `id`.
- `McpOauthScope`, `mcpOauthServersInputOf(scope)` and `mcpOauthScreenOf(scope)`: the same for the sign-in
  calls. A project or group `McpOauthScope` names its owner as `projectId` or `groupId`.
- `rowOfServer`, `targetOf`, `transportOfDraft`, `upsertOfDraft`, `upsertOfServerDraft`,
  `upsertOfToggle`, `serverIdOf`, `mcpDraftIsValid`: the server row and the payload a settings form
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
  flow's draft, steps, validation and the create-then-save-secrets submission that a retry resumes.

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
- `prCommentEditorsOf(values)`, `prCommentEditorChanges({ draft })`, `MUTED_EDITORS_KEY`,
  `URGENT_EDITORS_KEY`, `settingChangeOf`: the muted and urgent pull-request comment editors.

### Order projects and count their unread sessions

- `unreadCountsByProject({ sessions, isUnread, isWaitingForOperator })`: a `Map` from project id,
  or `null` for no project, to the number of rows that `isUnread` accepts. An archived row never
  counts. A nested teammate counts only while `isWaitingForOperator` accepts it, and then under
  the project of its root spawner, the same nesting as `nestPeers`. Each surface passes its own
  predicates, so the web can skip the active row.
- `moveProjectId({ ids, projectId, beforeProjectId })`: the order after `projects.move`, for an
  optimistic update. `@dltech/atlas-core` owns it, and `/stream` re-exports it.

### Keep the log and the view

- `memorySessionLog()`, `browserSessionLog(eventSchema)`, `createIndexedDbSessionLog(args)`: the
  `SessionLog` implementations. `createSqliteSessionLog({ db })` keeps one behind a `SqliteExecutor`. The optional `SessionLog.storeId()` answers a random id created once and kept inside the store itself (the IndexedDB `meta` store, the SQLite `session_log_meta` table), so an evicted store answers a new id; the stream connection sends it as the follow input's `cacheStore`, and a store that cannot open answers none.
  IndexedDB logs reuse one connection and ask the browser for persistent storage on open, so it does not evict the cache under pressure; open and read/write failures reject, while browsers without IndexedDB use the empty fallback. `restoredWindowResultOf` distinguishes restored, empty, unusable and failed cache loads, and a restored result carries the snapshot's `completeFrom`. A write that runs out of quota degrades the writer without deleting another session's log.
- Catch-up pages stay off the rendered snapshot until live, with a five-second safety flush. Restored windows and tail bases render at once.
- Live messages notify the snapshot's listeners at most once every `COALESCE_FLUSH_MS` (50 ms), so a burst such as a 256-frame shell replay renders once. A reader that calls `getSnapshot` still sees the newest state.
- `sessionSyncStatusOf({ snapshot, catchUpReady })` gives the status line and its catch-up spinner flag. Surfaces wait `CATCH_UP_STATUS_DELAY_MS` (400 ms) before setting `catchUpReady`; reconnecting, offline, stream errors and session failures show at once.
- `SessionWindow`, `applyPage`, `applyPageOutcome`, `withOlderEvents`, `OLDER_PAGE`: the paged window. It holds every visible event, with no render cap; a page only re-runs the visibility filter over earlier events when visibility changed.
- `transcriptEventsOf(events, pluginTypes?)`: the record events as the `Event` list that `deriveTranscript` reads. It carries each sandbox wake as a `sandbox-wake` event. It carries a plugin event only when its type is in `pluginTypes`. The same log hands back the same list, and a grown log keeps the same object for each earlier event, so object-keyed caches such as `createTranscriptFold` stay warm.
- `isSessionWorking(status)`, `isTurnRunning(status)`, `isWakingSandbox(status)`, `isSessionFailed(status)`, `workHintOf({ status, now? })`, `sandboxWaitLabelOf({ since?, now? })`, `sessionStateLineOf(snapshot)`, `canReconnectOf(snapshot)`: the work state of a session, the line that names a wait, failure or lost connection, and whether a reconnect can start. A sandbox wake has no work hint and no status line, because its transcript entry is the one place that names it; a first start takes `now` and counts the wait from its `since`.
- `applyOverlayMessage`, `closeOverlay`, `closeOverlayForEvents`, `EMPTY_OVERLAY_STATE`: the live
  step overlay. `overlaySignalsOf` and `overlayRewrote` give its step signals, append or rewrite. A tool-input block
  (`EStreamBlockKind.ToolInput`, named by `tool`) becomes a live call whose partial input fills in,
  or `tool-input-start` and `tool-input-delta` signals.
- `derivedViewOf`, `deriveViewOf`, `deriveStatusOf`, `frameFactsOf`: the view of a followed session.
  `sessionDisplayOf({ state, power })`, `isSessionUnreadOf`, `startFailureOf`: the status, unread
  mark, start failure. `sessionDisplayOf` reads the pod's `power.phase` as the one pod state:
  `starting` starts the row, `asleep` and `stopping` park it, `failed` is
  `ESessionDisplay.PodFailed` unless a turn, command or setup still runs, and a session with no
  status has no display;
  `blockingCommandOf`, `elapsedClockOf`: the command that holds the next turn, and its clock.
  `requestedCommandOf`, `acceptedCommandOf`, `failedCommandOf`, `requestedCommandDone` and
  `shownBlockingOf` show a blocking command from the moment the operator requests it, before the
  server lists it.

### Read the pod channel

- `EConnectionView`, `ConnectionView`: the state and detail of the pod link. `wakesOnSend(state)` says that a send wakes the sandbox. `isTransitioning(state)` says that a spinner shows.
- `ChannelSignal`, `StepSignal`, `TurnOutcome`, `ETurnStatus`: the signals and a turn's outcome.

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
- `mcpToolOf(name)`, `toolLabelOf(tool)`, `McpTool`: the server and tool in a
  `mcp__<server>__<tool>` name, and a tool name as a sentence.
- `imageOf(call)`, `imageSummary({ call, cwd })`, `humanBytes(byteLength)`, `ReadImage`: the picture
  a call read, its one-line summary and a byte count. `isMemoryTool(name)` says whether a call is a
  memory tool.
- `inputOf(call)`, `outputOf(call)`, `str(value)`, `num(value)`, `strings(value)`, `records(value)`:
  one part of a call's input or output. `detailOf(call)`, `commandLines(call)`, `commandLabel(call)`,
  `targetOf({ call, cwd })`, `writtenContentOf(call)`, `dictatedContentOf(call)`, `diffOf(call)`,
  `diffStatOf(call)`, `reasonOf(call)`, `relativise(path, cwd)`, `hostOf(url)`: the text that a row
  shows for the call.

### Build the transcript

- `createTranscriptFold()`: one durable fold per thread view. It answers what `durableEntries` answers, and it reuses the entries of every event whose inputs did not change, so a log that grows by a few events costs a few events plus the prepasses, not a full rebuild. Hand it the same event objects each time (`transcriptEventsOf` keeps them).

- `deriveTranscript(args)`, `assembleTranscript(args)`, `durableEntries(args)`, `TranscriptEntry`,
  `EEntryKind`: the transcript rows and the durable rows of a thread; `pluginEntries` adds a plugin's
  rows. `deriveTranscript` folds the log's directory and passes it as `directory`, which places a
  call still arriving in the project directory; without it, the last durable call's directory is the
  fallback. `summariesAtTarget(events)`: the events with each compaction summary at its target.
- `turnsBySeq(args)`, `settledAtOf(entries)`, `turnEndedEntry(turn)`: the turn rows and the settled
  time. `turnStartedAtOf({ events, status? })`: the open turn's start, or a queued session's `since`. `TurnSpend`, `totalSpend`, `SpendTotals` and `NOTHING_SPENT`: what a turn spent.
- `ECallState`, `ECallKind`, `callKindOf(name)`, `ToolCall`, `ToolRun`, `attachmentsOf`: the tool
  runs and their attachments. A `ToolCall` carries `cwd`, the project directory the agent stood in
  when it made the call (`''` when the log never says), so `targetOf({ call, cwd: call.cwd ?? '' })`
  reads as a path relative to the project. `agentsOf(args)`, `agentOf(args)`, `agentLabelOf(agent)`: a
  sub-agent's type, intent, state.
- `spawnItemsOf({ events, lifecycle? })`, `claimSpawn({ call, pool })`, `withInserted({ items, inserted })`,
  `spanMsOf(args)`, `spawnRunning(item)`, `spawnElapsedOf({ item, now })`, `spawnTitleOf({ item })`,
  `SPAWN_TOOL`, `SpawnItem`: the sub-agent spawns a thread's events record with their status, result
  and files, the `agent_spawn` call each one claims, the insert of unclaimed spawns and reports by
  time, and the card's running state, elapsed clock and title. A `SpawnItem` carries the `model`
  (`{ ref, label }`) its spawn recorded, when the event had one, and the `group` (the spawn step's
  first tool call id) its spawn recorded, when the event had one. A held ending is not an ending:
  the card stays with its running members until the release. The optional `lifecycle` events
  supply the history that a compaction hides from the window, such as an ending.
- `spawnToneOf(status)`, `ESpawnTone`, `spawnModelOf(item)`, `SpawnModel`, `spawnDetailOf(item)`,
  `SpawnDetail`, `ESpawnDetailTone`, `spawnRunsOf(args)`, `SpawnRun`, `ESpawnRunKind`,
  `sameSpawnGroup(args)`, `spawnGroupSummaryOf(args)`, `SpawnGroupSummary`: the sub-agent rows every
  surface shares. The tone collapses the seven statuses into running, done, stopped or failed; the
  model gives the provider and a label with a leading `Claude ` dropped; the detail is the first
  non-empty line of the report, the brief while a spawn runs or the failure cause in the error
  tone; the runs group two or more consecutive spawns when `groupOf` is absent, and when `groupOf`
  is given they group only spawns of the same defined `group` through `sameSpawnGroup`, so one
  spawn step reads as one card and separate steps stay apart; a run of one is still a group, so
  every sub-agent draws in the card. The summary titles the card by the member's intent when it
  holds one member and by `3 sub-agents` otherwise, reads the per-tone counts and the wall-clock
  span from the earliest start to the latest end or to now, and marks the card `failed` when a
  member failed and none runs.
- `shellCardsOf({ events })`, `ShellCards`, `ShellCardItem`, `EShellTone`, `NO_SHELL_CARDS`: the
  background shells that draw in the card. It walks the depth-0 events' shell lifecycles, so a
  shell with no ending is `docked` and ticking and a shell that ended is `landed` at its ending
  event's id, where the surface replaces that ending's notice row with the card; a lost shell that
  the sandbox dropped without an ending stays docked. Services and foreground bash calls leave
  both lists, and each shell lands alone because a shell has no spawn `group`.
- `cardSummaryOf({ members, now })`, `CardMember`, `ECardMemberKind`, `agentMembersOf(items)`,
  `shellMembersOf(items)`, `cardMemberRunning(member)`, `cardMemberFailed(member)`, `CardSummary`:
  one header for a card that holds sub-agents, shells or both. The title is the lone member's
  intent or the shell's description (its command when unnamed), `2 sub-agents, 1 shell` for a mix;
  the counts read `2 running, 1 done` for sub-agents alone, `1 shell done` for shells alone and
  `2 sub-agents, 1 shell running` for a mix; the span covers every member and the card is running
  while anything runs and failed when something failed and nothing runs.
- `spawnDockOf({ items, events, lifecycle? })`, `SpawnDock`, `spawnCapOf(args)`, `SPAWN_TILE_CAP`,
  `SPAWN_LIST_CAP`: the sub-agent dock. It reads only the `depth === 0` events, walks them in log
  order (seq) to find, for each agent's ending, the turn open at that point or else the next turn
  that started after it, and splits the spawns into the bottom `docked` set (every running one, plus
  every ended one whose notice turn has not started yet) and the `landedIds` that render in the log
  where their ending row sits. An ending moves to its notice at once, also when it is the latest
  turn: the reply to its report comes after the card. A delivery copy of the ending places the card
  at the notice the operator sees, and a held ending places nothing until its release. Timestamps
  never decide the landing turn, so an ending that shares its instant with the turn it closed still
  lands on that turn. Running members come oldest spawn first, ended members
  newest ending first; teammates are neither docked nor landed. The cap keeps every running member
  and the first `shown` settled ones, hiding the rest. Both caps are five. The optional `lifecycle`
  events carry the endings that a compaction hides from the window, so such a sub-agent still lands
  where it ended.
- `sandboxWakeEntryOf(args)`, `wakeLabelOf(wake)`, `wakeDurationOf(ms)`, `wakingLabelOf({ label?, startedAt, now })`, `wakeElapsedLabelOf({ startedAt, now })`, `wakeEntryLabelOf({ entry, now })`, `carriedWakeOf(event)`, `SANDBOX_WAKE_EVENT_TYPE`: the `SandboxWake` row (waking, ready, failed, interrupted) that `transcriptEventsOf` carries for each wake, and the label a running wake counts up. A waking row that carries `sleptForMs` of 6 hours or more says `Waking sandbox after 7 h 26 min asleep, this can take a few minutes…`, because Agent37 restores a long-slept sandbox slowly; a shorter sleep keeps `Waking sandbox…`. `noticeEntriesOf(event)`: one event's notice rows. An `AgentEnded` or `AgentReported` row carries its `agentType` beside `caption` and `report`, so a surface tells a teammate from a sub-agent. An `AgentEnded` row also carries `files`: the number of files the sub-agent changed, with the added and removed lines. `thinkingVisibilityOf`, `foldThoughts`, `toolsAboveThoughts`: the folds. A `SandboxWakeEntry` also carries `stage`, `sleptForMs`, `failure` (`provider`, `deadline`, `error`) and `sandboxReason`.
- `workCallOf({ call, cwd })`, `EWorkAction`, `WorkCall`, `workSummaryOf(steps)`, `EWorkStep`, `WorkStep`, `WorkSegmentSummary`, `failuresLabelOf(failures)`: what a work segment did, in words every surface shows. `actions` names at most two kinds of action, edits and commands first, then reads, searches, web, browser and other tools, in the order they first happened, then `and N other actions` (`Read 4 files, ran 2 commands`). Reads and edits count unique files. A segment of reasoning alone says `Thought`. `failures` counts the failed calls and the commands that exited non-zero. `live` names the running tool (`Running bun test`, `Reading turn-fold.ts`, `Thinking`) while the segment runs. The rule is ported from T3 Code's `summarizeToolGroup` (MIT).
- `podStartFactsOf(status)`, `wakeRowViewOf({ entry, latest, pod, now })`, `podStartHintOf({ pod, openWake, now })`, `POD_START_FAILED_TITLE`, `POD_FILES_SAFE`, `podStartFailedBodyOf(reason)`, `POD_START_SLOW_AFTER_MS`, `POD_START_SLOW_NOTE`, `podStartStatusLineOf({ pod, elapsedMs })`, `POD_DEADLINE_NO_REASON`, `POD_DEADLINE_RETRY`, `EWakeRowAction`, `EWakeRowTone`: the one pod-start row the side panel and the transcript share. `PodStartFacts` carries the raw Agent37 status (`agent37Status`). An open row never fails on a clock: its body is the status line (`Agent37 reports the pod waking for 27 min 0 s.`, plus `This is taking longer than usual.` past `POD_START_SLOW_AFTER_MS`, plus any Agent37 note). The latest open row fails only when the live pod status says Agent37 failed it, so it says `Agent37 couldn't start this pod` in the panel's words and offers `Retry`; a closed row reads `failure` and `sandboxReason` from the record and never shows the model-facing reason as its body. A `deadline` row means Atlas stopped waiting after Agent37 reported running, reads as attention rather than error and names Atlas. `podStartHintOf` returns the same status line while the pod is starting, counted from the wake's own `startedAt` because `pod.power.since` is a read stamp. `WakeRowView.replacePod` is true on a row that offers `Retry` for a failed start (the latest failed row, or the latest open row once Agent37 reports the pod failed), and on the latest waking row once the wake has run `POD_START_SLOW_AFTER_MS`, so a surface shows `Replace pod` beside `Retry` and on a slow waking row.
- `sessionAttentionOf({ events, working })`: the run failure of a session's latest run, with its remedies, or `null`. `runFailureViewOf({ attention, accountLabelOf, pending? })`: the title, detail, meta and the labelled, ordered actions of the run failure card (`RunFailureAction`, `runFailureActionsOf(args)`). Switch model is always offered. `attentionKeyOf(args)`, `activePendingOf(args)`, `PendingRemedy`, `PENDING_LABELS`: the pending Retry or Resume of one failure.
- `revealedText({ key, text, gate })`, `runAttentionOf(args)`, `plural(many, one, rest?)`,
  `formatElapsed(ms)`: the revealed text and the helpers that a surface also uses. `stabilisedEntries(args)`: an unchanged entry carried onto its previous identity, and `stabilisedBy(args)` for a row.
- `promptMarksOf(entries)`: a `PromptMark` for each operator message with text, its preview on one
  line. `railPositionsOf({ offsets, total })`, `railRowsOf({ positions, rows })`,
  `railFocusOf({ offsets, anchor, reach? })` and `steppedMarkKey({ marks, offsets, ends, anchor, step })`
  place the marks on a transcript rail and give the mark that an `EPromptStep` moves to.
- `entryKeyOf({ eventId, part })`, `eventIdOfEntryKey(key)`: the key of one part of an event's
  entries, and the event id back from a key.
- `turnFoldSpanOf({ parts, running, opening, closing })`: where an ended agent turn folds, as a
  `TurnFoldSpan`, or null while it must stay open. `parts` is a `TurnPart` list, discriminated by
  `ETurnPart` (Work, Message, Images). `opening` (`ETurnOpening`: Prompt, Steer, Request) and
  `closing` (`ETurnClosing`: End, Steer, Request) decide the body: an ended turn folds every part
  before its final answer, and a turn ended on stopped work or closed by a steer or a request folds
  all of it. A running turn never folds. The span carries `label`
  (`ETurnFoldLabel`: Worked, Continued, Stopped), `bodyLength` (parts before the fold, the rest
  stays visible), `shownWhenFolded` (the body parts shown whole: every image, the message after an
  image, and a retained reply), `keptCalls` (the failed calls no later success recovered, as
  `KeptCall` part and call indices), `endsOnStoppedWork`, `startedAt?`, `endedAt?`, `durationMs` and
  `files`. `turnFoldLabelText({ label, duration })` names the fold for the divider. A reply alone,
  work with no answer, an unsettled part, a streaming part and a fold that would hide one part or
  none keep the turn open.
- `retainedReplyIndexes({ body, closing, answer, stopped })`: the body messages shown while folded
  anyway: the last message of a request or steered turn when only work follows it, and a substantial
  reply that signalled the work behind a thin answer. `isShortInterimNarration(text)`,
  `isThinReply(text)` and `looksLikeInterimNarration(text)` are the text tests it builds on, with
  `RICH_STRUCTURE_RE`, `LIST_ITEM_RE`, `MIN_ANSWER_LENGTH`, `MAX_HOUSEKEEPING_TOOLS` and
  `HOUSEKEEPING_TOOLS` beside them.
- `keptCallsOf(body)`: the failed `FoldCall`s of a body that no later call of the same name
  recovered, as `KeptCall` part and call indices.
- `editStatOf(call)`: one file-changing `ToolCall` as an `EditStat` (`path`, `added`, `removed`), or
  null. `filesChangedOf(edits)`: the `FilesChanged` summary (`count`, `added`, `removed`) of a turn's
  edits. `isUnsettledCall(call)`: a call that is still pending or awaits approval.

### Feed the chat transport

- `createSignalChatTransport({ now })`: returns a `SignalChatTransport` for the AI SDK.
  `absorb(signal)` adds a step signal to a stream and `dropAll()` closes every stream;
  `stepsOfMessages(messages)` gives the in-flight steps of an `AtlasStepMessage` list.
- `createStepChunker({ now })`: a `StepChunker`. `chunksOf(signal)` gives the AI SDK chunks of one step signal, and `reset()` forgets the open step.

### Read the crew

- `crewRowReading(row)`, `subagentReading(subagent)`, `subagentStateLabel(args)`,
  `subagentContextLabel(args)`: the state and the label of a sub-agent. `crewActivityOf(args)`,
  `shellBusyThreads(rosters)`, `lastVisitOf` and `recordDeparture`: the activity and the visits.

### Rewind a session

- `seqByEventIdOf(events)`, `rewoundMessageOf(args)`, `rewindLanded(args)`, `rewindRefused(args)`,
  `rewindKillsOf(args)`, `mergedDraftOf(args)`: the picked message, its sequence, the draft ahead of the composer, and the shells and services still running that the rewind stops.
- `restorePlanOf(attachments)`, `requestRewind(args)`: the attachments back in their composer
  stores, and the queued command with its `ERewindScope`. `RewindApi`, `RewoundMessage`, `RestorePlan`, `RestoredMedia`,
  `RewindKillRow`: the types. `quickStopRestoresOf(args)`, `quickStopRestoresToApply(args)`: the composer text and attachments that a quick stop gives back, one `QuickStopRestore` for each rewind.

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

### Start a session and upload a composer image

- `sha256Hex(bytes)`, `supportedMediaTypeOf(mediaType)`, `storeImage(args)` (optional `hashOf`
  without `crypto.subtle`): hash, type, presign-put-confirm. `messageInputOf(args)`,
  `postInputOf(args)`: draft and post input. Ports: `MediaUploadApi`, `PutImage`, `UploadHandle`.
- `EAttachmentStatus`, `HeldStatus`, `OCTET_STREAM`: the held attachment type. `planAttach({ files, held })`:
  `accepted` and `droppedOverflow` (count only; the size ceiling moved to the transfer).
  `withProgress`, `withFailed`, `withoutAttachment`, `readyAttachments`, `isUploading`, `hasFailed`: the holder updates. `TOO_MANY_FILES`, `REMOVE_FAILED_FILES`, `uploadFailedNotice(name)`: the notices.
- `AttachmentTransfers`: per-composer `upload`, `cancel(id)` and `clear`. A retry with the same attachment ID resumes the multipart transfer while its signed link is valid.
- `MultipartUpload` (`new MultipartUpload({ reply, read, onProgress, fetchFn? })`): a file above the
  single-PUT cap, uploaded to the signed `/mpu` URL that the API returned. `reply` is
  `{ upload, uploadUrl, validUntil }`, `read({ start, end })` gives a `Blob` or `Uint8Array` for an
  exclusive range, and `onProgress(fraction)` reports committed bytes. `start()` returns an
  `UploadHandle` whose `done` settles and whose `abort()` stops the active fetch; a later `start()`
  on the same instance resumes from the parts it has kept. `expired` reports whether the signed
  link has passed. Parts go one at a time, a transient network error, `408`, `429` or `5xx` is
  retried with backoff, and the completion must name the signed pathname. `MultipartReply`,
  `MultipartRead`, `MultipartUploadArgs`: the types.
- `sessionCreateInputOf(args)`, `initialProjectIdOf(args)`: a new session's create input and project. A `preselected` of `NO_PROJECT_PRESELECTION` starts the session without a project. `sessionBootViewOf(args)` gives the sandbox start steps, `bootViewAt(args)` ticks a running start to `now`, and `BootView` types them.
- `composerSendStateOf`, `contextPercentOf`, `createDraftSync(args)`: send, context, draft write.
- `queuedMessagesOf`, `queuedNoticesOf`, `stagedQueuedMessagesOf`, `optimisticPlacementOf(args)`: the queued rows. `ESendState` and `withSendState(args)` mark a staged message as sending or failed: it shows before its POST returns, reconciles by `clientId` with the durable rows, and a failed one moves to the queue. `WithdrawTarget`, `WithdrawIntent` (a target plus the request id it was minted for), `WithdrawSettlement`, `withdrawSettlementsOf(args)`, `withdrawRefusalNoticeOf(reason)`: the Edit or Remove of one queued row, settled by the durable `input-withdrawn` or `input-refused`. `requestWithdraw(args)`, `createWithdrawStore()`, `withdrawStore`: the withdraw request and the in-memory per-session intents that hide a row until the settlement for its target arrives; an answer that belongs to an older request for the same target leaves the newer intent held. `operatorSaidOf(said)`, `withdrawOwnedInboxIdsOf(args)`: the messages the operator owns, so the withdraw path alone restores the text and reports a refusal. `ToolPicture` and `firstPictureIn(args)` (in `transcript`) read the media ref a tool result carried.

### Sign in to Atlas Cloud

- `beginCloudLogin(args)`, `pollCloudLogin(args)`: the device-code ticket and the poll outcome.
  `CLOUD_CLIENT_ID`, `CloudLoginTicket`, `ECloudLoginPoll` and `CloudLoginOutcome` are the grant and its types. `DeviceLoginError` carries the HTTP `status`, `0` when the host is unreachable.
- `createPkcePair()`: resolves `{ verifier, challenge, state }` for an RFC 7636 sign-in. The verifier is
  32 random bytes and the challenge is its S256 hash. The state is 16 random bytes. All three are unpadded
  base64url, from Web Crypto, so every surface can mint one. `pkceChallengeOf(verifier)` resolves the challenge alone.

### Sync the browser workspace

- `createBrowserSync({ sessionId, api, read, apply, dirty, delayMs?, timers? })`: the `BrowserSync` of one session's tab workspace, as a `BrowserWorkspaceState`. `start()` reads and applies the stored workspace. `change(state)` records a user edit; `observe(state)` saves committed engine observations only after hydration. A dirty local workspace or user edit made during hydration wins over an older remote copy. When the server holds no workspace, `start()` writes a local workspace that shows an open page, and leaves a local workspace of empty tabs alone. `flush()` drains writes, `retry()` retries failed reads or writes, and `dispose()` stops coordination.
- `SessionBrowserApi`: the `get(sessionId)` and `put({ sessionId, state })` transport supplied by a surface.
- `EBrowserSyncStatus`: `Idle`, `Loading`, `Saving` and `Error`; `BrowserSyncStatus` is its public type. `status()` and `subscribe(listener)` expose the current state.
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
  `cardSurfaceOf(surface)` maps an `EReturnSurface` to the surface the API takes.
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

### Read a reply aloud

- `SpeechPlayerController` drives the shared player. It holds the core `ISpeechPlayerState`, folds every
  transition through the core `speechPlayerReducer`, and does the effects: it synthesizes each
  sentence, keeps at most `concurrency` (default 2) clips in flight, prefetches `prefetchAhead`
  (default 3) ahead, and plays the current clip through the `ISpeechAudio` a surface supplies.
- Construct it with `synthesize`, `createAudio`, `rate` and `voice`, plus optional `onFailure`,
  `onRateChange`, `prefetchAhead` and `concurrency`. `open`, `toggle`, `play`, `pause`, `close`,
  `seek`, `seekFraction`, `back`, `forward`, `setRate`, `stepRate`, `setVoice` and `dispose` are the
  controls; `getState` returns a stable snapshot and `subscribe` is the listener for
  `useSyncExternalStore`.
- A surface implements `ISpeechAudio` over `HTMLAudioElement`, `expo-audio` or a local process, and
  `synthesize` over `api.speech.synthesize`. A synthesis that needs the caller's own gateway key
  reaches `onFailure` as `ESpeechFailure.NeedsGatewayKey` (`isNeedsGatewayKeyError` reads the code
  from a tRPC error); three failures in a row pause and report `Unavailable`.
- `speechSettingsFrom`, `speechSettingsChanges`, `speechRateOf` and `speechRateSettingOf` map the
  `speech.voice` and `speech.rate` cloud settings to and from the player's `ESpeechVoice` and
  `TSpeechRate`, shared with the settings screens.

## Usage

From `apps/web/src/features/sessions/data/session-stream.ts`:

```ts
const connection = createStreamConnection({
  transport: sessionStreamTransport({ client: api, surface: EStreamSurface.Web }),
  scheduler: systemStreamScheduler,
  eventSchema: sessionEventSchema,
  knownEventTypes: sessionEventTypes,
  views: sessionViews,
})
connection.connect()
```

From a surface that edits an artifact's data:

```ts
import {
  EDataEditorAction,
  canSave,
  dataEditorReducer,
  formatDataValue,
  initialDataEditorState,
  parseDataDraft,
} from '@dltech/atlas-client/artifacts'

let state = dataEditorReducer(initialDataEditorState, {
  type: EDataEditorAction.Loaded,
  key: 'model',
  saved: formatDataValue({ effort: 'high' }),
})
state = dataEditorReducer(state, { type: EDataEditorAction.Edited, draft: '{"effort":"low"}' })
const parsed = parseDataDraft(state.draft)
if (parsed.ok && canSave(state)) await save({ key: state.key, value: parsed.value })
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
