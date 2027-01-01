# Software factory

A software factory is the set of routines of one project that maintain it: test health,
dependencies, docs and so on. It adds no engine, no orchestrator and no second kind of run. A job is
a routine, so its folder, backlog, KPIs, run history and publisher come from what routines already
have.

## What is stored

| Column            | Holds                                                                         |
| ----------------- | ----------------------------------------------------------------------------- |
| `Routine.jobKind` | A template key, `custom`, or null for an ordinary routine                     |
| `Project.factory` | `{ enabled, mergePolicies: { "<repo>": "manual" \| "when-green" } }`, or null |

A partial unique index allows one job of each template in a project. Custom jobs are told apart by
name. The limit on open work is `Project.backlogLimit`, which the backlog already enforces on claims.
A repository with no entry is `manual`. The setting `web.factory.mergePolicy` is the policy that a new
factory starts with, and it ships `manual`.

## The seven templates

Core holds them (`packages/core/src/factory/templates.ts`): test health, dependencies and simplify
start on; docs, production errors (needs PostHog), database (needs PlanetScale) and speed start off. A
data source is present when a secret or an access grant of the user, the project or its group has its
name.

## What a run is told

The stored prompt of a job holds only the operator's extra instructions. The control plane composes
the prompt when a run starts, from the template, those instructions, the merge policy of each
repository and the limit. A change of policy or limit therefore reaches the next run. An ordinary
routine is sent its stored prompt, unchanged. `routines.runPrompt` returns what a routine will be told.

The procedure is the built-in skill `software-factory`. A skill of the same name in the repository or
in the operator's Cloud skills replaces it.

## Turning it on and off

- Turning on is one transaction under a lock on the project row. It writes the settings and creates
  or changes the listed jobs, so a repeat or a concurrent call leaves one set of jobs.
- A listed job that is new is on. A listed job that exists stays on or paused unless the call says
  `enabled`. It keeps its time zone: the zone of the call is for new jobs.
- Without a list, a project that never had a factory gets the templates that start on. A project that
  had one gets no new job, so a deleted job does not come back.
- The `factory` tool stores a receipt for on, off and change, so a replayed call writes nothing.
- A template job that is listed with `enabled: false`, or whose data source is missing, is not
  created. Adding it later creates it paused.
- A missing data source only blocks the step from off to on, in `turnOn` and in `routines.update`. A
  job that is already on stays on, and `missingSources` of the view says what is gone.
- A job repeats, so a one-time schedule is refused for a factory job.
- A job name stands in a heading of the prompt, so a name with a line break is refused.
- Turning off keeps the jobs, their folders, backlogs and KPIs. A scheduled run of a job then advances
  its schedule and starts nothing. Run now still works.

## Surfaces

- `factory.list`, `read`, `turnOn`, `turnOff`, `update` and `addJob`. A job is changed and removed
  through `routines.update` and `routines.remove`. The combined backlog is `backlog.list`.
- `factory.list` reads jobs and backlog only for projects that have a factory, in a fixed number of
  queries. It holds the 50 oldest open decisions and `decisionsTotal`, and no KPI history. `lastRuns`
  of a project has the last run of each job that has run, so an open page can match it with the
  session states that are pushed to it.
- `routines.runs` gives the `state` of each run's session, and the failure as its `reason`.
- `factory.read` lists at most 200 shipped items and gives the true count in `shippedTotal`.
- A failed `lastRun` says why: the reason of the dispatch, or else the failure of the session.
- Every change announces `routines-changed`, so a screen reads again without polling.
- The agent has the `factory` tool for the factory of its project, and `routine` for one job.

## Deploys

The API deploys before the Trigger.dev worker. An old worker in that gap sends a job's stored prompt
and does not know that a factory is off.
