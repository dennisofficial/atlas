# @dltech/atlas-pods

The sandbox provider layer and the pod job logic that runs: the Agent37 adapter,
the pod sleep, resize, disk-grow and orphan sweeps, the control-plane plugin list, and the env
they read. `apps/api` and `apps/trigger` both use it. It has no framework import.

## Owns

- The `SandboxProvider` port and the Agent37 adapter that implements it.
- The sandbox provider factory and the sandbox run-close bookkeeping.
- Reading a session's `SandboxConfig` from the database and the platform credentials.
- The pod job bodies: sleep, resize, disk grow, and the agent37 usage reconcile.
- The pod identity rules (`pods`, `podStillRetirable`) and the pod sweep.
- The control-plane plugin list and `jobsControlPlaneOf`.
- `readPodsEnv`, the env the providers and jobs read.

## Does not own

- The NestJS wiring, controllers and routers. `apps/api` owns them. The trigger.dev task
  definitions are in `apps/trigger`.
- Task ids and payload schemas. `@dltech/atlas-jobs` owns them.
- The control plane store and its transactions. `@dltech/atlas-control` owns them.

## Entry points

| Import                 | Use it for                                                                 |
| ---------------------- | -------------------------------------------------------------------------- |
| `@dltech/atlas-pods`   | The whole public surface: env, sandbox providers, pod jobs, plugin list.   |
| `@dltech/atlas-pods/*` | One module by path, such as `@dltech/atlas-pods/sandbox/sandbox-provider`. |

## Capabilities

### Read the env

- `readPodsEnv(env?)` reads `PodsEnv` and throws `PodsEnvError` naming every missing var.
- Required: `DAEMON_SECRET`, `SECRETS_ENCRYPTION_KEY`, `ATLAS_API_ORIGIN`.
- Optional: `AGENT37_API_KEY`/`AGENT37_TEMPLATE_ID`, `AGENT37_CPU`, `AGENT37_MEMORY_GB`,
  `AGENT37_DISK_GB`, `ATLAS_DAEMON_BUNDLE`, `AGENT_HOST_PUBLIC_URL`.
- `PodsEnv.agent37` is `null` unless both `AGENT37_API_KEY` and `AGENT37_TEMPLATE_ID` are set.
- Defaults: 2 vCPUs, 4 GB memory, 20 GB disk, and `https://api.byatlas.io` for the public URL.
- `agent37Of(env)`, `publicUrlOf(env)` and `daemonBundlePathOf(env)` from `@dltech/atlas-pods/env`
  each read one part of `PodsEnv`, for an app that validates its own variables.

### Reach a sandbox

- `sandboxProviderOf({ env, db })` builds the Agent37 provider from the env, or `null` when
  `env.agent37` is `null`.
- `SandboxProvider` has `wake`, `stop`, `keepAlive`, `resize`, `delete` and `list`, plus
  `listRetired`, `sleepRetired` and `deleteRetired` for the instances a replace left behind. A wake has no
  deadline of its own while Agent37 reports an in-progress status (`provisioning`, `starting`,
  `waking`, `restarting`, `updating`, `stopping`): it keeps polling every 500 ms until Agent37
  settles the instance. A read that times out or hits a network error is not an answer: the wait
  reads again. Only the signal of the caller that owns the sandbox ends that wait: a lease
  loss, a drain or a runtime stop closes it. A turn stop does not, because it ends only that turn's
  wait on the setup gate.
  Once Agent37 reports `running`, the Atlas daemon in the pod must answer within
  `DAEMON_READY_DEADLINE_MS` (2 minutes). A wake that created or repaired the pod waits for it
  itself. A resumed pod's wake returns at `running` with `daemonVersionDeferred`, and the host's
  first link readiness after that wake has the same deadline. That deadline pauses only
  while a crash-loop repair waits on a transient Agent37 status such as `updating`. A start call that times
  out or answers `202 starting` is not a failure: the wake reads the instance instead of trusting
  the answer. A start refusal the account cannot change, such as `401` or `capacity_unavailable`,
  fails the wake at once instead of re-issuing the start. An Agent37 capacity failure gets a message
  that names the next step.
- A provider also answers `instanceIdOf({ target })`, `sleepAgeMsOf({ target })`, `podDiskGb()` and
  `resizeState({ target, shape, diskGb })`. `resizeState` reads a disk resize as done only once the
  disk reached `diskGb`. `sleepAgeMsOf` is how long the pod has slept, or `undefined`
  when it is awake or has never slept. The base class answers
  `undefined`, `undefined`, `undefined` and `EPodResizeProbe.Unknown`.
- `sandboxSleeperOf({ config, sandbox })` and `sandboxResizerOf({ config, sandbox })` take a
  `SandboxConfigSource`.
- `podSleeperOf({ env, db })` and `podResizerOf({ env, db })` wire the provider and the config
  source for a pod. Both throw `SandboxNotConfiguredError` when the session has no usable
  credential.
- `podRetirerOf({ env, db, log? })` gives a `SandboxRetirer`. `retire` renames the Agent37 instance `atlas-retired-<podSessionId>`, clears its
  metadata, sets `{ atlasRetiredPodSessionId, atlasRetiredAt }` and reads it back, so no sweep
  attributes the instance and a later sweep deletes it once its grace has passed; it throws while
  the pod key is still there, and a 404 counts as retired. `unlink`
  (`unlinkAgent37Instance`) clears the session's instance link and
  status only while it still names that instance, marks `contextRestorePendingAt`, and announces.
- `seedStatus` takes an optional `instanceId`; with it, a seed lands only while the row links that
  instance, so a late wake of a retired instance cannot re-status the row.
- A `DaemonEndpoint` carries `start`: `EPodStart` says the wake created the pod, woke it,
  repaired a crash loop, or found it already `running`. Agent37 also returns optional `stages`:
  `instanceStartMs` measures start to running (zero if already running), and `daemonReadyMs`
  measures running to a compatible daemon response, including a daemon restart. Both use a
  monotonic clock. A resumed pod (woke or already `running`) skips the `/version` probe: its
  `daemonReadyMs` is 0 and `daemonVersionDeferred` is true, so the caller checks the daemon
  version on the link hello with `SandboxProvider.verifyDaemon({ target, signal, hello })`. A
  call without `hello` runs the full wait, which is the fallback when the link cannot connect.
  `stages` also carries `settleWaitMs`, `startCallMs` (the start call with its `409 try_again`
  retries), `startRetries`, `runningWaitMs`, `retries` (all retried answers of the wake), for a
  created pod `createCallMs` and `createRunningMs`, and `sleptForMs` for a pod that was asleep:
  the wake start minus Agent37's `slept_at`. Agent37 retries a `409 try_again` after 1 s,
  1 s, 2 s and then every 3 s, and polls the running status every 500 ms.
- A wake that fails throws `WakeFailedError` (`sandbox/wake-failure`), a `SandboxUnavailableError`
  whose `report` names the `reason` (`EWakeFailure`), the `stage` (`EWakeStage`), the instance id,
  the elapsed time, the retry count and the last answer, and whose `wakeFailure` carries that side
  with the provider's own message as `sandboxReason`. A daemon that misses its deadline reports
  `EWakeFailure.Deadline` at stage `daemon`, with a message that names the daemon.
  `daemonDeadlineFailureOf({})` from `@dltech/atlas-pods/sandbox/wake-deadline` builds the same
  failure for a host whose link never became ready. A wake the
  caller cancelled throws a plain `SandboxUnavailableError`.
- `agent37StartFailureOf({ status, reason, enteredStatusAtMs })` is the one rule for a failed
  start: a `failed` or `error` status, or an asleep (`sleeping`, `stopped`) status whose
  `status_reason` Agent37 stamped at or after the instance entered it.
  `agent37EnteredStatusAtMsOf({ instance, wakeStartedAtMs })` gives that instant. Agent37 keeps the most
  recent lifecycle failure in `status_reason` after it has moved on and returns an instance whose
  start it gave up on to `sleeping`, so a `waking`, `starting`, `provisioning`, `restarting`,
  `updating` or `running` status never counts, whatever the reason says. The wake fails at once as
  `EWakeFailure.Provider` when the rule holds, carrying `sandboxReason`, the provider's own note,
  and `readStartedAt`, the instant of the read that saw the reason. An instance that goes back to
  sleep without a reason Agent37 stamped after it slept is started again rather than failed; while
  that `start` is in flight the wake reads the instance every 500 ms, so the start call's 15 minute
  HTTP timeout never becomes the wake's.
- On that failure the provider seeds the session's sandbox status with the status Agent37 reported
  (`failed`, `sleeping` or `stopped`) and the `sandboxReason` stamped at `readStartedAt`, so a
  `running` write that landed after that read wins the guard (`seedFailedStartOf` in
  `sandbox/agent37/agent37-provider-failure`). An Agent37 `error` seeds as `failed`. No other
  status is seeded.

### Call the Agent37 API

- `liveAgent37Client({ apiKey })`: the Agent37 API client, for a consumer that lists instances or
  meters usage.
- `platformCredentialsOf({ env })`: the platform credential, or the gap that names why the env
  gives none.
- `isAgent37Missing(failure)` from `@dltech/atlas-pods/sandbox/agent37/agent37-client`: says if the
  failure means that the instance is gone.
- `waitForAgent37Instance({ client, instanceId, budgetMs?, signal? })`: polls the instance until it
  is `running`. It throws when the instance settles on another status. Without `budgetMs` it has no
  deadline.
- `agent37DiskOf({ client }).runningPods()`: the disk use of each running pod instance.
- `AGENT37_POD_SESSION_KEY`: the instance metadata key that holds the pod session id.
- `AGENT37_MAX_DISK_GB`: the largest disk any Agent37 shape holds.

### Read the sandbox config

- `readSandboxConfig({ db, platform, sessionId })` returns the platform credentials
  and the vcpus, memory and disk the session asked for.
- `sandboxConfigSourceOf({ db, env })` gives the read as a `SandboxConfigSource`.
- `sandboxConfigOf({ credentialSource, project, groupSettings, personalSettings, platform })` gives
  the same config from layers that the caller already read.
- `SessionNotFoundError` is what an unknown session raises.
- A session whose credential source is not the platform reads as `{ configured: false }`.

### Name and locate a sandbox

- `sandboxNameOf(sandboxSessionId)`, `isPodSandboxName(name)` and `podSessionIdOfSandboxName(name)`
  convert between a pod session id and its sandbox name (`POD_SANDBOX_PREFIX`).
- `agent37DaemonToken({ secret, podSessionId })`: the daemon token that the Agent37 instance of that
  pod presents, derived from the secret and the instance name.
- `githubCloneUrlOf(repo)` gives a clone URL. The paths inside a sandbox live in `@dltech/atlas-core`.
- `DAEMON_BUNDLE_ROUTE` and `DAEMON_VERSION_HEADER` name the daemon bundle route and its version
  header.
- `new SecretCipher(key)` encrypts and decrypts a stored secret with `encrypt` and `decrypt`.

### Run a pod job

- `runPodSleep`, `runPodResize`, `runPodReplace`, `runPodDiskGrow`, `growPodDisk` are plain
  functions over injected deps: no database, clock or network of their own.
- `runPodReplace({ deps, podSessionId, instanceId })` retires the instance, unlinks it, then
  revokes the lease of the pod session and each session placed on it at the current epoch with
  `wantsHolder`, re-reading a moved epoch up to `POD_REPLACE_REVOKE_TRIES` times. A rerun is safe.
- `readPodRebootFacts` reads a session's reboot facts from a `ControlPlane`.
- `readPodStopBusy` reads what holds a stop: the setup script and an agent turn. The stop waits for
  them and then sleeps the pod.
- `readPodResizeBusy` reads what holds a resize: the setup script, shells, services and a
  foreground bash command. Agent turns, other tool calls and sub-agents never hold one.
  `podBusyFactsOfState({ state, now })` reads the same facts from a folded session view.
- A whenIdle `runPodResize` on a busy pod records the wait once and ends. `podResizeOnIdleHook({
  dispatch, warn })` is the control-plane view hook that pushes the waiting resize when an append
  takes the pod from busy to idle. The resumed run claims the wait, so one wait resizes once. A run
  that a newer generation superseded posts no `pod-resized` notice.
- `POD_RESIZE_MAX_DURATION_SECONDS` is the pod-resize task budget. It outlasts the slowest
  agent37 resize, so a provider timeout fails the run before trigger.dev kills it.
- `reconcileAgent37Usage` meters the instances the wallet billed.
- `recordSandboxRunOpen`, `recordSandboxRunClose` and `recordSandboxRunMeterMany` write the run rows
  that attribute and bill pod compute; the last one meters many instances from one store read.
  `sandboxComputeFor({ sessionId })` reads the compute of one session.
- `applySandboxStatus({ plane, sandboxInstanceId, status, reason, at })` stores a status Agent37
  reported and keeps the sandbox run in step: an asleep status closes the open run at `at`, and
  `running` reopens one shaped like the last. It changes nothing and answers `false` when the
  report is not newer than the stored status, or when no session links the instance.
- `requestPodDiskResize({ deps, podSessionId, diskGb })` is the one way a disk grows. It records the
  desired disk at the pod's current shape, capped at what that shape holds (60 GB on 2 vCPU / 4 GB, 100 GB above), and dispatches a `pod-resize` run, so in-flight calls are
  interrupted with a reason that names the disk resize, and the agent gets a `pod-resized` notice after the
  restart. It answers `EPodDiskResizeRequest`: `Requested`, `AlreadyRequested` (the disk is already
  asked for, applied, and the last resize did not fail), `Redispatched` (asked for but not applied
  yet, so the same payload and idempotency key were dispatched again), `NoSession` or `ShapeUnknown` (the pod
  reported no shape and the session asked for none). `deps.dispatch` starts the run.
  `runPodDiskGrow` calls it through `PodDiskGrowDeps.requestResize` and never calls the sandbox.
- `POD_DISK_CEILING_LIFETIME_STEPS` and `podDiskCeilingNotice({ usedBytes, limitBytes, percent })`
  are the inbox nudge a pod at its disk ceiling (`PodDisk.maxGb`, from its shape, else the sweep's `maxGb`) leaves for its session at 85% and 95% full.
- `PodDiskGrowDeps.started` reports the pod a successful grow restarted, with the disk it grew
  from and to.

### Sweep pods

- `pods({ now })` gives the live pods, the retirable ones and their sessions.
- `podStillRetirableIn({ tx, podSessionId, now })` re-checks one pod inside its fence.
- `sweepPods` and `planPods` stop and delete the pods nothing can reach.
- `linkedSandboxInstanceIds({ instanceIds })` gives the instance ids a session row still links, so
  the retired sweep never sleeps or deletes a live pod.
- `planRetiredInstances` and the retired half of `sweepPods` delete the instance a replace left
  behind, only once `ARCHIVED_SANDBOX_GRACE_MS` has passed since its `atlasRetiredAt` — or at once
  when the instance carries no stamp. A running one is slept on this pass and deleted on a later
  one. A retired instance whose session row still links it is kept, so a replace that retired but
  could not unlink never deletes the pod the session keeps using. Truly unattributed instances are
  only logged.
- `endPodTerminals({ podSessionIds })` closes the terminal rows of a retired pod.
- `ARCHIVED_SANDBOX_GRACE_MS` is the six-hour grace both sweeps use. `planPods` measures it from `archivedAt`; `planRetiredInstances` measures it from `atlasRetiredAt`.

### Keep sleeping pods warm

- `planKeepWarm({ instances, sessions, nowMs })` picks the Agent37 instances asleep for `KEEP_WARM_AFTER_MS` (4 h) or more whose pod has a live session that records the instance and that no host holds, oldest sleep first, at most `KEEP_WARM_MAX_PER_RUN`.
- `keepWarmHeldOf({ lease, nowMs })` says whether a lease holds its session: a holder, a wanted holder, a start hold or a claim retry due later.
- `keepWarmFenceHolds({ planned, current, nowMs })` says whether the sleep fence still holds: every session of the pod has the inbox id and lease epoch it was planned with, and no lease is held.
- `runPodKeepWarm({ deps, now, budgetMs })` wakes each target, holds it `KEEP_WARM_HOLD_MS`, then puts it back to sleep through `KeepWarmDeps.sleepIfIdle`, which leaves it awake when the fence breaks, and mirrors a warmed sleep through `KeepWarmDeps.settled`. It starts no target past `KEEP_WARM_RUN_BUDGET_MS`, answers a `KeepWarmSummary` and never throws for one pod.
- `listAllAgent37Instances({ client })` lists every Agent37 instance of the account, page by page.

### Compose one plugin list

- `registeredPlugins` and `composedPlugins` are the control-only plugin list: every entry has an
  empty pod slot. The trigger.dev worker and the API control plane
  (`apps/api/src/api/platform/sessions/control-plane.module.ts`) build from it.
- `jobsControlPlaneOf({ db })` builds a `ControlPlane` over Postgres with that list.
- `composedControlPlaneOver({ store })` builds the same `ControlPlane` over any store. A plane
  built without the list cannot read a stored plugin event.
- The API agent host composes a larger list with pod tiers in
  `apps/api/src/agent/registered-plugins.ts`.

## Usage

```ts
import { podSleeperOf, readPodsEnv } from '@dltech/atlas-pods'
import { db } from '@dltech/atlas-db'

const env = readPodsEnv()
const sleeper = podSleeperOf({ env, db })

await sleeper.sleep({ sandboxSessionId: 'ses_123' })
```

## Rules

- Build the deps by hand at the caller: the provider factories and the pod jobs hold no singleton
  and no connection. The pod sweep readers (`pods`, `linkedSandboxInstanceIds`, `endPodTerminals`)
  and the sandbox run bookkeeping use the `@dltech/atlas-db` singleton.
- Take the task ids and payload schemas from `@dltech/atlas-jobs`.
- Import `SandboxUnavailableError`, `EPodResizeProbe` and `DAEMON_READY_DEADLINE_MS` from
  `@dltech/atlas-core`. This package does not export them.

## See also

- `packages/jobs` names the tasks these functions run under.
- `apps/trigger/src` builds the graphs that call them today, such as `pod-power/pod-sleep-graph.ts`.
