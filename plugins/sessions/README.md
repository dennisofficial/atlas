# @dltech/atlas-plugin-sessions

The tools a pod uses to reach other sessions, and the plan view. The API composes it as the
`sessions` plugin; a surface reads the plan and the peer tree from the client tier.

## Owns

- Eight tools: `send_message`, `archive_session`, `rename_session`, `spawn_session`,
  `spawn_teammate`, `list_sessions`, `list_projects` and `list_teammates`.
- The `plan` view, which folds the plan tasks the model keeps for its turn.
- The `sessions.peers` prompt fragment. It tells the main thread what `spawn_session` and
  `spawn_teammate` create, and to ask for a report in the brief. In a session that another session
  started, it names the spawner, which is not the owner. That session reports the outcome to the
  operator in its own thread. It sends to `parent` only a requested report, a blocker or an answer.

## Does not own

- The session store and the sandbox of a spawned session. The `PodSessions` port owns them.
- The `nestPeers` tree of teammates under each spawner. `@dltech/atlas-core` owns it, and the client tier re-exports it.
- Stopping a session. The operator does that.
- The title of a session. The control plane stores it. The `rename_session` tool and the `rename`
  command (`@dltech/atlas-native-commands`) both set it through `renameSession`.

## Entry points

| Import                                  | Use it for                                                                  |
| --------------------------------------- | --------------------------------------------------------------------------- |
| `@dltech/atlas-plugin-sessions/core`    | `sessionsCoreSlots` with the `plan` view, `PLAN_VIEW` and `planViewSchema`. |
| `@dltech/atlas-plugin-sessions/pod`     | `sessionsPod`: the eight tools and the `sessions.peers` prompt fragment.    |
| `@dltech/atlas-plugin-sessions/control` | `sessionsControl`, an empty control slot.                                   |
| `@dltech/atlas-plugin-sessions/client`  | `nestPeers` and `planOfView`.                                               |

## Capabilities

### Read the plan

- `PLAN_VIEW`: the view name, `plan`.
- `planViewSchema`: the schema of the plan view. The fold itself stays in `@dltech/atlas-core`.
- `planOfView(views)`: the `PlanTask[]` of the plan view, or an empty list. The core tier exports the types `PlanTask` and `PlanViewState`.

### Build the peer tree

- `nestPeers(rows)`: `PeerRow` rows to a `PeerTreeNode` tree by `spawnedBy`. A row with `nested: false`, a row with no
  spawner, a row whose spawner is not in the rows and a row whose spawner is archived all become a root.

## Plugin contributions

### The tools the model sees

| Tool              | What it does                                                                                                                                                                                                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `send_message`    | Send `{to, text, files?}` to any agent or session of the operator's, or to `parent` for whoever started you. `files` names sandbox paths that arrive as durable attachments.                                                                                                                         |
| `archive_session` | Archive a session this session spawned, once its work is done. Same archive as the operator's button.                                                                                                                                                                                                |
| `rename_session`  | Rename this session to `title`, only when the operator asks. It reaches no other session, and a sub-agent cannot call it.                                                                                                                                                                            |
| `spawn_session`   | Create an independent session at the top level, like the new-session button. `brief` is its first message. `projectId` creates it in another project of the operator's instead of this one.                                                                                                          |
| `spawn_teammate`  | Create a teammate nested under this session. It reaches you with `send_message` to `parent`.                                                                                                                                                                                                         |
| `list_sessions`   | List the sessions of this session's project, with the current one marked and each teammate indented under its spawner. `allProjects: true` lists every project the operator owns, grouped by project with its id, empty projects included. Archived sessions show only with `includeArchived: true`. |
| `list_projects`   | List every project the operator owns with its id, including a project with no sessions, and mark this session's project. Pass a `projectId` from this list to `spawn_session` to start a session in another project.                                                                                 |
| `list_teammates`  | List the nested teammates of this session, newest first.                                                                                                                                                                                                                                             |

Every line of a session list names whether the session is working, idle, failed or archived.

The `archive_session` output carries the archived session's `name` when its title is known.

Both spawn tools take an optional `title`, the name of the new session. A session with
no brief and no files waits for a message. With `files` alone, its first message names the files.

Both spawn tools take `files`: text or binary files in `$ATLAS_CONTEXT_DIR`. Use absolute paths inside that folder or paths relative to it, not to the project directory. An unsafe, missing or oversized file stops the entire spawn.

The tools read each file before the spawn. The new session gets its own copy at the same relative path before its first turn. A later host takeover does not overwrite that copy.

### The slots

`SESSION_TOOLS` holds the eight tool names, and `SESSION_CHILD_DENIED` names the three a sub-agent may not call. The pod entry also exports one class for each tool and `PeerSessionsFragment`.

`sessionsCoreSlots` gives the `plan` view and no events or commands. The client tier gives
functions, not a slot object; the API passes `client: { hooks: [] }`. The control tier is empty,
and it re-exports the core tier.

## Usage

```ts
import { definePlugin } from '@dltech/atlas-plugin-sdk'
import { sessionsControl } from '@dltech/atlas-plugin-sessions/control'
import { sessionsCoreSlots } from '@dltech/atlas-plugin-sessions/core'
import { sessionsPod } from '@dltech/atlas-plugin-sessions/pod'

definePlugin({
  name: 'sessions',
  ...sessionsCoreSlots,
  pod: sessionsPod,
  control: sessionsControl,
  client: { hooks: [] },
  transport: 'none',
})
```

## Rules

- A pod with no sessions port refuses `spawn_session` and `spawn_teammate`. `send_message`
  returns a refusal when it reaches no agent or session.
- A spawn carries at most 32 files, 2 MB each and 4 MB in all. For a symlink, the tool sends the target's contents.
- `send_message` carries at most 20 files, and each file is at most 100 MiB.
- Use `spawn_teammate` for a workstream this session owns. Use `spawn_session` only for work that
  belongs to the operator.
- Every session tool is immediately callable. `send_message` refuses an id that names no agent or session of the
  operator's, and the refusal names the tools that list ids.
- `archive_session` archives only a session this one spawned: a teammate or a `spawn_session`
  session. Any other session is refused. A session that is still working is archived too, and its turn stops.

## See also

- `docs/architecture.md`
- `docs/decisions/0020-v2-sub-agent-worktrees-and-peer-sessions.md`
- `packages/plugin-sdk/src/slots.ts` for the `PodSlot` contract.
