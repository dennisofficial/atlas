# @dltech/atlas-plugin-backlog

The `backlog` tool. A backlog is the one ordered list of work items of a project, which sessions and
the operator share. The tool lists, reads, adds, updates, claims, releases and asks about the items
of this session's project. The API composes it as the `backlog` plugin.

## Owns

- The `backlog` tool and its input schema, with seven actions.
- The rules between its fields: what each action needs, and when an update changes nothing.
- The text that the model reads: the tool description and each result.

## Does not own

- The backlog store, the order, the claims and the decisions. The `PodBacklog` port reaches them,
  and the control plane implements them.
- The state rules of an item. `@dltech/atlas-core` holds them.
- The screen where the operator reads items and answers a question.

## Entry points

| Import                                 | Use it for                                        |
| -------------------------------------- | ------------------------------------------------- |
| `@dltech/atlas-plugin-backlog/core`    | `backlogCoreSlots`: no events, views or commands. |
| `@dltech/atlas-plugin-backlog/pod`     | `backlogPod`: the `backlog` tool.                 |
| `@dltech/atlas-plugin-backlog/control` | `backlogControl`, an empty control slot.          |
| `@dltech/atlas-plugin-backlog/client`  | `backlogClient`, a client slot with no hooks.     |

## Capabilities

- `backlogPod`: the tool, with the `PodBacklog` port of the pod context.

## Plugin contributions

### Pod tier (`backlogPod`)

| Kind   | Name           | What it adds                                                                                   |
| ------ | -------------- | ---------------------------------------------------------------------------------------------- |
| Tool   | `backlog`      | The seven actions below.                                                                       |
| Prompt | `backlog.work` | Tells the main thread and each sub-agent to claim an item before it changes code for the item. |

`backlog` takes one `action`. `item` is the number of an item.

| Action    | Needs                                               | What it does                                                                                    |
| --------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `list`    | nothing                                             | Name the open items in rank order. `query`, `states` and `routine` narrow the list.             |
| `read`    | `item`                                              | Show one item: evidence, report, decision, sessions and history.                                |
| `add`     | `title`, `problem`                                  | Add an item. `evidence`, `report`, `routine` and `place` are optional.                          |
| `update`  | `item`, and at least one field to change            | Change the text, `routine` or `place`, link `pullRequest`, or set `state`.                      |
| `claim`   | `item`, `area`                                      | Take the item for this session. `area` names the files or folders that the session will change. |
| `release` | `item`                                              | Give the item back. `note` is optional.                                                         |
| `ask`     | `item`, `question`, `options`, `recommended`, `why` | Put a question to the operator. The claim ends.                                                 |

## Usage

```ts
import { definePlugin } from '@dltech/atlas-plugin-sdk'
import { backlogClient } from '@dltech/atlas-plugin-backlog/client'
import { backlogControl } from '@dltech/atlas-plugin-backlog/control'
import { backlogCoreSlots } from '@dltech/atlas-plugin-backlog/core'
import { backlogPod } from '@dltech/atlas-plugin-backlog/pod'

definePlugin({
  name: 'backlog',
  ...backlogCoreSlots,
  pod: backlogPod,
  control: backlogControl,
  client: backlogClient,
  transport: 'none',
})
```

## Rules

- The tool reaches one project only: the project of this session. A session with no project gets a
  refusal.
- A claim belongs to the session, also when a sub-agent or another nested thread makes the call.
- A sub-agent has the tool, and every action works in it. Its actor and its claim are the session.
- A search with `query` and no `states` looks in every state, which includes `dropped`.
- In a routine run, `list` shows the items of that routine and `add` gives the routine the new item.
  `routine` takes a routine id, `all` (`list` only) or `none`.
- An action refuses a field that it does not take, so nothing is lost in silence.
- `state` takes `dropped`, `shipped` or `found`. `dropped` needs `reason`, and takes
  `basis`: the `commit` and the `files` that the drop depends on.
- `report` holds up to 100,000 characters. `read` shows it last, and `list` leaves it out.
- A claim, an update, a release or a question that the backlog refuses is a normal result. It starts
  with `Not claimed`, `Not changed`, `Not released` or `Not asked`.
- `ask` takes two to eight different `options`, and `recommended` is one of them. The operator's
  answer arrives as a message in the main thread of the session that asked, also when a sub-agent
  asked. Do not poll for it.
- A pod whose backlog port is empty fails every action with the port's reason.

## See also

- `docs/slices/project-backlog.md`
- `packages/plugin-sdk/src/backlog.ts` for the `PodBacklog` port.
