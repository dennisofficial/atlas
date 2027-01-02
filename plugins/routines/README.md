# @dltech/atlas-plugin-routines

The `routine`, `routine_kpi` and `factory` tools. A routine is a saved prompt that runs on a cron,
repeating or one time, in a new session each time.
`routine` lists, reads, creates, changes, deletes and runs the routines of this session's project.
`routine_kpi` keeps the numbers a routine is judged by.
`factory` reads and changes the software factory of this session's project.
The API composes them as the `routines` plugin.

## Owns

- The `routine` tool and its input schema, with seven actions.
- The `routine_kpi` tool and its input schema, with five actions.
- The `factory` tool and its input schema, with five actions.
- The rules between their fields: what each action needs, and when an update changes nothing.
- The descriptions the model reads for each action.

## Does not own

- The routine store, the cron parser and the scheduler. The `PodRoutines` port reaches them, and
  the control plane implements them.
- The KPI store and the limit of three KPIs per routine. `PodRoutines.kpis` reaches them.
- The factory settings, its jobs and the prompt of a run. `PodRoutines.factory` reaches them.
- The session that a run starts. `run` asks for it and returns its id.

## Entry points

| Import                                  | Use it for                                         |
| --------------------------------------- | -------------------------------------------------- |
| `@dltech/atlas-plugin-routines/core`    | `routinesCoreSlots`: no events, views or commands. |
| `@dltech/atlas-plugin-routines/pod`     | `routinesPod`: the three tools.                    |
| `@dltech/atlas-plugin-routines/control` | `routinesControl`, an empty control slot.          |
| `@dltech/atlas-plugin-routines/client`  | `routinesClient`, a client slot with no hooks.     |

## Capabilities

- `ROUTINE_TOOLS`: the list that holds `routine`, `routine_kpi` and `factory`.
- `routinesPod`: the tools, with the `PodRoutines` port of the pod context.

## Plugin contributions

### Pod tier (`routinesPod`)

| Kind       | Name                                | What it adds                                                                                              |
| ---------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Tool       | `routine`                           | The seven actions below.                                                                                  |
| Tool       | `routine_kpi`                       | The five KPI actions below.                                                                               |
| Tool       | `factory`                           | The five factory actions below.                                                                           |
| Prompt     | `routines.schedule`                 | Tells the main thread how to schedule a new session, one time or repeating. See `references/routines.md`. |
| Child deny | `routine`, `routine_kpi`, `factory` | A sub-agent cannot call the tools.                                                                        |

`routine` takes one `action`:

| Action        | Needs                                     | What it does                                                                                                                      |
| ------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `list`        | nothing                                   | Name each routine with its id, cron, state and next run.                                                                          |
| `get`         | `routineId`                               | Read one routine and its full prompt.                                                                                             |
| `create`      | `name`, `prompt`, `cron`, `timezone`      | Save a routine in this project.                                                                                                   |
| `update`      | `routineId`, and at least one other field | Change the fields passed. `enabled: false` pauses the routine. A `null` `model`, `effort` or `fast` restores the project default. |
| `delete`      | `routineId`                               | Remove a routine for good. Its past sessions stay.                                                                                |
| `run`         | `routineId`                               | Start the routine now, off its schedule, in its own session.                                                                      |
| `read_folder` | `routineId`                               | Copy the folder of a routine of this project to `$ATLAS_HOME/routine-copies/<routineId>`, read-only.                              |

`read_folder` answers the path, up to 200 files with their sizes, and `NOTES.md`. Nothing in the
copy is uploaded, and the next call replaces it. For the routine of this run it copies nothing and
names `$ATLAS_ROUTINE_DIR`.

The tool is immediately callable, so the model calls it by name without discovery.

`routine_kpi` takes one `action`. In a run of a routine, no `routineId` is passed: the port acts on
that routine. Anywhere else, pass `routineId`.

| Action   | Needs                                                 | What it does                                                                    |
| -------- | ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| `list`   | nothing                                               | Name each KPI with its latest value, change and target.                         |
| `define` | `key`, `label`, `better`                              | Add a KPI. `unit`, `target` and `points` (`{at, value}`, history) are optional. |
| `change` | `key`, and one of `label`, `unit`, `better`, `target` | Edit a KPI. A `null` `target` removes the target.                               |
| `record` | `key`, `value`                                        | Store the value of this session. A second record replaces it.                   |
| `remove` | `key`                                                 | Delete the KPI and its history.                                                 |

It refuses a field that the action does not take, so no value is dropped without a word.

`factory` takes one `action`. One job is changed, run or deleted with `routine`.

| Action    | Needs                             | What it does                                                            |
| --------- | --------------------------------- | ----------------------------------------------------------------------- |
| `read`    | nothing                           | Show whether it is on, its policies, limit, jobs and missing sources.   |
| `on`      | `timezone`                        | Turn it on. Create or change the listed `jobs`.                         |
| `off`     | nothing                           | Stop scheduled runs. Jobs and history stay.                             |
| `change`  | `repositories` or `openWorkLimit` | Set the merge policy of repositories, or the limit on open work.        |
| `add_job` | `timezone`, `kind`                | Add one job. A custom job also needs `name`, `instructions` and `cron`. |

`on` without `jobs` creates the jobs that start on, but only for a project that never had a factory.
A project that had one keeps its jobs and gets no new job. A listed job that exists stays on or
paused unless the call passes `enabled`. A replayed `on`, `off` or `change` writes nothing.

## Usage

```ts
import { definePlugin } from '@dltech/atlas-plugin-sdk'
import { routinesClient } from '@dltech/atlas-plugin-routines/client'
import { routinesControl } from '@dltech/atlas-plugin-routines/control'
import { routinesCoreSlots } from '@dltech/atlas-plugin-routines/core'
import { routinesPod } from '@dltech/atlas-plugin-routines/pod'

definePlugin({
  name: 'routines',
  ...routinesCoreSlots,
  pod: routinesPod,
  control: routinesControl,
  client: routinesClient,
  transport: 'none',
})
```

## Rules

- The tool reaches one project only: the project of this session. No other project is reachable.
- Give `create` a value for `model`, `effort` and `fast`, or omit the field to follow the project
  default. `create` refuses `null` for these three. `enabled` defaults to `true`.
- Read `cron` as five fields in the IANA zone of `timezone`. The control plane refuses a cron that it cannot parse. It refuses an unknown timezone. It refuses a repeating cron that runs more often than every five minutes.
- Pass `once: true` for a one-time run. It runs at the next match of `cron`, then turns off and shows as `finished`. A new `cron`, `timezone` or `once` value arms a finished routine again.
- `publisher` says who publishes a run: `operator` (the default) or `atlas-bot`, which commits and
  opens pull requests as the Atlas bot. Without it, a routine that a bot session creates also
  publishes as the Atlas bot.
- A pod whose routines port is empty fails every action with the port's reason.

## See also

- `docs/architecture.md`
- `docs/decisions/0019-v2-package-map.md`
- `packages/plugin-sdk/src/routines.ts` for the `PodRoutines` port.
- `packages/plugin-sdk/src/routine-kpis.ts` for the `PodRoutineKpis` port.
