# Routines

A routine starts a new session with a saved prompt at a set time. The session has its own pod and clone and no memory of this conversation. Use `routine`; it reaches this session's project only.

Choose by what should start the work:

| Start | Tool |
| --- | --- |
| One set time, such as tomorrow at 9:00 | `routine` with `once: true` |
| A repeating time | `routine` |
| Now | `spawn_session` or `spawn_teammate` |
| A pull request or workflow event, in this thread | `subscription` |

## Schedule one session

Run `date` first when the operator gives a relative time such as "in two hours". Then pin the minute, hour, day and month in `cron`. Read them in `timezone`, the operator's IANA zone. `list` shows the zone of existing routines; ask when nothing states it.

```json
{
  "action": "create",
  "name": "Check error rate after release",
  "prompt": "The billing release (PR #412) deployed on January 4. Compare ...",
  "cron": "0 9 5 1 *",
  "timezone": "Europe/London",
  "once": true
}
```

The routine runs at the next match, then turns off. Check the next run in the reply, which is in UTC: a time that already passed means next year. The session can start up to a minute or so after the set time.

## Write the prompt

Nobody answers questions during the run. Name the goal, the repository facts it needs, the commands, where the result goes and what it must not do. Replace "this", "today" and "the PR above" with names, dates and links. Uncommitted work and `$ATLAS_CONTEXT_DIR` files do not travel, so push a branch and name it.

## Who publishes

`publisher` on `create` and `update` is `operator` (the default) or `atlas-bot`. With `atlas-bot`, each run commits, opens pull requests and comments as the Atlas GitHub App, and its commits show Verified. Set it only when the operator asks. A routine you create from a bot run is `atlas-bot` unless you pass `publisher`.

A bot run needs the App on the repository and the operator's own push access there. A change under `.github/workflows/` also needs the App's `workflows: write` permission. In that run, commit with `git`, publish with `publish_branch` instead of `git push`, and use `gh` for the pull request.

## Keep state between runs

Each routine has one folder that lasts between its runs: `$ATLAS_ROUTINE_DIR` in every run. It is an ordinary directory and Atlas saves changes by itself. `NOTES.md` is shown to each new run, and executables in `bin/` are on PATH. Say in the prompt what the run must note there. A routine keeps its notebook in this folder, not in a memory. The folder holds any file, such as a clip that a later run posts. `.git`, `node_modules` and symbolic links are not saved.

Any session of the project can read the folder of a routine with `routine` action `read_folder` and its `routineId`. The reply names a local copy. A change to the copy is never uploaded, and reading the folder again replaces it. No session can write to the folder of another routine. To leave a routine something, add a backlog item for it: `backlog` action `add` with `routine` set to its id. Its next run is told that items wait.

When two runs change one file, both versions stay. The other one is named like `NOTES.other-run-1a2b3c4d.md`. Merge it, then delete it.

## Keep KPIs

A routine has at most 3 KPIs, shown on its page. Use `routine_kpi`, with the actions `list`, `define`, `change`, `remove` and `record`. In a run, pass no `routineId`: it is this routine. In any other session, pass the `routineId` of a routine in this project.

```json
{
  "action": "define",
  "key": "outdated-deps",
  "label": "Outdated direct dependencies",
  "better": "lower",
  "target": 0,
  "points": [{ "at": "2027-01-01", "value": 19 }]
}
```

- `define` takes `key`, `label` and `better`, and optionally `unit`, `target` and `points`. `points` moves earlier history in, so a number you already keep in `NOTES.md` needs no fresh start.
- `record` takes `key` and `value`. A session holds one reading per KPI, so recording again replaces it.
- `change` edits `label`, `unit`, `better` or `target`. A `null` target removes the target.
- `remove` deletes the KPI and its readings.

A run of a routine that has KPIs is told to record each one before it finishes. Record a measured value only, and leave out one you could not measure. The first `define` needs an ask, from the operator or from the routine's prompt.

## Software factory

The software factory is a set of routines of a project, one for each maintenance job, such as test health, dependencies or docs. Use `factory` to read it, turn it on or off, set the merge policy of each repository and the limit on open work, and add a job. Change, run or delete one job with `routine`. A job's prompt holds only the operator's extra instructions: each run adds the job, the merge policy and the limit, and follows the built-in `software-factory` skill. Turn the factory on or change it only when the operator asks.

## Change or stop a routine

- `update` with `enabled: false` pauses. `delete` removes the routine and keeps its past sessions.
- `list` shows a one-time routine that ran as `finished`. A new `cron` or `timezone` arms it again, so reuse it rather than creating a copy.
- A one-time run that cannot start does not retry. The operator gets a notification.
- A repeating routine skips a run while its previous session still works, and runs at most every 5 minutes. A one-time routine has neither limit.
