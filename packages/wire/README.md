# @dltech/atlas-wire

The contract that crosses a seam. It holds the websocket channel frames, the HTTP request and
response payloads, and the constants that both sides must agree on. `apps/api` and every client
read it.

## Owns

- The channel frames: `serveFrameSchema`, `clientFrameSchema`, `encodeFrame`, `decodeServeFrame` and
  `decodeClientFrame`.
- The protocol handshake: `CHANNEL_SUBPROTOCOL`, `CHANNEL_PROTOCOL_VERSION`,
  `CHANNEL_PROTOCOL_MIN_VERSION`, `protocolSkewOf` and `negotiatedProtocolOf`.
- Capability negotiation: `ECapability`, `capabilitySetOf`, `supports` and the downgrade helpers.
- The HTTP request and response schemas that the API and its clients share.
- The pod boot progress events and the pod status.
- The channel ticket that a client presents to a pod.

## Does not own

- Event ids and event body shapes. `@dltech/atlas-core` owns them, and its branders make the ids.
- The thread record and its writes. `@dltech/atlas-control` owns them.
- Client state and the transcript. `@dltech/atlas-client` owns them.

## Entry points

| Import                   | Use it for                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-wire`     | The full contract: frames, payload schemas, capabilities and channel tickets.                                                                                          |
| `@dltech/atlas-wire/web` | The browser-safe subset: thread, session, project, project group, settings, model, memory, MCP, secret, file, access grant, artifact, GitHub and notification schemas. |

## Capabilities

### Speak the channel

- `serveFrameSchema`, `clientFrameSchema`, `ServeFrame`, `ClientFrame`: the frame unions.
- `EServeFrame`, `EClientFrame`, `EClientRequest`: the frame and request kinds.
- `encodeFrame(frame)`, `decodeServeFrame(raw)`, `decodeClientFrame(raw)`: the JSON helpers. A
  decode returns `null` for an unknown frame.
- `CHANNEL_PROTOCOL_VERSION` (33), `CHANNEL_PROTOCOL_MIN_VERSION` (29): the newest and oldest
  protocol this build speaks.
- `protocolSkewOf(peer)`, `negotiatedProtocolOf(peer)`: the overlap of two protocol ranges.
- `bearerSubprotocolOf(token)`, `tokenFromSubprotocols(list)`: the token in the subprotocol.
- `mintChannelTicket({ serveToken, threadId, ttlSeconds, nowMs })`,
  `channelTicketThread({ serveToken, ticket, nowMs })`, `channelTicketValid`: a ticket that is
  signed with the serve token and names one thread. A thread read returns `null` for a bad ticket.

### Negotiate a capability

- `ECapability`: the named capabilities, for example `attachments` and `model-availability-controls`.
- `capabilitySetOf(advertised)`, `supports({ capabilities, capability })`, `SERVE_CAPABILITIES`.
- `downgradeServeFrame({ frame, capabilities })`, `downgradeRoster`, `downgradeAgentOutcome`,
  `downgradeTurnOutcome`: the older-peer forms of a frame.

### Share an HTTP payload

- `sessionStreamFollowInputSchema` accepts optional `cache` (`EStreamCacheOutcome`), boolean `degraded` and non-negative integer `hydrateMs`, `writeFailures`, `skippedEvents` and `unreadableBase` telemetry alongside the session cursor, and the `writeError` and `hydrateError` error names of 64 characters at most, plus an optional `browser` (`EStreamBrowser`) the web client fills from its user agent, and an optional `cacheStore` (`streamCacheStoreSchema`), the UUID of the client's local cache store, dropped when it is not UUID-shaped. It also accepts `tailViewKey`, which the server compares with its session view key to open a tail, and the retired `tailViewVersion`, which never opens one, plus `protocolVersion`, the stream protocol the client speaks, which gates the view parts the server sends back.
- `threadMessageRequestSchema`, `threadMessageReplySchema`: the send of a message to a thread.
- `beginGoogleLinkInputSchema`, `beginGoogleReauthInputSchema`, `beginGoogleReplySchema`: authenticated Google account linking and fresh PKCE confirmation begins. `authorizeDesktopInputSchema.googleReauth` and `exchangeDesktopCodeInputSchema.requireGoogleReauth` are optional so released Mac and TUI sign-in requests remain valid. A Google reveal sets `requireGoogleReauth: true` so a normal login grant cannot be substituted.
- `identityConfirmationMethodsSchema`, `identityConfirmationInputSchema`, `identityConfirmationSentSchema`, `identityConfirmationConfirmedSchema` and `EIdentityConfirmationMethod`: the identity confirmation contract. `methods` reports `{ password, emailCode, email }`, `sendEmailCode` answers `{ sent: true }`, and `confirm` takes either a password or a six-digit emailed code and answers `{ confirmed: true }`.
- `dictationTokenReplySchema`: the single-use Gateway transcription token a phone dictates with,
  with the socket `url` it opens and the `DICTATION_MODEL` it is bound to. The API mints it with the caller's own AI Gateway key. Without one it refuses with `DICTATION_NEEDS_GATEWAY_KEY_CODE` and `DICTATION_NEEDS_GATEWAY_KEY_NOTICE`.
- `dictationAvailabilityReplySchema`: `{ available }`, true when the caller holds an AI Gateway key. A surface shows dictation only when it is true.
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
- `modelsResponseSchema`: the model list of the providers, with the live error.
- `classifierTestOutputSchema`: the outcome of a classifier connection test, a pass with its model
  and duration or a fault with its detail.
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
- `EConfigLayer`, `configLayerSchema`: the five layers from lowest to highest, `built-in`,
  `personal`, `group`, `project` and `repo`. `@dltech/atlas-core` owns the enum, and wire re-exports
  it.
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

Encoding a frame for a peer:

```ts
import {
  downgradeServeFrame,
  encodeFrame,
  type CapabilitySet,
  type ServeFrame,
} from '@dltech/atlas-wire'

export const encodeForPeer = (args: { frame: ServeFrame; capabilities: CapabilitySet }): string =>
  encodeFrame(downgradeServeFrame(args))
```

From `apps/web/src/features/shell/thread-pull-requests.ts`:

```ts
import type { PrStateWire, WireThread } from '@dltech/atlas-wire/web'

export function threadPullRequestsOf(args: {
  thread: WireThread
  teammates: readonly WireThread[]
  collapsed: boolean
  states: readonly PrStateWire[]
  family?: readonly WireThread[]
}): PullRequestEntry[]
```

## Rules

- Add a capability for an additive change. Do not bump `CHANNEL_PROTOCOL_VERSION`. Bump it only for
  a changed frame shape.
- Keep the previous protocol in `CHANNEL_PROTOCOL_MIN_VERSION` until no sandbox runs it.
  `scripts/check-wire-skew.ts` fails a change that drops the protocol the base spoke.
- Import `@dltech/atlas-wire/web` in a browser bundle. Do not import the root subpath there. It
  loads `node:crypto` for the channel ticket.
- `apps/api` sets `moduleResolution: Bundler` and reads the `types` entry, which points at `src`.
  The package also builds with its own `tsconfig.build.json` to `dist/`. Turbo builds it before the
  typecheck or test of a dependent. To build it alone, run
  `bun run build --filter @dltech/atlas-wire`.

## See also

- `docs/decisions/0017-wire-protocol-skew.md`: the capability and skew rules, with the incident that
  forced them.
- `packages/wire/src/capabilities.ts`: the capability list and its comments.
