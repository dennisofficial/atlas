# @dltech/atlas-session-details

The pure rules behind the session Details card. Web and iOS give it a session view, a session
status and a clock, and it gives back the rows each section shows. A surface renders the rows and
decides nothing.

## Owns

- The session view model: pull requests, subscriptions, shells, services, crew, previews, MCP
  server icons, MCP task rows, plan, context and spend, read from one `SessionViewOutput`.
- The pull request entry, its row, its checks tally and its bell command.
- The repository tracking index over the same entries: `withPolledCoverage` stamps the coverage
  onto an entry. The index itself (`repoTrackingIndexOf`, `pollingNoticeOf`,
  `emptyRepoTrackingIndex`) is `@dltech/atlas-core`'s, so web, iOS and TUI read the polled state
  from one implementation, not from a subscription.
- The subscription rows and the labels that present them.
- The usage summary: spend, sandbox cost, elapsed time, tokens and cache hit rate.
- The context file tree and the context change feed.
- The context file helpers: markdown detection and file size labels.
- The service rows' name and paused rule, and the stop and restart commands.
- The open MCP tasks as rows, and the stop command with its idle, stopping and failed states.
- The pod section view: state, shape, disk, resize request, and the power state machine.
- The pod metrics series.

## Does not own

- The tRPC client, query keys and hooks. `apps/web` and `apps/mobile` own them. The commands that
  stop, restart and resize take an injected api port (`ServiceActionApi`, `PodResizeApi`) and make
  the one `command` call themselves. `stopMcpTask` takes `McpTaskStopApi`, which calls the tRPC
  `stopMcpTask` mutation.
- Tailwind classes, icons and DOM. The surface owns every pixel.
- The thread-based pull request builders. They read `WireThread` from `@dltech/atlas-wire/web`, and
  stay in `apps/web`.
- The plugin views themselves. `@dltech/atlas-plugin-crew`, `-services`, `-sessions`, `-shells`,
  `-mcp` and `-github` own them. This package composes their client views. `-mcp` also owns the
  server icons, which `mcpIconsOfView` reads from a view.

## Entry points

| Import                          | Use it for                                    |
| ------------------------------- | --------------------------------------------- |
| `@dltech/atlas-session-details` | Every rule and type below. It has no subpath. |

## Capabilities

### Read a session view

- `sessionViewModelOf(view)`: the `SessionViewModel` of a `SessionViewOutput`. Without a view it
  gives the empty model.
- `pullRequestEntryOf`, `rowPullRequestEntryOf`: a `PullRequestEntry` from a linked pull request or
  from a sessions list row.
- `mcpIcons` on the `SessionViewModel`: a `McpServerIcon` for each server that has one, keyed by the
  name the roster gives the server. A surface passes it to a mark that draws an icon or a letter.
- `contextOfView`: the context meter, or `null` when the window is unknown.
- `orderedShellRows`, `orderedServiceRows`, `groupedServiceRows`: running first, newest first, and
  one row per declared service.
- `shellTailTextOf`: the text of each shell tail, by shell id.
- `lastShellLineOf(text)`: the last non-blank line of a shell tail.
- `crewElapsedOf({ startedAt, endedAt, now })`: the elapsed label of a sub-agent, or `null` for an
  unreadable time.
- `crewClockRunsOf(rows)`: whether any sub-agent has not ended, so its elapsed label must tick.
  `CREW_CLOCK_TICK_MS` is the tick, one second, because the label shows seconds.

### Show and drive services

- `serviceNameOf(row)`: the service name, else the first word of its command, else its id.
- `servicePausedOf({ row, asleep })`: a running service is paused while the pod sleeps.
  `podAsleepOf(status)` reads whether the pod is asleep.
- `stopService({ api, sessionId, serviceId })`, `restartService(...)`: send the `service` command
  (`SERVICE_COMMAND`) through the injected `ServiceActionApi`, which only needs
  `command(input)`.
- `mcpTaskRows` on the `SessionViewModel`: one `McpTaskRow` per open MCP task, newest first, apart
  from the shells and services the header counts. Each row has the task `id`, the `server` title and
  its `serverKey` for the icon, the `tool`, the `statusMessage` when the server sent one, and the
  `startedAt` a surface ticks with `crewElapsedOf`. `orderedMcpTaskRows(tasks)` and
  `mcpTaskRowOf(task)` build them. The section exists while the list is not empty.
- `stopMcpTask({ api, sessionId, taskId })`: send the task stop through the injected
  `McpTaskStopApi`, which only needs `stopMcpTask(input)`. A `{ stopped: false }` answer means the
  task had already ended, so it is a success.
- `EMcpTaskStop`, `nextMcpTaskStop({ state, step })`, `mcpTaskStopViewOf(state)`, `McpTaskStopView`:
  the row's stop state. `press` is `stopping`, `answered` is `idle`, a failed call is `failed`. The
  view gives the button `label` (`Stop`, then `Stopping…`), the `note` (`Couldn't stop. Try again.`
  when it failed), `busy`, and `repeat`: whether it can be pressed again. `MCP_TASK_STOPPING` and
  `MCP_TASK_STOP_FAILED` are the two sentences.

### Show pull requests

- `PullRequestEntry`, `pullRequestKeyOf`: the entry and its stable key.
- `pullRequestRowOf`: the `PullRequestRow` with its `title`, label, checks, conflicts, queue flags, `polled` and `via`.
- The repository tracking rules: `withPolledCoverage({ entries, tracking })` stamps `polled` onto
  each entry whose repository the `@dltech/atlas-core` index names.
- `checksTallyOf`, `entryHasConflicts`, `entryIsSettled`, `pullRequestFactsOf`: the checks tally and
  the settled and conflict facts of an entry.
- `pullRequestStatusOf`, `ECheckCountTone`: the state word (or "State unknown") and the "N running,
  N passed, N failed" parts with their tones, as the session details show them on web and iOS.
- `subscriptionOf`, `bellCommandOf`: the subscription that watches an entry, and the command the bell
  sends. `PULL_REQUEST_PROVIDER` names the provider.

### Show subscriptions

- `subscriptionRowsOf`: the `SubscriptionRow` list. A pull request subscription takes the icon, tone
  and title of its pull request.
- `subscriptionMetaOf`, `subscriptionTitleOf`, `actorLabelOf`: the meta line, the split of `#12 title`
  and the actor label.

### Show usage

- `usageSummaryOf({ spend, compute, startedAt, now })`: the `UsageSummary` labels, or `null` when
  there is nothing to show.
- `sandboxCostLabelOf`, `elapsedLabelOf`: one label each, for a surface that ticks them apart.
- `cacheHitRateOf`, `tokenStatsOf`: the cache hit rate in percent and the formatted token counts.

### Show context files

- `contextTreeOf({ files, directory })`: the folders and files of one directory, folders first.
- `contextChangesOf(events)`: the newest `context-changed` seq and its paths.
- `isMarkdownPath(path)`: whether a file renders as markdown.
- `fileSizeLabelOf(bytes)`: the size as `B`, `KiB` or `MiB`.

### Show and drive the pod

- `podSectionViewOf({ pod, live, sandbox?, startHint? })`: the `PodSectionView`. `podChipStatusOf`
  gives the chip status it reads. `EPodState` names the state, and `PodShape` the shape. A surface
  maps `EPodState` to its own. `startHint`
  is the caller's Agent37 status line for a starting pod (status, elapsed time, and a slow note past
  two minutes), which it computes from the open wake and the clock
  (`podStartHintOf` in `@dltech/atlas-client/transcript`).
- A `sleeping` or `stopped` pod that carries a reason is a start Agent37 has given up on, so its
  phase is `failed`: `state` is `EPodState.Failed` and `powerFailure` holds the provider message
  with `Your files are safe.` appended. A `failed` or `error` status reads Failed the same way.
  `podStateTextOf` and `podPowerLabelOf` name it and label its one action `Retry`. The title and
  body come from `@dltech/atlas-client/transcript` (`POD_START_FAILED_TITLE`,
  `POD_FILES_SAFE`, `podStartFailedBodyOf`), which this package re-exports so the transcript row
  and the panel read one copy.
- The state comes from `pod.power.phase` alone: `starting` is `EPodState.Starting`, `running` is
  `EPodState.Running`, `stopping` is `EPodState.Stopped` labelled `Stopping`, `asleep` is
  `EPodState.Parked` labelled `Sleeping`, `failed` is `EPodState.Failed`, and `unknown` is
  `EPodState.Unknown`. A reason on a pod that is still starting does not fail it. A pod with no
  phase at all falls back to the lease. A session Agent37 has reported no status for is
  `EPodState.Unknown`, because the `unknown` phase wins over the lease. `podStateTextOf` says
  `Unknown` and the one power action stays `Start pod`.
- `podBusyOfView({ view, status })`: what keeps the pod from resizing at once.
- `declaredPodStateOf`: the `running` or `sleeping` state a pod declares.
- `podResizeSettledBy`, `podSectionWithRequestOf`, `podResizeFailureMessageOf`: follow a resize
  request in flight. `POD_RESIZE_TIMEOUT_MS` and `POD_RESIZE_TIMEOUT_MESSAGE` bound it.
- `resizePod({ api, sessionId, vcpus, memoryGb, diskGb?, whenIdle })`, `cancelPodResize({ api,
  sessionId })`: send the `resize` and `cancel-resize` commands through the injected
  `PodResizeApi`, which only needs `command(input)`.
- `replacePod({ api, sessionId })`: sends the `replace-pod` command with `{ confirmed: true }`,
  which gives the session a new pod and keeps the old one. Call it only after the operator confirms.
- `podShapeKey(shape)`, `podShapeOptionsOf({ shapes, unavailable, current, pending? })`: the
  stable key of a shape and the `PodShapeOption` list a size picker shows.
- `podCanResize(state)`: whether the pod state allows a resize.
- `podDiskGrowOptionsOf({ limitGb })`, `podDiskGrowingGbOf({ limitGb, pendingGb })`: the larger
  disk sizes on offer and the size a disk is growing to.
- `podStateTextOf`, `podPowerLabelOf`, `podPowerBusyOf`: the state text, the power button label
  and whether the power button is busy, from `{ state, starting, stopping, resizing, waiting }`.
- `podUsageOf({ series, state, shape, diskGb, unavailable })`: the `PodUsage` rows (CPU, RAM, disk)
  with their text and their timed `PodUsagePoint` percents. `podGigabytesOf(gb)` formats a size in GB.
- `podShapesBelowDiskOf`, `podUnavailableShapesOf`, `podDiskUnavailableReasonOf`,
  `podDiskBasisGbOf`: which shapes hold the disk.
- The types `PodSectionView`, `PodShape`, `UnavailablePodShape`, `PodShapeOption`, `PodUsage`, `PodUsageRow`, `PodUsagePoint`,
  `PodUsageKey`, `PodMetricsSample`, `PodResizeRequest`, `PodResizeRequestState`, `PodPowerState`,
  `PodPowerEvent`, `ContextChange`, `ContextTreeEntry`, `SubscriptionRow`, `SubscriptionTitle`,
  `UsageSummary`, `TokenStats`, `BellCommand`, `SessionViewModel`, `SessionContextModel`,
  `ChecksTally`, `PodChipStatus`, `SessionPodChipArgs`, `PodDeclaredState`, `PodPowerDeadline`,
  `PodResizePhase`, `ServiceVerb`, `McpTaskRow`, `McpTaskStopApi` and `McpTaskStopView` describe
  what these return.
- The constants `DEFAULT_POD_SHAPE`, `POD_DISK_GROW_SIZES`, `IDLE_POD_RESIZE_REQUEST` and
  `POD_SLEEP_FAILURE`.
- `nextPodPower`, `podPowerSettled`, `podPowerDeadlineOf`: the sleep and wake state machine, with
  `POD_SLEEP_DEADLINE_MS`. `POD_TURN_RUNNING` is the code of a refused sleep. A wake is pending
  from the press until the server reports a phase other than the one it started at, or the wake
  call fails; it has no deadline, and it shows no failure of its own.
- `seriesAfter`, `podMetricsSampleOf`: fold a pod metrics frame into a bounded series of
  `POD_METRICS_SERIES_LIMIT` samples. `POD_METRICS_WINDOW_MS` is the time that series spans, the
  fixed width of a sparkline's time axis.

## Usage

### Build the sections of a card

```ts
import { podSectionViewOf, sessionViewModelOf, usageSummaryOf } from '@dltech/atlas-session-details'

const model = sessionViewModelOf(snapshot.view)
const usage = usageSummaryOf({ spend: model.spend, compute: model.compute, startedAt, now })
const pod = podSectionViewOf({
  pod: snapshot.status?.pod,
  live: snapshot.status?.lease.live ?? false,
})
```

### Show and stop an open MCP task

```ts
import {
  crewElapsedOf,
  EMcpTaskStop,
  mcpTaskStopViewOf,
  stopMcpTask,
} from '@dltech/atlas-session-details'

const model = sessionViewModelOf(snapshot.view)
const rows = model.mcpTaskRows.map((row) => ({
  ...row,
  elapsed: crewElapsedOf({ startedAt: row.startedAt, endedAt: undefined, now }),
}))

await stopMcpTask({ api: sessionsApi, sessionId, taskId: rows[0].id })
const stop = mcpTaskStopViewOf(EMcpTaskStop.Failed)
```

## Rules

- Keep the package pure. It has no React, no DOM, no `@dltech/atlas-ui` and no `@dltech/atlas-wire/web`.
- Import plugins only through their `/client` or `/core` subpath.
- Pass the clock in as `now`. The package never reads it.
- Do not decide in a surface what a section shows. Add the rule here and call it from both surfaces.
