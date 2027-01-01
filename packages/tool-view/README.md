# @dltech/atlas-tool-view

One pure tool-call graph shared by Atlas Cloud and `@byatlas/agent-sdk`. It reads a tool call, says what it did, groups runs of calls, and summarises work. The graph has no React, no transport and no wording of its own beyond the formatters.

## Owns

- The normalised tool call (`ToolCallInput`) that every surface reads.
- The classifier: kind, class, state, detail shape, failure and measure.
- Grouping a run of calls into sentences, lone rows and merged changes.
- The work summary and the turn fold span.
- The view model (`ToolView`) and its formatters.

## Does not own

- Reading the event log and the transcript entries: `@dltech/atlas-client` owns them.
- Drawing a row: each surface owns its own components. The headless parts give it structure, state and wording; the surface gives it class names.

## Entry points

| Import                                 | Use it for                                                     |
| -------------------------------------- | -------------------------------------------------------------- |
| `@dltech/atlas-tool-view`              | The tool graph, the view model, the formatters and the reader. |
| `@dltech/atlas-tool-view/react`        | Headless React parts, `useToolCalls` and the tool formatter.   |
| `@dltech/atlas-tool-view/react-native` | The same parts on `View`, `Text` and `Pressable`.              |

## Capabilities

### Read a tool call

- `toolRuns(events)`: pair `tool-called` with `tool-result`/`tool-denied` and split runs at a boundary, such as a reply, a notice or a rotation. A call carries `startedAt` once it runs, and `waiting: true` while an earlier open call holds it back. Calls that the host runs in parallel never wait for each other.
- `liveToolRuns({ calls, cwd })`: the runs of the calls that a stream pushes before the log reaches them.
- `settled(call)`, `succeeded(call)`: whether a call has finished, and whether it is neither failed nor denied.
- `classify({ call, cwd })`: one classification per call, memoised.
- `commandViewOf(call)`: the `CommandView` of a `bash` call, as a terminal shows it. The view gives the `command`, the `phase`, the cleaned `output` once the call ended, the `exitCode` and the `continuation`. The `exitCode` is `null` when the call has none. The `phase` is an `ECommandPhase`: `Waiting`, `Running` or `Ended`. The `continuation` names the background shell that tracks a command which left the foreground. The function returns `undefined` for every other tool, and for a `bash` call before its command arrives.
- `terminalTextOf(raw)`: strips escape sequences and keeps the last state of a line that rewrites itself.
- `toolViewOf({ call, cwd?, openTaskCallIds? })`, `toolViewsOf(calls)`: the structured view a renderer draws. A call whose id is in `openTaskCallIds` carries `serverTask: true`.
- `openTaskCallIdsOf(tasks)`, `isOpenTaskCall(args)`, `MCP_TASK_RUNNING_NOTE`: the open MCP tasks' call ids as one set that keeps its identity while the tasks do not change, whether a call is one of them, and the elapsed-slot words `Running on the server` that `cloudElapsedOf` gives it.
- `attachmentsOf(events)`: the context each call attached, by call id.
- `mergedCall(first, later)`, `pairedKeyOf(call)`: merge a called row with the row that settles it.
- `elapsedOf(call)`: the call's duration in milliseconds from its start, `null` while it is open.
- `formatElapsed(ms)`: `4s`, `2m 3s`, `1h 0m`.

### Group and summarise

- `toolSegmentsOf({ calls, cwd? })`: sentence, lone and merged segments over a run of calls.
- `toolSummaryOf(calls)`: counts by action with distinct files, failures and whether a call still runs.
- `runLabel(calls)`: the one-line label of a run.
- `workCallOf({ call, cwd })`, `workSummaryOf(steps)`: the one-line work summary.
- `turnFoldSpanOf(args)`, `backgroundFoldSpanOf(args)`: what a fold hides.
- `filesChangedOf(edits)`, `editStatOf(call)`: file change totals.

### Format

- `cloudTextOf(view)`: Atlas Cloud's row text: the `line`, the `alone` text of a target shown on its own, and the measure `note`.
- `ToolView.target` (a `ToolTarget`) and `ToolView.measure` (a `ToolMeasure`) are typed data. A formatter turns both into words.
- `ToolView.approval` holds the approval that the run waits on, and is `undefined` once the call settles.
- `cloudElapsedOf(view)` gives `Running on the server` while `view.serverTask` is set, and the elapsed time otherwise.

```ts
const openTaskCallIds = openTaskCallIdsOf(view.mcpTasks)
const row = toolViewOf({ call, openTaskCallIds })
```

### Draw with the parts

- `useToolCalls(items, options?)`: the views a part tree draws, from AI SDK messages, tool parts, stored rows or views.
- `useToolCall()`: the view, the formatter, the open state and the decision handler of the part around a custom element. `useToolGroup()`: the views, the formatter and the decision handler of the group around it.
- `isToolView(value)`: whether a value is already a `ToolView`.
- `ToolGroup.Root`, `ToolGroup.Summary`, `ToolGroup.Measure`.
- `ToolCall.Root`, `Trigger`, `Content`, `Title`, `Target`, `Status`, `Stats`, `Elapsed`, `Diff`, `Output`, `Approval`, `Approve`, `Deny`.
- On the web, every part sets `data-part`, and a call part other than `Approve` and `Deny` also sets `data-state`, `data-kind` and `data-tone`. The trigger is a button with `aria-expanded` and `aria-controls`, and every part except the two roots takes `asChild`. Open state is controlled (`open`/`onOpenChange`) or uncontrolled (`defaultOpen`).
- Approving and denying call `onDecision({ approved, approval, view })` with the exact input the approval holds.
- A formatter selects every word: pass `formatter` to `ToolGroup.Root` or `ToolCall.Root`. `DEFAULT_FORMATTER` is `cloudFormatter`. `DECISION_TEXT` holds the approve and deny labels, so a surface can translate them.

## Usage

```ts
import { toolSegmentsOf, toolViewOf } from '@dltech/atlas-tool-view'

const views = calls.map((call) => toolViewOf({ call }))
const segments = toolSegmentsOf({ calls })
```

## Rules

- Pure: only `@dltech/atlas-core` may be imported. No filesystem, network, clock or randomness.
- The root entry imports no React.

## See also

- `docs/architecture.md` for where a pure package sits.
