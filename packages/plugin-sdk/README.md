# @dltech/atlas-plugin-sdk

The contract a plugin implements, and the composer that merges plugins into one session. A plugin
author reads this package first. Every plugin in `plugins/*` builds its slots with the types here.

## Owns

- The plugin shape: seven slots, `definePlugin` and the composer `composePlugins`.
- The pod tier: the pod context, the pod slot, its capabilities and pod resources; the control and
  client tier slot types.
- The capability types: crew, messages, classifier, analytics, sessions, worktrees, routines,
  the backlog, subscriptions, artifacts and MCP control, each with an `EMPTY_*` default.
- The provider-neutral `SubscriptionTool` that a plugin builds with its own providers and hooks.

## Does not own

- Which plugins load, and the call to the composer: the plugin registries that Rules lists.
- The event and view engines: `@dltech/atlas-core`.
- The command contract: `@dltech/atlas-commands`.

## Entry points

| Import                             | Use it for                                                |
| ---------------------------------- | --------------------------------------------------------- |
| `@dltech/atlas-plugin-sdk`         | The slots, `definePlugin`, `composePlugins` and types.    |
| `@dltech/atlas-plugin-sdk/testing` | A fixture plugin, and `podControlStub` for a plugin spec. |

## The slot contract

A plugin is a `definePlugin({...})` value with a `name` and all seven slots. A missing slot throws
`MissingPluginSlotError`, so a plugin cannot half-declare itself.

| Slot        | Type                        | What it carries                                         |
| ----------- | --------------------------- | ------------------------------------------------------- |
| `events`    | `readonly z.ZodType[]`      | The event bodies the plugin adds to the log schema.     |
| `views`     | `readonly PluginViewFold[]` | The fold from events to a view that a surface reads.    |
| `commands`  | `readonly Command[]`        | Session commands, built with `defineCommand`.           |
| `pod`       | `PodSlot`                   | Tools, hooks, prompt fragments, commands, resources.    |
| `control`   | `ControlSlot`               | Append hooks and control commands on the control plane. |
| `client`    | `ClientSlot`                | Client hooks that say which events a view cares about.  |
| `transport` | `'none'` or `'stream'`      | Whether the plugin needs a live stream to a surface.    |

Split the slots into tier files (`src/core`, `src/pod`, `src/control`, `src/client`), with one export
subpath for each tier.

### The events slot

Each schema in `events` declares one event body. Add the body type to the `PluginEventBodies`
interface of `@dltech/atlas-core` with module augmentation beside the schema:

```ts
import { z } from 'zod'

export type ProbeObserved = { type: 'probe-observed'; label: string }
declare module '@dltech/atlas-core' {
  interface PluginEventBodies {
    'probe-observed': ProbeObserved
  }
}
export const probeObservedSchema = z.object({
  type: z.literal('probe-observed'),
  label: z.string().min(1),
})
```

### The pod slot

A `PodSlot` declares:
- `tools(ctx)` and `hooks(ctx)`: the `ToolDefinition` values and `HookRegistrations` from core. `mergeHooks` combines each phase in plugin order.
  An `afterTool` hook may key its `additionalContext` with `contextKey: call.callId`.
- `prompts`: the `PromptFragment` values the plugin adds to the system prompt.
- `commands(ctx)`: a map from inbox kind to `CommandHandler`, each closing over the pod context; a duplicate kind throws.
- `resources`: the `PodResource` values the plugin loads, such as a skill directory.
- `slash(ctx)`: the `PodSlash` source (`names()`, `load({name, argumentText})`); at most one plugin.
- `childDeny`: tool names a sub-agent may not call.
- `onDaemonEvent(frame)` handles a daemon event; `onDaemonReady({ctx, hello})` runs once per daemon boot, and `hello` holds `bootId` and `restart`. `onDaemonRelinked({ctx})` runs each time the link to the same daemon boot comes back; the daemon drops its events while the link is down, so read again what an event would have told you.

`ctx` is a `PluginPodContext`. It gives `sessionId`, `workspaceDirectory`, `additionalRepoDirectories` (the clones of the project's additional repositories), `env()`, `append(drafts)`,
`notify(event, {key})`, `view(name)`, `history()`, `events()`, `call(op)`, `live(frame)`, `onDaemonEvent(listener)`,
`daemonCapabilities()`, `log`, and the capabilities `control`, `crew`, `messages`, `classifier`,
`analytics`, `sessions`, `worktrees`, `resources`. `ctx.bot` is a `PodBot`, set only in a session
whose publisher is the Atlas bot: `bot.access({repo})` answers an installation token scoped to that
repository with the permissions it holds, or `{ok: false, reason}` to show the model as it is. `ctx.callAnswer(key)` asks the daemon whether it still runs a call, finished it or never saw it, and is `undefined` when the daemon did not answer. `ctx.daemonCapabilities()` names the op groups the
daemon of this pod advertises, such as `mcp.request`; read it at call time, because the link says
hello after the first call. `ctx.analytics.capture({event, properties, links})` sends one product event for the
session's user. The host adds `session_id` and `thread_id`, or with `links: EAnalyticsLinks.Hashed`
the hashes `session_hash` and `thread_hash`.

`ctx.sessions.list({allProjects, includeArchived})` answers a `SessionRoster`. It holds the caller's
project, the projects of the listed sessions and the `SessionBrief` rows, each with its `project`.
`sessions.archive` answers a `SessionArchive`: `archived` with the session's `title` (which may be null), or a `refused` reason.
`sessions.rename({title})` renames the caller's own session and throws when the title is refused.
`ctx.view<T>(name)` reads the fold of a host view in constant time and never touches the log. A
host view is a `PluginViewFold` that a plugin lists in the optional `hostViews` slot (or the core
lists: `resources` and `latch`, built by `hostViewsOf({ hostViews, resources })`). The host folds
it with the rest of its state, stores it in the checkpoint and keys the checkpoint by the
state its fold produces (`foldKeyOf`), so a change to a fold moves the key with no number to bump.
A view that reads an event the core corpus lacks (a plugin's own event type) lists `probes`, short
logs whose last event the view folds; the API spec for the registered views fails when a view
changes nothing in the corpus. By default a view sees the events that
`ctx.events()` lists; `events: EPluginViewEvents.Visible` limits it to the visible ones. Keep each
state small, JSON-safe and free of `undefined`: it enters the checkpoint.
`ctx.history()` resolves to the whole log after the host hydrated it, which reads every page below
the window; call it only where a reader truly needs history (a lookup by id, an analytics pass) and
read `ctx.events()` after it resolved. `ctx.events()` throws `LogNotHydratedError` before that.
`@dltech/atlas-plugin-sdk/testing` has `podLogOf({ views, events })` for a spec context, and
`viewLogOf`, `foldedViewOf`, `listedByContext`, `visibleOf` to prove a view against its old reader.
`ctx.crew` is a `PodCrew`: `spawn` with a `group` wakes the parent once, after every member ends,
`report({text, attachments?})` answers the parent, and `say`, `stop`, `list` and `resume` act on one sub-agent.
`stop({agentId, by?})` records who asked: `EKilledBy.User` for the operator, the model when `by` is absent.
`setModel({agentId, choice})` moves one sub-agent to another model from its next model call, and answers `false` for an unknown id.
`ctx.messages` is a `PodMessages`: `send({to, text, files?})` delivers a message, and `to` takes an
agent id or `PARENT_ADDRESS`. `files` names sandbox paths the host uploads before delivery, so the
receiver keeps them after the sender is gone.
`ctx.control` is a `PodControl`: `exposePort({port})`, `settingsVersions()`, `memory`,
`gateway` (`apiKey()`, `imageModel()`), `mcp`, `routines`, `backlog`, `artifacts`, `subscriptions`.
`ctx.classifier.classify` takes an optional `purpose` (`EModelPurpose`) that tags the host's
`model.call` span.

`ctx.modelCalls` is the optional `PodModelCalls` port for a model call the plugin makes itself.
`traced({call, provider, model, run})` runs `run(report)` inside one `model.call` span with
`call.purpose` and `call.threadId`; `run` passes the token usage to `report`. Read it through
`modelCallsOf(ctx)`, which falls back to `EMPTY_MODEL_CALLS` (runs `run` and records nothing).

`ctx.subAgent` is present only for a sub-agent: `agentId` identifies it, and `appendToParent(drafts)` records bookkeeping on the main thread without a notice.

`ctx.runtime` is the optional `PodRuntimeScope` supplied by a host. The main thread and all its
sub-agents share it. `shared(factory)` constructs one ephemeral resource per factory per held
runtime. The factory receives session-level `call`, `live`, `log`, `onDaemonEvent`, `onReset` and
`onDispose` ports. These listeners outlive individual threads. A changed daemon boot calls `reset()`;
runtime release calls `dispose()`, which removes subscriptions and invalidates resources. Keep tool
read cursors and durable facts outside this scope. Without a host scope, build one with `new PodRuntimeScope(ctx)`. It serves that one context only.

A handoff may run a tool body again, so a port that changes something names it first.
`crew.spawn`, `sessions.spawn`, `messages.send`, `routines.*`, `backlog.*`, `memory.edit` and every artifact
change (`create`, `beginPublish`, `commitPublish`, `delete`, `data.set`, `data.delete`) key it by the step
key; `sessions.archive`, memory writes and deletes, `exposePort`, `subscriptions`, worktrees by
path, `notify` by its key and a `fact-recorded` draft are keyed by address or name. `notify`
dedupes by its key only within the last 200 inbox entries of the destination session. `mcp`,
`analytics`, `placeContextFiles`, `prepare` and any other draft run again on every replay.

### The control and client slots

`ControlSlot` holds `hooks` and `commands` (a map of control command handlers). An append hook runs
inside the append transaction with a stamped `RecordEvent`, adds a transactional side effect, and
cannot rewrite the event. `ClientSlot` holds `hooks` with a `name` and an `appliesTo(event)`
predicate, and optional `entryFolds`.

### Load a resource

A `PodResource<T>` needs a `name`, a `schema` and a `load({ctx, directory, signal})`. Read the value with `readResource({ctx, resource})`. To refresh it, call `ctx.resources.reload(name)` on the `PodResources` port.
- For file changes, return a `ResourceWatch` from `watch(directory)` with `roots` and optional `basenames`. Use `stale(value)` to flag an obsolete value.
- If `announce(value, ctx)` returns events to append, list their types in `announces`.
- Set `background` to let the step proceed before the load finishes. With `awaitsCloudChange`, the first step waits up to 5 s for a refresh after a Cloud change.
- A resource with `awaitsCloudChange` and no `watch` reloads after a Cloud change while the sandbox can still be waking. If a part of `load` needs the sandbox, await `sandboxReady` before that part. It is absent when there is nothing to wait for, and it also settles when the sandbox did not answer.
- Use `cloud: [ECloudSetting.McpServers]` to follow MCP settings. Resources can also follow `ECloudSetting.Skills` and `ECloudSetting.PersonalInstructions`. Compare `ctx.control.settingsVersions()` with `UNVERSIONED_SETTINGS`. The host pushes Cloud file mounts and the signing key directly to the sandbox. Do not follow `ECloudSetting.Files` or `ECloudSetting.Signing` in a resource.
- A tool declares the settings it changes with `cloudSettingsChangedBy(input)`. After a successful call, the host reloads each affected resource before it returns the result.

## Capabilities

- `definePlugin({name, ...slots})`, `Plugin`, `PluginSlots`: validate the slots and freeze them.
- `composePlugins(plugins)`: the `ComposedPlugins`. Two plugins may not register the same tool,
  prompt fragment, resource or command name. Collect `entryFolds` yourself, as the web registry does.
- `composePod(pods)`: the `ComposedPod` of the merged pod slots.
- `composePodCommands({factories, ctx})`: the merged pod commands. Each `PodCommandFactory` in
  `factories` builds the map of one plugin. The result is an empty map when `ctx` is absent, so pass
  `ctx` to get the commands.
- `eventSchemaOf(plugins)`, `eventTypesOf(plugins)`: the decoder and the type list for a session.
- `crossLatch({ctx, name, level, mayFire})`: fire a level-triggered latch once, and record it.
- `MacOfflineError`, `PodMcpProxy*`, `McpToken` (`EMcpToken`): the Mac proxy and `mcp.token`. A
  token answer is `granted`, `sign-in`, `refused` (the provider's reason, kept until a new attempt)
  or `unavailable`.
- `PodMcpControl` and `EMPTY_MCP_CONTROL`: `token`, `icon`, `begin`, `proxy` and `task` for one MCP server. `task(PodMcpTaskStart)` records a task the server answered a call with, so the control plane follows it after the turn ends.
  `begin({name, url})` starts a sign-in and answers `McpSignInBegin`: a link with an optional
  `expiresAt`, or a refusal with a `reason`. `icon({name, layer, url, serverInfo})` answers the URLs
  of the server's light and dark icons, which the API resolves and caches, or `undefined`.
- `PodRoutines` and `EMPTY_ROUTINES`: the `routine` tool's port. `folder({routineId})` answers a
  `PodRoutineFolder`: `{ own: true }` for the routine this session is a run of, else a read-only
  `FolderAccess` to the folder of a routine of the project. Its `kpis` member is a
  `PodRoutineKpis` (default `EMPTY_ROUTINE_KPIS`), the `routine_kpi` tool's port: `list`,
  `define`, `change`, `record` and `remove`. Each takes an optional `routineId`; without one the
  port acts on the routine that this session is a run of. Its `factory` member is a `PodFactory`
  (default `EMPTY_FACTORY`), the `factory` tool's port: `read`, `turnOn`, `turnOff`, `change` and
  `addJob`, for the project of the session. `PodFactoryTurnOnInput`, `PodFactoryChangeInput` and
  `PodFactoryAddJobInput` are its inputs.
- `PodBacklog` and `EMPTY_BACKLOG`: the `backlog` tool's port, for the project of the session.
  `list`, `read`, `add`, `update`, `claim`, `release` and `ask`. A refused change answers a
  `BacklogOutcome` with `ok: false`; it does not throw. `EBacklogRoutineWord` names the `routine`
  values `all` and `none`.
- `PodArtifacts` and `EMPTY_ARTIFACTS`: the artifact tools' port. `create({name})`,
  `beginPublish({name, files})`, `commitPublish(commit)`, `source({name})`, `delete({name})` and
  `list()`, plus
  `data` (`list`, `get`, `set`, `delete`) over the JSON store that every visitor of the page
  shares. Its types are `PodArtifact`, `PodArtifactFile`, `PodArtifactPublish`,
  `PodArtifactUpload`, `PodArtifactCommit`, `PodArtifactDataEntry` and `PodArtifactData`.
  `PodArtifactPublish` carries an optional `previewUploadUrl`: when the server answers one, the
  pod captures a JPEG of the committed page and uploads it there, best effort.
- `EMPTY_*` (`EMPTY_POD`, `EMPTY_CONTROL`, `EMPTY_CLASSIFIER`, `EMPTY_ANALYTICS`, ...): the
  default a tier spreads.
- `SubscriptionTool`: the `subscription` tool's shared schema, action dispatch and concurrency
  rule. Build it with `new SubscriptionTool({description, list, subscribe, unsubscribe})`: `list`
  and the `subscribe`/`unsubscribe` hooks answer a `ToolOutcome`, and `subscribe` receives
  `{provider, target, cwd, signal}` with `target` as `''` when the model omits it. The tool's own
  providers, target resolution and result text stay in the plugin. `ESubscriptionAction` names the
  actions, and `subscriptionInputSchema` is the strict input schema.

## Usage

```ts
import { definePlugin, type PodSlot } from '@dltech/atlas-plugin-sdk'
import { shellsClient } from '@dltech/atlas-plugin-shells/client'
import { shellsControl } from '@dltech/atlas-plugin-shells/control'
import { shellsCoreSlots } from '@dltech/atlas-plugin-shells/core'
import { shellsPod } from '@dltech/atlas-plugin-shells/pod'

const shells = definePlugin({
  name: 'shells',
  ...shellsCoreSlots,
  pod: shellsPod satisfies PodSlot,
  control: shellsControl,
  client: shellsClient,
  transport: 'stream',
})
```

## Rules

- Spread an `EMPTY_*` value for a slot that contributes nothing.
- Import the pod tier in pod code only. It opens the session's sandbox and reads its files.
- Register a new plugin in every registry that composes it:
  - `apps/api/src/agent/registered-plugins.ts` (runtime).
  - `packages/pods/src/control/registered-plugins.ts` (control).
  - `apps/web/src/features/sessions/registered-plugins.ts` (web).
  - `apps/mobile/src/thread/session/registered-plugins.ts` (mobile, which builds its own schema).
  - `apps/tui/src/app/registered-plugins.ts` (tui).

## See also

- [docs/decisions/0019-v2-package-map.md](../../docs/decisions/0019-v2-package-map.md).
- `plugins/shells` for a full plugin with all four tiers.
