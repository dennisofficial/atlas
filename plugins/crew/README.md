# @dltech/atlas-plugin-crew

Gives a thread its sub-agents and its git worktrees. The main thread starts a sub-agent, sends it more messages and stops it. A sub-agent reports to the thread that started it. The same tier moves a session into a worktree.

## Owns

- The three crew tools: `agent_spawn`, `agent_stop` and `agent_list`.
- The three worktree tools: `enter_worktree`, `exit_worktree` and `worktree_list`.
- The built-in agent types `general-purpose`, `explore`, `researcher`, `builder`, `designer`, `reviewer` and `ci`, each with its prompt contract.
- The agent types that a repository defines in `.agents/agents/*.md`. Each file needs a `description` and a prompt body.
- The `crew` view: one row for each sub-agent of the session.
- The `crew-worktree-track` hook, which turns the output of the worktree tools into the
  `worktree-entered` and `worktree-exited` events.

## Does not own

- Sub-agent execution and the child thread. The `PodCrew` port carries it; `packages/host` runs it.
- The worktree operations. The `PodWorktrees` port carries them; `packages/host` runs them.
- The `worktree-entered` record of a sub-agent that `agent_spawn` put in a worktree. `packages/host` appends it to the sub-agent's thread.
- The display of the `crew` view. A client draws it.

## Entry points

| Import                              | Use it for                                                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-plugin-crew/core`    | The `crew` view fold, the row schema, the built-in agent types and the repository agent parser.                               |
| `@dltech/atlas-plugin-crew/pod`     | `crewPod`: the tools, the repository agent type resource, the hooks and the prompt fragment.                                  |
| `@dltech/atlas-plugin-crew/control` | `crewControl`: an empty control slot.                                                                                         |
| `@dltech/atlas-plugin-crew/client`  | `crewClient`, `crewOfView`, `crewRosterOf`, `orderedCrewRows`, `isActiveCrewStatus` and the `CrewRow` and `CrewRoster` types. |

## Capabilities

### Start and steer a sub-agent

- `CREW_TOOLS` (from `/pod`): the tool names `agent_spawn`, `agent_stop` and `agent_list`.
- `CREW_AGENT_TYPES` and `crewAgentTypeOf(name)`: the built-in agent types and a lookup by name. The
  `ci` type handles one round of pull request feedback in the checkout its parent already works in:
  it triages the comments of a round, fixes a red check and resolves a conflict, and reports each
  item with a draft reply. It never subscribes, replies, commits, pushes or merges, so the parent
  keeps the subscription and the publishing.
- `designer` designs, prototypes, builds or reviews an interface. Its [prompt](src/core/agent-types.ts) asks it to check the rendered result and report any checks it could not run. A review brief calls for findings, not edits. See [design prompt sources](../../docs/research/designer-agent.md).
- `parseRepoAgentType({ text, fallbackName, definedIn })`: reads one `.agents/agents` file. The result holds the type, or the reason the parser refuses the type.
- `reservationOf(name)`: says why a name is not available to a repository agent type, such as a built-in name.
- `foldCrew(state, event)`: folds the agent events into the `crew` rows. An `input-posted` event that carries the ending settles its row at once, so a client shows the sub-agent finished while the parent is still busy. `endedAt` keeps the time of that ending. `crewOfEvents(events)` applies the fold to a list.

A repository agent type is a Markdown file with frontmatter and a prompt body:

```text
---
name: conventions
description: Checks a change for the conventions of this repository.
---
Read the change you are given. Report each finding with its path and line. Do not fix it.
```

The name takes lowercase letters, digits and dashes, and it starts with a letter. A built-in name
and `teammate` are reserved. The file needs a `description` and a nonempty prompt body.

### Wake once for a group of sub-agents

When you spawn several sub-agents in one response, they form a group. `agent_spawn` records the
call id of the step's first tool call as the group of the new sub-agent, so the harness still knows
the group after it compacts the log. A clean ending of a group member does not wake you. The
harness wakes you one time, when the last member ends. Then you get every ending of the group
together, one notice for each sub-agent. A failure, or a stop the operator asked for, wakes you
at once, and the group stays open. A teammate never joins a group.

A member that ends before a sibling is in the group wakes you early. You get one extra wake, and no
ending is lost. This is accepted behavior. Do not report or fix it.

### Read the crew view

- `crewOfView(views)`: the `CrewRow` rows of the `crew` view. A failed row carries the `failureCause` its ending recorded.
- `crewRosterOf(views)`: the count of running rows and of all rows in the `crew` view.

### Move the session into a worktree

- `WORKTREE_TOOLS` (from `/pod`): the tool names `enter_worktree`, `exit_worktree` and `worktree_list`.

## Plugin contributions

### Pod tier (`crewPod`)

| Kind       | Name                                   | What it adds                                                                                                                                                                                                        |
| ---------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool       | `agent_spawn`                          | Starts a sub-agent with `agentType`, `intent`, `brief` and an optional `worktree`, and names its group size. Without `worktree` the sub-agent shares the worktree its parent is in, adopted so it cannot remove it. |
| Tool       | `agent_stop`                           | Stops a sub-agent at once. It cuts the step the sub-agent is taking, and a tool that does not answer the stop is abandoned after 5 s.                                                                               |
| Tool       | `agent_list`                           | Lists the sub-agents of this thread with their status, turns, tool calls and last tool.                                                                                                                             |
| Tool       | `enter_worktree`                       | Creates a worktree by `name`, or adopts an existing one by `path`.                                                                                                                                                  |
| Tool       | `exit_worktree`                        | Leaves the worktree with `keep` or `remove`.                                                                                                                                                                        |
| Tool       | `worktree_list`                        | Lists the worktrees of the repository with their branch.                                                                                                                                                            |
| Resource   | `crew-agent-types`                     | Reads `.agents/agents` and reports the types and the refusals.                                                                                                                                                      |
| Hook       | `crew-repo-agent-listing` (beforeTurn) | Records the repository agent types as pinned context in the `repo-agents` slot.                                                                                                                                     |
| Hook       | `crew-worktree-track` (afterTool)      | Writes `worktree-entered` and `worktree-exited` from the tool output.                                                                                                                                               |
| Prompt     | `crew.subagents`                       | Tells the main thread when to spawn a sub-agent. Describes the group wake rule, the built-in agent types and the worktree rule.                                                                                     |
| Child deny | three names                            | A sub-agent cannot call `agent_spawn`, `agent_stop` or `agent_list`.                                                                                                                                                |

### Core tier (`crewCoreSlots`)

| Kind | Name   | What it adds                                    |
| ---- | ------ | ----------------------------------------------- |
| View | `crew` | The rows that `foldCrew` keeps for the session. |

`crewCoreSlots` declares no events. Its two commands stay out of the menu:

| Command           | Arguments                           | What it does                                                                                                |
| ----------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `/agent`          | `<say\|stop> <id> [text]`           | Message a sub-agent, or stop it. Runs in the host, never in a session catalogue.                            |
| `agent-model-set` | `{ agentId, model, effort, fast? }` | Run one sub-agent on another model, effort or fast mode. A client sends the arguments; it has no text form. |

`/agent say <id> <text>` queues the text on the child and reopens a child that had ended. A message that arrives before a stop completes restarts the child. The `/agent`
handler in `crewPod` calls `ctx.crew.say`, and `/agent stop` calls `ctx.crew.stop` with
`by: EKilledBy.User`, so the ending names the operator. The `agent_stop` tool leaves `by` out, which
means the model. Both actions run between two steps of a running main turn. `text` is at most 20,000 characters (`AGENT_TEXT_LIMIT`). Refusals: `No sub-agent with that id is in this session`, and
`/agent say needs the text to send`. Stopping a child that had already ended is `done`, not a
refusal. `/agent` has no `resume` action: resume is its own feature. Once it has acted, the handler
appends one `command-applied` row naming its inbox id, so a new holder knows it finished; a replay of
`/agent say` posts the same text under the same `clientId`, so the child gets it once. A client can
send its own `clientId` to find its message in the child's log; without one it is
`agent-say:<inboxId>`.

`agent-model-set` runs between two steps of a running main turn. The handler calls `ctx.crew.setModel`,
and the host records `agent-model-set` on the main thread. The sub-agent uses the choice from its next
model call, and keeps it after it ends, restarts or moves to another host. The `crew` row carries it as
`model` (`ref`, `label`, `effort`, `fast`). A row from an older log can lack `effort` and `fast`.

### Client tier (`crewClient`)

`orderedCrewRows(rows)` returns a new array with Running, WaitingForModel, Blocked and Paused first, in that order and newest start first within each status. Ended rows follow by newest end, falling back to start and breaking ties by newest start. Exact ties keep their input order. `isActiveCrewStatus(status)` identifies the four active statuses so clients can keep every active row visible when folding a list.

| Kind | Name          | What it adds                                      |
| ---- | ------------- | ------------------------------------------------- |
| Hook | `crew-roster` | Applies to each event whose type starts `agent-`. |

### Control tier (`crewControl`)

Empty. The plugin has no control hook and no control command.

## Usage

```ts
import { crewClient } from '@dltech/atlas-plugin-crew/client'
import { crewControl } from '@dltech/atlas-plugin-crew/control'
import { crewCoreSlots } from '@dltech/atlas-plugin-crew/core'
import { crewPod } from '@dltech/atlas-plugin-crew/pod'
import { definePlugin } from '@dltech/atlas-plugin-sdk'

export const crew = definePlugin({
  name: 'crew',
  ...crewCoreSlots,
  pod: crewPod,
  control: crewControl,
  client: crewClient,
  transport: 'none',
})
```

## Rules

- Register the plugin with `definePlugin`. The function throws `MissingPluginSlotError` when a slot is absent.
- Import `@dltech/atlas-plugin-crew/pod` in the pod only. The tools read the filesystem and the ports.
- A sub-agent cannot start or steer other sub-agents. It reaches them and its parent with
  `send_message`, which the `sessions` plugin declares.
- A worktree name creates a branch and a worktree under `.atlas/worktrees`. A path adopts a worktree that git already lists.

## See also

- [The v2 package map](../../docs/decisions/0019-v2-package-map.md)
- [`packages/plugin-sdk/src/slots.ts`](../../packages/plugin-sdk/src/slots.ts)
- [`CONTEXT.md`](../../CONTEXT.md): the names session, thread, sub-agent and teammate
