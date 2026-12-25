# @dltech/atlas-wire

`apps/api` and its clients share HTTP request and response schemas and constants through this package.

## Owns

- The HTTP request and response schemas that the API and its clients share.
- The pod boot progress events and the pod status.

## Does not own

- Event ids and event body shapes. `@dltech/atlas-core` owns them, and its branders make the ids.
- The thread record and its writes. `@dltech/atlas-control` owns them.
- Client state and the transcript. `@dltech/atlas-client` owns them.

## Entry points

| Import                   | Use it for                                                                                                                                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-wire`     | The full contract: every payload schema.                                                                                                                                                                                                                                        |
| `@dltech/atlas-wire/web` | The browser-safe subset. It omits the server and pod schemas, such as the composer upload, session stream, pod lease and signing key schemas. Only this entry gives the settings registry and its codec, the pinned models, the sandbox sizes and the desktop navigation names. |

## Capabilities

### Address a thread

- `threadIdWireSchema`: a nonempty thread id.
- `saidImageWireSchema`, `saidFileWireSchema`: an image or a file that a message carries.

### Share an HTTP payload

- `projectRecentCommitsSchema` carries the recent commits on a project's branch, including authors, commit dates, signature verification, check rollups and GitHub links.

- `sessionStreamFollowInputSchema` requires `sessionId`. The client can also send `threadId`. `protocolVersion` controls which view parts the server sends. `surface` (`EStreamSurface`) names the client kind, and the API records it as the last surface of the session. Without `surface`, the API uses `web`. Web clients derive `browser` (`EStreamBrowser`) from the user agent. Import these enums and `EStreamCacheOutcome` from `@dltech/atlas-protocol`.
- Follow telemetry is optional. Use `cache` (`EStreamCacheOutcome`) for the result and `degraded` for the boolean flag. Timing and count fields such as `hydrateMs` and `writeFailures` require non-negative integers. Limit each `writeError` and `hydrateError` name to 64 characters. `cacheStore` takes a UUID, and the server drops an invalid one without rejecting the request.
- The follow input resumes from an optional `afterSeq` and `afterHash`, and `afterHash` requires `afterSeq`. The server compares `tailViewKey` with its session view key, and opens a tail only when the keys are equal. The retired `tailViewVersion` still parses and never opens a tail.
- `threadMessageRequestSchema`, `threadMessageReplySchema`: the send of a message to a thread.
- `composerUploadPresignInputSchema` takes `name`, `size` and `mediaType`. `composerUploadPresignReplySchema` gives the `upload`, its `uploadUrl` and `validUntil`. `saidUploadWireSchema` requires a UUID for `uploadId`. A file can have any non-negative integer `size`. Files over 100 MiB use multiple parts instead of one PUT.
- `attachmentWireSchema`: one attachment of a message, whose `content` is inline data, an upload or stored media. A message carries at most 20, with at most 14,000,000 inline characters in all.
- `composerUploadPreviewInputSchema` takes `uploadId` and `name`. `composerUploadPreviewReplySchema` gives the context viewer's `ContextMirrorFile` (from `@dltech/atlas-protocol`) as `file` and its `pathname`.
- `composerUploadDownloadInputSchema` takes `threadId` and `pathname`. Set `forceDownload` to request a copy even after the preview URL expires.
- `beginGoogleLinkInputSchema`, `beginGoogleReauthInputSchema`, `beginGoogleReplySchema`: authenticated Google account linking and fresh PKCE confirmation begins. `authorizeDesktopInputSchema.googleReauth` and `exchangeDesktopCodeInputSchema.requireGoogleReauth` are optional so released Mac and TUI sign-in requests remain valid. A Google reveal sets `requireGoogleReauth: true` so a normal login grant cannot be substituted.
- `identityConfirmationMethodsSchema`, `identityConfirmationInputSchema`, `identityConfirmationSentSchema`, `identityConfirmationConfirmedSchema` and `EIdentityConfirmationMethod`: the identity confirmation contract. `methods` reports `{ password, emailCode, email }`, `sendEmailCode` answers `{ sent: true }`, and `confirm` takes either a password or a six-digit emailed code and answers `{ confirmed: true }`.
- `dictationTokenReplySchema`: the single-use Gateway transcription token a phone dictates with,
  with the socket `url` it opens and the `DICTATION_MODEL` it is bound to. The API mints it with the caller's own AI Gateway key. Without one it refuses with `DICTATION_NEEDS_GATEWAY_KEY_CODE` and `DICTATION_NEEDS_GATEWAY_KEY_NOTICE`.
- `dictationAvailabilityReplySchema`: `{ available }`, true when the caller holds an AI Gateway key. A surface shows dictation only when it is true.
- `speechSynthesizeInputSchema` (`{ text, voice }`, text of `SPEECH_MAX_TEXT_CHARS` at most), `speechSynthesizeReplySchema` (`{ url, cached }`): one sentence of a reply read aloud. `SPEECH_MODEL` names the MAI Voice model and the URL is a presigned blob the player fetches without a header. A caller with no AI Gateway key is refused with `SPEECH_NEEDS_GATEWAY_KEY_CODE` and `SPEECH_NEEDS_GATEWAY_KEY_NOTICE`.
- `speechAvailabilityReplySchema`: `{ available }`, true when the caller holds an AI Gateway key. A surface shows the speaker only when it is true.
- `testflightLatestBuildInputSchema`, `testflightLatestBuildReplySchema`: `{ buildNumber }`, the newest TestFlight build number every tester can install. It is `null` when the API has no App Store Connect key or cannot reach Apple. The iOS app prompts an update in TestFlight when its own build number is lower.
- `providerSignInBeginInputSchema`, `providerSignInBeginSchema`: begin a provider sign-in. The
  reply is one of the `EProviderSignInFlow` flows: `paste-code`, `device-code` or `loopback`. A
  client asks for `loopback` with a `redirectUri`.
- `providerSignInCompleteInputSchema`, `providerSignInPollInputSchema`, `providerSignInPollSchema`:
  finish a flow with a `code`, and poll an attempt. A poll answers `EProviderSignInPoll`
  `pending`, `expired` or `complete` with the account.
- `mcpOauthBeginInputSchema`, `mcpOauthBeginResultSchema`: begin the OAuth sign-in of an MCP server.
  `surface` (`EMcpOauthReturnSurface`, `web` or `desktop` on this input) and `screen`
  (`mcpOauthScreenSchema`) name where the browser returns. The result is a `redirect` with
  `authorizationUrl`, `connected` (the server already holds a working grant), or `unsupported`.
- `mcpOauthBeginForSessionInputSchema`: begin the sign-in of a session's MCP server by name, from
  a transcript card. It takes `sessionId`, `server`, and optionally `surface`
  (`EMcpOauthReturnSurface`: `web`, `desktop`, `ios` or `tui`) and the loopback `port` of a
  desktop or terminal. It answers `mcpOauthBeginResultSchema`.
- `mcpOauthServersInputSchema`, `mcpOauthServersResultSchema`: the servers of a project or a group,
  each with an `EMcpOauthGrantStatus`: `connected`, `expired` or `none`.
- `mcpOauthAccessInputSchema`, `mcpOauthAccessResultSchema`: the access token for a server url, or
  `needs-auth`. `rejectedAccessToken` names a token that the server refused.
- `mcpServerSchema`, `mcpServerIconSchema`, `McpServerIconWire`: a configured MCP server, with its
  optional `icon`: a `light` and a `dark` url. `lightEdge` or `darkEdge` is true when that variant
  nearly blends into the page, and the surface draws an edge around it.
- `scopedMcpServerMoveSchema`, `ScopedMcpServerMove`: `mcpServers.move` takes the server's `name` and
  scope, and the `target` scope. The server keeps its sign-in.
- `modelsResponseSchema`: the model list of the providers, with the live error.
- `classifierTestOutputSchema`: the outcome of a classifier connection test, a pass with its model
  and duration or a fault with its detail.
- `commandSkillWireSchema`, `CommandSkillWire`: a skill name and summary with optional argument hint and aliases. `skillCatalogueReplySchema` lists these skills with an optional origin per skill.
- `skillSummarySchema`, `skillLayersSchema`: list and layered skill summaries. `skills.list` and
  `skills.layered` never wait for usage. `usagePending: true` means the `usage` object is a
  compatibility placeholder (`usedCount: 0`, `lastUsedAt: null`), not a measured zero.
  Older clients can still read `usage` without crashing; newer clients show an empty usage cell
  until `skills.usage` returns. The optional marker also accepts replies from older servers.
- `skillUsageRequestSchema`, `SkillUsageRequest`, `ESkillUsagePeriod` (`7d`, `30d`, `all`),
  `skillUsagePeriodSchema`, `DEFAULT_SKILL_USAGE_PERIOD`: `skills.usage` takes the scope of
  `skills.list` plus an optional `period`. A request without one counts the last 30 days.
- `skillUsageReplySchema`, `SkillUsageReply`: `skills.usage` returns
  `{ usage: { [skillName]: { usedCount, lastUsedAt } } }`, counted over the requested period.
  Personal usage includes built-ins. Each inherited layer loads its own scope. A failed usage
  query must not fail a skills list.
- `memorySummarySchema`, `memoryEntrySchema`, `memoryListSchema`: the memory rows of a list and a
  read.
- `memoryPutSchema`, `memoryEditSchema`, `memoryKeySchema`: the memory write and edit payloads. A
  key names its `project` for a project scope or its `groupId` for a group scope, and `EMemoryScope`
  is `global`, `group` or `project`.
- `artifactCreateInputSchema`, `artifactCreateOutputSchema`, `artifactSummarySchema`: mint an
  artifact from its unique `name`, and the summary that every artifact reply carries.
- `artifactEntrySchema`, `artifactBeginPublishInputSchema`, `artifactBeginPublishOutputSchema`,
  `artifactCommitPublishInputSchema`, `artifactCommitPublishOutputSchema`: a publish in two steps.
  The begin takes the files of the artifact and answers a token, a version and the uploads that it
  still needs. The commit stores the spec and the log, at most `ARTIFACT_LOG_MAX_CHARS` characters.
- `artifactRouteSchema`, `artifactServeSchema`: the route that the edge serves for an artifact,
  `static`, or `worker` with its `main` file, and the `spa` flag with its optional `notFound` file.
- `artifactGetOutputSchema`, `artifactListOutputSchema`, `artifactSourceExportOutputSchema`,
  `artifactUnpublishOutputSchema`: the detail with its build, the list, the source export and the
  unpublish.
- `artifactDataListInputSchema`, `artifactDataListOutputSchema`, `artifactDataKeyInputSchema`,
  `artifactDataGetOutputSchema`, `artifactDataSetInputSchema`, `artifactDataSetOutputSchema`,
  `artifactDataDeleteOutputSchema`, `artifactDataEntrySchema`: the JSON store of one artifact,
  addressed by `subdomain` and `key`. One value holds at most `ARTIFACT_DATA_VALUE_MAX_BYTES`.
- `MEMORY_STALE_REVISION_CODE`, `MEMORY_EDIT_NO_MATCH_CODE`, `MEMORY_EDIT_AMBIGUOUS_CODE`: the
  memory error codes. `@dltech/atlas-core` owns these, and wire re-exports them.
- `accessScopeSchema`, `accessGrantSchema`, `accessGrantSaveSchema`, `accessGrantMoveSchema`,
  `accessGrantRelocateSchema`: a grant at personal, group or project scope, the secrets and files it
  holds, its writes, and its move to another layer. `EAccessScope` and `EAccessMemberKind` name the
  scopes and the member kinds.
- `fileMountSummarySchema`, `projectFileMountSetSchema`, `personalFileMountSetSchema`: a file mount
  a sandbox gets, with its mode. A personal mount path must start with `~/` or `@/`.
- The GitHub repo, sign-in and PR stream schemas (`githubRepoSchema`, `githubPrStreamFrameSchema`
  and kin). `@dltech/atlas-core` owns them, and wire re-exports them.
- `githubRepoTrackingInputSchema`, `githubRepoTrackingOutputSchema`: coverage per repository from
  `github.repoTracking`, with the App install url for a polled repository the user has not
  dismissed. `githubDismissAppInstallNoticeInputSchema` is the input of the dismiss mutation.

### Layer a project group

A project group sits between the personal and the project scope: a user-owned set of projects whose
settings, grants, skills and MCP servers apply to each project in it. `projectSchema` carries
`groupId`, which is null while the project belongs to no group.
- `projectSchema.photoUrl`: the public URL of the project's square photo, null or absent when it
  has none. `projectMoveSchema` moves one project before `beforeProjectId`, or to the end with
  null. `projectPhotoSetSchema` uploads a photo as base64 `data` of at most
  `MAX_PROJECT_PHOTO_UPLOAD_BYTES` bytes.
- `projectGroupSchema`, `projectGroupListSchema`: a group with the ids of its projects.
- `projectGroupSaveSchema`, `projectGroupKeySchema`, `projectGroupAssignSchema`: create or rename by
  `id`, name one by `id`, and move a project into a group, or out of every group with a null
  `groupId`.
- `groupInstructionSchema`, `groupInstructionSaveSchema`: the one instruction document of a group
  and its save, at most `GROUP_INSTRUCTION_CHAR_LIMIT` characters.
- `EConfigLayer`, `configLayerSchema`: the four layers from lowest to highest, `built-in`,
  `personal`, `group` and `project`. `@dltech/atlas-core` owns the enum, and wire re-exports it.
- `configLayerOwnerSchema`: the id and name of the row a layer comes from.
- `accessGrantLayeredListSchema`: a scope's grants one layer at a time, lowest to highest, each
  secret and file carrying the layer that overrides it. `layeredSettingsSchema` answers the same for
  settings, from `projectResources.layeredSettings` and `groupResources.layeredSettings`.
- `groupIdInputSchema`, `groupSecretSetSchema`, `groupFileMountSetSchema`,
  `groupSettingsPatchSchema`: the writes of a group's secrets, files and settings.

### Provision a sandbox

- `EBootStep`, `EBootStepState`, `EBootStepOutcome`, `BOOT_STEP_ORDER`: the boot progress the pod
  reports. `@dltech/atlas-core` owns them, and wire re-exports them.
- `BOOT_STEP_EVENT_TYPE`: the event that carries one boot step. `bootStepEventSchema` is its body.
- `createBootReporter({ sink, log? })`: returns a `BootReporter`. `report(event)` queues an event.
  `track({ step, work, detail?, outcomeOf? })` reports `running`, then `done` or `error`. `flush()`
  waits for delivery. `NOOP_BOOT_REPORTER` reports nothing.
- `bootStepsPostSchema`: the batch of at most 50 steps that a pod posts. `foldBootSteps(events)`:
  the last status of each step.
- `recordedBootStepSchema`, `bootAttemptsOf(steps)`, `latestBootAttemptOf(steps)`: the stored steps,
  split into boot attempts by the `provision` step.
- `podStatusSchema`, `EPodState`: the state, resources and boot steps of a pod.
  `podResizeInputSchema` and `podResizeReplySchema` resize its vCPUs.

## Usage

Parse the skill catalogue response as in `apps/web/src/features/threads/data/skill-catalogue-api.ts`:

```ts
import { skillCatalogueReplySchema } from '@dltech/atlas-wire/web'

export function readSkillCatalogue(response: unknown) {
  return skillCatalogueReplySchema.parse(response)
}
```

## Rules

- Import `@dltech/atlas-wire/web` in a browser bundle. It is the browser-safe subset; do not import
  the root subpath there.
- `apps/api` sets `moduleResolution: Bundler` and reads the `types` entry, which points at `src`.
  The package also builds with its own `tsconfig.build.json` to `dist/`. Turbo builds it before the
  typecheck or test of a dependent. To build it alone, run
  `bun run build --filter @dltech/atlas-wire`.

## See also

- `docs/decisions/0017-wire-protocol-skew.md`: the protocol skew rules that let a newer peer talk down to an older one.
