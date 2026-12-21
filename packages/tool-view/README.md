# @dltech/atlas-tool-view

One pure tool-call graph shared by Atlas Cloud and `@byatlas/agent-sdk`. It reads a tool call, says what it did, groups runs of calls, and summarises work. It has no React, no transport and no wording of its own beyond the formatters.

## Owns

- The normalised tool call (`ToolCallInput`) that every surface reads.
- The classifier: kind, class, state, detail shape, failure and measure.
- Grouping a run of calls into sentences, lone rows and merged changes.
- The work summary and the turn fold span.
- The view model (`ToolView`) and its formatters.

## Does not own

- Reading the event log: `@dltech/atlas-client` owns `events-from-wire` and the transcript entries.
- Drawing a row: each surface owns its own components.
- React and React Native parts: a later subpath pair.

## Entry points

| Import                    | Use it for                                         |
| ------------------------- | -------------------------------------------------- |
| `@dltech/atlas-tool-view` | The tool graph, the view model and the formatters. |

## Capabilities

### Read a tool call

- `toolRuns(events)`: pair `tool-called` with `tool-result`/`tool-denied` and split runs at a boundary.
- `settled(call)`, `succeeded(call)`: whether a call has finished, and whether it finished well.
- `classify({ call, cwd })`: one classification per call, memoised.
- `toolViewOf(call)`, `toolViewsOf(calls)`: the structured view a renderer draws.
- `elapsedOf(call)`: the call's duration in milliseconds, `null` while it is open.
- `formatElapsed(ms)`: `4s`, `2m 3s`, `1h 0m`.

### Group and summarise

- `toolSegmentsOf(calls)`: sentence, lone and merged segments over a run of calls.
- `toolSummaryOf(calls)`: counts by action with distinct files, failures and the live sentence.
- `workCallOf({ call, cwd })`, `workSummaryOf(steps)`: the one-line work summary.
- `turnFoldSpanOf(args)`, `backgroundFoldSpanOf(args)`: what a fold hides.
- `filesChangedOf(edits)`, `editStatOf(call)`: file change totals.

### Format

- `cloudTextOf(view)`: Atlas Cloud's row text, byte-identical to the transcript before the split.

## Usage

```ts
import { toolSegmentsOf, toolViewOf } from '@dltech/atlas-tool-view'

const views = calls.map((call) => toolViewOf(call))
const segments = toolSegmentsOf(calls)
```

## Rules

- Pure: only `@dltech/atlas-core` may be imported. No filesystem, network, clock or randomness.
- The root entry imports no React.

## See also

- `docs/architecture.md` for where a pure package sits.
