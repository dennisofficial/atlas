# @dltech/atlas-plugin-shells

Background shells for a pod: start a command that outlives the turn, read what it prints, answer
its prompt, stop it and list it. The API composes it as the `shells` plugin, and a surface reads
its roster view.

## Owns

- The shell tools: `shell_output`, `shell_input`, `shell_kill` and `shell_list`. A `bash` call starts
  a shell when it sets `background: true`, or when it runs in the foreground past 60 s. This plugin
  records the shell in both cases.
- The record of each shell: its name, its status, its printed size and its read cursor. A shell is
  named by the description the agent gave, or by its command when the call gave none.
- The `shells` view, which folds the `background-shell-*` events into one row for each shell. An
  `input-posted` event that carries the ending settles its row at once, so a client shows the ending
  while the thread is still busy.
- The `shells.background` prompt fragment.

## Does not own

- A command that the model waits on. The harness tool set gives the model `bash` for it.
- The terminal pane and the way a surface draws it. The surface reads the `shells` view.

## Entry points

| Import                                | Use it for                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-plugin-shells/core`    | `shellsCoreSlots`, the `shells` view fold, its schemas and `ShellRow`.                            |
| `@dltech/atlas-plugin-shells/pod`     | `shellsPod`: four tools, the hooks and the prompt fragment.                                       |
| `@dltech/atlas-plugin-shells/control` | `shellsControl`, an empty control slot.                                                           |
| `@dltech/atlas-plugin-shells/client`  | `shellsClient`, `shellsOfView`, `shellRosterOf` and the `ShellRoster` and `ShellRosterRow` types. |

## Capabilities

### Read the open shells

- `openShellsView`, `OPEN_SHELLS_VIEW`, `lostShellsIn(state)`: a host view with the shells that started and never ended. The reconcile at a claim reads it with `ctx.view`; a lookup by shell id reads `ctx.history()`.

### Read the roster

- `shellsView`: the view fold with the name `shells`.
- `foldShells(state, event)`: add or update one row. The status is `running`, `exited`, `killed` or `overflowed`.
- `shellsOfEvents(events)` and `shellsOfView(views)`: the rows of a log or of a view record.
- `shellRosterOf(views)`: the running shells, their count and whether one waits for input.
- `looksLikePrompt(text)` (pod tier): true when the printed text ends in a prompt.

## Plugin contributions

### The tools the model sees

| Tool           | What it does                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `shell_output` | Read what the shell printed since the last read. Each call consumes what it returns.                                          |
| `shell_input`  | Write `text` to the stdin of a shell that `bash` started with `input: true`. Set `end` to close the stdin for good.           |
| `shell_kill`   | Signal the whole process group. Return the next unread chunk, at most 32,768 bytes, with the count of characters that remain. |
| `shell_list`   | List the shells this session started, with id, command, state and printed size. `runningOnly` leaves out ended shells.        |

### The slots

`shellsPod` gives the four tools, the after-tool hook, the daemon listener, the daemon relink
listener, the reconcile, the `/shell-kill` handler and the `shells.background` prompt fragment. Each
shell exit wakes the model. The fragment rules out polls and sleeps. It tells a sub-agent to stop unused shells with `shell_kill` and start servers with `service`. The sub-agent must answer its parent in the turn after the last background shell exits.
- `shells-adopted-bash` (afterTool): drafts `background-shell-started` when a `bash` call returns
  a backgrounded shell, and records that the shell has a stdin.
- The thread-local daemon listener records shell endings only for shells owned by that thread.
- One runtime-owned live publisher reads shell output and publishes it once for the whole session,
  even when several sub-agent contexts listen to the same daemon. A late child does not replay old
  bytes, and a child's exit does not stop publishing. Daemon replacement resets the live byte cursor
  and UTF-8 decoder; tool read cursors remain thread-local.
- The reconcile runs when a host takes the session over, when the daemon restarts under the same
  host and when the daemon link comes back. It adopts each open shell the daemon still lists, and it
  records the real ending of a shell that the daemon lists as ended. It records no ending for a
  shell while the daemon does not answer what became of it. A shell that the daemon no longer holds
  after a lost link ends with `killedBy: EKilledBy.LostContact`, so its result is unknown. A pod that
  only slept and woke posts no ending.

`shell_output` marks a shell that waits for input and sends the `background-shell-awaiting-input`
notice.

`shellsCoreSlots` gives the `shells` view, the `openShellsView` host view and one command:

| Command       | Argument | What it does                                                          |
| ------------- | -------- | --------------------------------------------------------------------- |
| `/shell-kill` | `<id>`   | Stop a running shell. Runs in the host, never in a session catalogue. |

The `/shell-kill` handler in `shellsPod` stops the shell the same way the `shell_kill` tool does and
forgets the awaiting-input mark of the shell. It then appends one `command-applied` row that names
the inbox id, and returns `done`. A kill that the daemon refuses, such as a replay of a kill that
already happened, settles the command with the daemon's own sentence.

`shellsClient` gives one hook, `shells-roster`, which applies to the `background-shell-*` events.

## Usage

```ts
import { definePlugin } from '@dltech/atlas-plugin-sdk'
import { shellsClient } from '@dltech/atlas-plugin-shells/client'
import { shellsControl } from '@dltech/atlas-plugin-shells/control'
import { shellsCoreSlots } from '@dltech/atlas-plugin-shells/core'
import { shellsPod } from '@dltech/atlas-plugin-shells/pod'

definePlugin({
  name: 'shells',
  ...shellsCoreSlots,
  pod: shellsPod,
  control: shellsControl,
  client: shellsClient,
  transport: 'stream',
})
```

## Rules

- Import the pod tier in a pod only. It calls the host of the session.
- Import the core tier in a client. It is pure and reads no filesystem.
- Do not call `shell_output` to learn whether a shell ended. The ending arrives as its own event.
- The stdin of a shell is a pipe, not a terminal. A full-screen program does not work there.

## See also

- `docs/architecture.md`
- `docs/decisions/0019-v2-package-map.md`
- `packages/plugin-sdk/src/slots.ts` for the `PodSlot` contract.
