# Guide: the tool view model

A tool call arrives as a shape built for the model, not for a person. The name is `bash`, the input holds a command, the output holds an exit code, and an edit holds a unified diff as one string. A renderer that wants to draw `Edited src/a.ts, +3 −1 in 1.2 s` has to classify the tool, read the diff, subtract two timestamps and decide the tone. Every renderer does it again, and each one reads a different field.

`ToolView` is that work done once. It is a pure object with no React and no DOM, so a web page, an iOS list, a terminal and a server render the same data. Wording lives outside it, so you decide every sentence.

## Build a view

The SDK adapter maps AI SDK parts and stored rows to `ToolCallInput`. `toolViewsOf` maps those calls to views; `toolViewOf` does one.

```ts
import {
  toolViewOf,
  toolViewsOf,
  type ToolCallInput,
  type ToolView,
} from '@byatlas/agent-sdk/tool-view'
import { toolCallsOf } from '@byatlas/agent-sdk/tool-parts'

export const viewsOf = (parts: readonly unknown[]): readonly ToolView[] =>
  toolViewsOf(toolCallsOf(parts))

export const oneOf = (call: ToolCallInput): ToolView => toolViewOf({ call })
```

`toolViewOf({ call, cwd })` also takes a `cwd`, which shortens absolute paths in `path` and in the target. `call.cwd` wins when it is set.

A stored call and its later result are two rows for one call. `toolCallsOf` pairs them by thread and call id, so `viewsOf` gives one view, settled, with the `at` of the result as `settledAt`. A stored row without an id gets a stable `part-N` id, the same on every render. Use it as the key of the row you draw.

## Read the structure

| Field       | Type           | What it tells you                                                                                                               |
| ----------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `callId`    | `string`       | The call id, absent when the row has none. It pairs a row with its approval or result.                                          |
| `name`      | `string`       | The tool name, such as `bash` or `mcp__github__search_code`.                                                                    |
| `kind`      | `ECallKind`    | `shell`, `read`, `search`, `edit`, `web`, `skill`, `agent`, `plan` or `other`.                                                  |
| `class`     | `EToolClass`   | How the call joins a group sentence: `gathered`, `change`, `command`, `external` or `plan`.                                     |
| `gather`    | `EGather`      | The clause a gathered call joins: `read`, `recall`, `search`, `list`, `run`, `watch` or `browse`. Null when it does not gather. |
| `state`     | `ECallState`   | `pending`, `awaiting-approval`, `ok`, `failed` or `denied`.                                                                     |
| `tone`      | `ETone`        | `running`, `ok`, `error`, `denied` or `muted`, ready for a colour.                                                              |
| `failed`    | `boolean`      | True for a failed call, including a command that exited non-zero.                                                               |
| `live`      | `boolean`      | True while the call has not settled.                                                                                            |
| `target`    | `ToolTarget`   | Typed data for the thing the call acted on. See below.                                                                          |
| `label`     | `string`       | The call's own label: a command's description, a path, a URL or the tool name. Absent on a view built by hand.                  |
| `path`      | `string`       | The file path of a read, write or edit, relative to the cwd. Absent without one.                                                |
| `measure`   | `ToolMeasure`  | Typed data for the right-hand measure. See below.                                                                               |
| `metric`    | `number`       | The number behind the measure, such as a line count, for sorting. Null without one.                                             |
| `detail`    | `ToolDetail`   | What an opened row draws. See below.                                                                                            |
| `mcp`       | `ToolMcp`      | `server`, `key` and `tool` for an MCP call, and absent otherwise.                                                               |
| `approval`  | `ToolApproval` | Present only while the call waits for an answer.                                                                                |
| `elapsedMs` | `number`       | Settled time in milliseconds, and `null` while the call is open.                                                                |

## The target is typed data

`target` is a union on `kind`. A path carries the action that touched it, an MCP call carries its server, a test run carries its passed and failed counts, and a memory call carries what it did. Switch on the kind and the compiler keeps the fields honest.

```ts
import { EPathAction, ETargetKind, type ToolView } from '@byatlas/agent-sdk/tool-view'

export const readFileOf = (view: ToolView): string | undefined =>
  view.target.kind === ETargetKind.Path && view.target.action !== EPathAction.Create
    ? view.target.value
    : undefined
```

`ETargetKind` has `path`, `command`, `query`, `url`, `pattern`, `match`, `plan`, `tool`, `mcp`, `skill`, `memory`, `agent`, `session`, `sub-agents`, `browser`, `push`, `commit`, `staged`, `tests`, `typecheck`, `shell`, `kill`, `advisor` and `text`. A `path` target also carries `EPathAction` (`read`, `generate`, `write`, `create`, `edit`, `editing`, `writing`); a `memory` target carries `EMemoryAction`; an `agent` target carries `EAgentAction`; a `session` target carries `ESessionAction` and may carry a recipient.

## The measure is typed data

`measure` is a union on `kind`: `count` with a unit and a value, `diff` with added and removed lines, `exit` with an exit code, `status` with an `EStatus` value, `label`, or `none`. A count unit is one of `line`, `match`, `path`, `task`, `result`, `byte`, `sub-agent`, `blocked`, `running` or `ended`.

```ts
import { EMeasureKind, type ToolView } from '@byatlas/agent-sdk/tool-view'

export const measureTextOf = (view: ToolView): string => {
  const measure = view.measure
  switch (measure.kind) {
    case EMeasureKind.Count:
      return `${measure.value} ${measure.unit}`
    case EMeasureKind.Diff:
      return `+${measure.added} −${measure.removed}`
    case EMeasureKind.Exit:
      return `exit ${measure.value}`
    case EMeasureKind.Status:
      return measure.value
    case EMeasureKind.Label:
      return measure.value
    case EMeasureKind.None:
      return ''
  }
}
```

`EStatus` covers the named outcomes Atlas has: `done`, `failed`, `green`, `new`, `edited`, `killed`, `pushed`, `committed`, `staged`, `denied`, `awaiting`, `saved`, `forgotten`, `queued`, `running`, `stopping`, `already-done`, `already-failed`, `already-stopped`, `blocked`, `paused`, `waiting-for-model`, `already-archived`, `empty`, `quiet`, `read`, `cut` and `stopped`. Map it to a word in your language; do not parse it.

## The detail is data

`detail.kind` is an `EDetail`: `none`, `diff`, `created`, `file`, `image`, `output`, `terminal`, `reason`, `matches`, `paths`, `page`, `results`, `plan` or `tests`. `detail.lines` holds the plain lines for every kind. The other fields appear with their kind: `diff` is a `DiffFile` with hunks and added and removed counts, `terminal` has the command, the exit code, `backgrounded` and `shellId`, `reason` has the sentence the model was given, `image` has the picture, and a file or created detail has its `path`. An `image` carries `notSentReason` only when the tool gave a reason, so a missing reason stays `null` and the sentence you show is yours. `cloudImageReasonOf(image)` is the sentence Atlas Cloud shows.

```ts
import { EDetail, type ToolView } from '@byatlas/agent-sdk/tool-view'

export const diffTextOf = (view: ToolView): readonly string[] =>
  view.detail.kind === EDetail.Diff && view.detail.diff !== undefined
    ? view.detail.diff.hunks.flatMap((hunk) => hunk.lines.map((line) => line.text))
    : []
```

## Count a group

`toolSummaryOf` counts a whole group: calls, executed calls, distinct files, failures and whether any call is still live. `executed` counts only the commands and tools that actually ran, so a denied or a pending call is not counted as work. A command that exited non-zero is a failure.

```ts
import { toolSummaryOf, type ToolCallInput } from '@byatlas/agent-sdk/tool-view'

export const summaryLineOf = (calls: readonly ToolCallInput[]): string => {
  const summary = toolSummaryOf(calls)
  return `${summary.executed} of ${summary.calls} ran, ${summary.failures} failed, ${summary.distinctFiles} files`
}
```

`summary.actions` lists one entry per action with its call count and, for reads and edits, the distinct files it touched. Use it to build your own sentence, or use `cloudSentenceOf(views)` for the wording Atlas Cloud shows.

## Split a group into rows

A long turn is not one list. `toolSegmentsOf({ calls, cwd })` splits it at the points a reader needs: a `sentence` segment joins the calls that can share a line, an `alone` segment is a named call that gets its own line, and a `merged` segment holds the diffs of one file. Each segment carries its `views`, so a renderer maps a segment to one row.

```ts
import { toolSegmentsOf, type ToolCallInput } from '@byatlas/agent-sdk/tool-view'

export const segmentsOf = (calls: readonly ToolCallInput[]): number =>
  toolSegmentsOf({ calls }).length
```

## Time a call

`elapsedMs` is the settled time in milliseconds, computed from the call's `at` and `settledAt`, and `null` while it is open. It is a number, not a string, so you format it. `formatElapsed(ms)` gives the short form Atlas Cloud uses.

```ts
import { formatElapsed, type ToolView } from '@byatlas/agent-sdk/tool-view'

export const elapsedTextOf = (view: ToolView): string =>
  view.elapsedMs === null ? 'running' : formatElapsed(view.elapsedMs)
```

## Write your own wording

Atlas Cloud's wording is three formatters over a view: `cloudTextOf(view)` returns the row's `line`, its `alone` line and its `note`; `cloudSentenceOf(views)` builds the group sentence; `cloudMeasureOf(views)` builds the group measure. They read only the view, so they work on the server and in the terminal.

For another language, or another voice, switch on the typed data. No regex over a sentence, and no field guessing.

```ts
import { ETargetKind, type ToolView } from '@byatlas/agent-sdk/tool-view'

export const germanTargetOf = (view: ToolView): string => {
  switch (view.target.kind) {
    case ETargetKind.Path:
      return `Datei ${view.target.value}`
    case ETargetKind.Command:
      return `Befehl ${view.target.value}`
    case ETargetKind.Query:
      return `Suche ${view.target.value}`
    default:
      return 'Werkzeug'
  }
}
```

The React parts take a `ToolFormatter` for the same job. Its `title`, `target`, `stats` and `state` read one view, its `sentence`, `measure` and `group` read the whole group, and `elapsed` reads a duration. [The headless guide](./headless.md#replace-the-wording) shows one.

## Run it without React

`@byatlas/agent-sdk/tool-view` imports no React and no Node builtin. A server uses it to build an accessible transcript, a terminal draws it with its own primitives, and a test asserts on it. It is the same data the web and iOS rows read.

## Check the result

Build a view from a bash part with `exitCode: 1`: `failed` is true, `tone` is `error` and `measure.kind` is `exit`. Build one from an `edit` result: `detail.kind` is `diff`, `detail.added` and `detail.removed` are set, and `expect` a read of a path against `cwd` shortens it. Deny a call and check that `toolSummaryOf(...).executed` does not count it.

## See a working example

[`examples/headless-react.tsx`](../examples/headless-react.tsx) builds views with `useToolCalls` and draws them with a formatter of its own. Read [headless tool calls](./headless.md) for the parts that carry the behaviour.
