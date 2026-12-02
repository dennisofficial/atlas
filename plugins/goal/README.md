# @dltech/atlas-plugin-goal

Holds one goal for a thread and keeps the agent working toward it. The `/goal` command sets, shows or clears the goal. The `goal_complete` tool closes it. The skill text and the completion instruction travel in a nudge, so the plugin adds no prompt fragment.

## Owns

- The four goal events: `goal-set`, `goal-shown`, `goal-completed`, `goal-cleared`.
- The fold that gives the open goal of a thread.
- The `/goal` command and its pod handler.
- The `goal_complete` tool.
- The `afterTurn` hook that appends the continuation nudge.
- The transcript rows for a shown, completed and cleared goal.

## Does not own

- The turn the continuation nudge starts. The host reads the nudge from the log and starts the next turn.
- The transcript row of a nudge. The client draws a nudge from the core `nudge` event.

## Entry points

| Import                              | Use it for                                                               |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `@dltech/atlas-plugin-goal/core`    | `goalCoreSlots`: the events, the `goal` view, the `goal` command.        |
| `@dltech/atlas-plugin-goal/pod`     | `goalPod`: the `goal_complete` tool, the continuation hook, the handler. |
| `@dltech/atlas-plugin-goal/control` | `goalControl`: an empty control slot.                                    |
| `@dltech/atlas-plugin-goal/client`  | `goalClient`, the entry fold, `goalEntriesAt` and `goalNoticeOf`.        |

## Capabilities

### Set, show and clear the goal

- `goalFromText(argumentText)`: maps an empty argument to show, `clear` to clear, and any other text to set.
- `openGoalOf(events)`: folds the log into the open goal of the thread, or `null`.
- `goalIdOf(inboxId)`: the goal id of a `/goal` command, `goal-<inboxId>`.
- `REFUSAL_NO_GOAL`: the sentence the handler refuses with when no goal is open.

### Continue toward the goal

- `goalSetDraftsOf({ goalId, text })`: the `goal-set` event followed by the labelled nudge that starts the work.
- `continuationDraftsOf({ goal, threadId })`: one `goal continued` nudge when the goal is open in that thread, else no drafts.
- `GOAL_NUDGE_STEPS`: the lifetime of a goal nudge, long enough to stay in context.
- `goalNudgeText({ text })`: the model text of a goal nudge.

## Plugin contributions

### Core tier (`goalCoreSlots`)

| Kind    | Name                    | What it adds                                                                                      |
| ------- | ----------------------- | ------------------------------------------------------------------------------------------------- |
| Event   | `goal-set`              | The goal text that `/goal` records.                                                               |
| Event   | `goal-shown`            | A record that the operator asked to see the goal.                                                 |
| Event   | `goal-completed`        | The goal and the one-line summary that met it.                                                    |
| Event   | `goal-cleared`          | The goal that `/goal clear` removed.                                                              |
| View    | `goal`                  | The open goal of the thread as `goalCoreSlots.hostViews`: `{ goalId, text, threadId }` or `null`. |
| Command | `/goal [text \| clear]` | Sets, shows or clears the goal; runs in the host.                                                 |

### Pod tier (`goalPod`)

| Kind       | Name            | What it adds                                                                      |
| ---------- | --------------- | --------------------------------------------------------------------------------- |
| Tool       | `goal_complete` | Marks the goal as met and takes a one-line summary; refuses when no goal is open. |
| Hook       | `goal.continue` | An `afterTurn` hook: appends one `goal continued` nudge while the goal is open.   |
| Command    | `/goal`         | The handler that appends the goal events.                                         |
| Child deny | `goal_complete` | A sub-agent cannot close the goal of its parent thread.                           |

### Client tier (`goalClient`)

| Kind       | Name          | What it adds                                                      |
| ---------- | ------------- | ----------------------------------------------------------------- |
| Entry fold | `goalEntries` | Draws the shown, completed and cleared events as a system notice. |

A `goal-set` event draws no row of its own. The `goal set` nudge that follows it is the row.

## Usage

```ts
import { goalClient } from '@dltech/atlas-plugin-goal/client'
import { goalControl } from '@dltech/atlas-plugin-goal/control'
import { goalCoreSlots } from '@dltech/atlas-plugin-goal/core'
import { goalPod } from '@dltech/atlas-plugin-goal/pod'
import { definePlugin } from '@dltech/atlas-plugin-sdk'

definePlugin({
  name: 'goal',
  ...goalCoreSlots,
  pod: goalPod,
  control: goalControl,
  client: goalClient,
  transport: 'none',
})
```

## Rules

- Import `@dltech/atlas-plugin-goal/pod` in the pod only.
- Append the completion event before the turn ends. A turn that closes with the goal open appends one more nudge.
- Do not clear the goal on stop, failure or a parked call. The next operator message whose turn completes resumes it.

## See also

- [`packages/core/src/events/nudges.ts`](../../packages/core/src/events/nudges.ts)
- [`packages/host/src/holder/held-snapshot.ts`](../../packages/host/src/holder/held-snapshot.ts)
