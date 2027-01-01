---
name: atlas-traces
description: "Read Atlas's own agent-loop traces in PostHog (service `atlas-agent`): where a slow turn spent its time, slow model calls (time to first chunk/output), slow tools, retry backoff, and prompt-cache health from cacheReadTokens/cacheWriteTokens. Use when the operator says the loop feels slow, asks how long model calls or tools take, wants to check caching, or names a trace, turn, thread or session to investigate."
---

# Reading Atlas traces

Every Atlas turn sends one trace to PostHog, project 411591 ("Atlas"), with resource
`service.name` set to `atlas-agent`. v2 is the only loop. Its spans start 2026-11-20, so there is
no earlier v2 data. v1 and its `atlas` service are gone (last span 2026-11-23).

The spans are declared in `packages/observability/src/trace/trace.port.ts:4` (`ESpan`) and
`:68` (`SpanFields`). They are emitted from `packages/agent/src/trace/`,
`packages/agent/src/tools/dispatch.ts`, `packages/host/src/holder/` and
`apps/api/src/api/platform/sessions/prompt-post-span.ts`. If a span or field below is missing
from those files, the code wins: update this skill.

Query with the PostHog MCP server: run `exec` with `call execute-sql {"query": "..."}`. The table
is `posthog.trace_spans`. The useful columns are `trace_id`, `span_id`, `parent_span_id`,
`is_root_span`, `name`, `timestamp`, `end_time`, `duration_nano`, `status_code`, `service_name`,
`resource_attributes`, `attributes` and `events`. `attributes` is a Map: read
`attributes['key']`, and list the keys with `arrayJoin(mapKeys(attributes))`. Send one statement
per `exec` call. Always add a `LIMIT` and a time filter.

## The span tree

```
turn                            root, one fresh trace per turn
├ turn.hooks                    before-turn hooks
├ step.intake                   draining queued operator input and notices
├ loop.watch                    the loop-watch judge, only when it runs
├ context.prepare               assembling the step's context (threadId, step)
│ └ uploads.place               fetching attached files into the sandbox (files, fetched)
├ uploads.wait                  what a pending tool call or the final reply waited for those files (files)
├ context.rotation              a rotation before a step (reason self, forced or auto)
├ context.nudge                 the request to call rotate_context, or one of its reminders
├ context.summary               an automatic summary of older context, between steps or at turn end
├ model.call                    one per attempt, retries included
│ └ model.resolve               the branch-model read (provider, model, phase)
├ model.backoff                 the retry wait between attempts (delayMs, reason, attempt)
├ record.append                 event-log writes (drafts)
└ tool                         one per tool call; parallel calls overlap (beforeHooksMs, afterHooksMs)
  ├ tool.invoke                the tool itself (bash, read, grep, ...)
  └ record.append              the tool result written back
```

A hook is its own span. It nests in `turn.hooks` or `turn`:

```
hook                            one per hook (hook, phase)
└ resource.wait               (waitFor, resource)
└ resource.status / resource.versions
└ resource.arm
└ resource.load               (resource, phase)
└ resource.append             (drafts)
└ cloud.sync                  (phase), only under the cloud-sync hook
```

The `cloud-sync` before-turn hook pushes changed Cloud files and the signing key to the sandbox.
Its `cloud.sync` children say where it spent its time: `phase=queue` is the wait behind a push
still running for the same thread, `versions` the settings-versions database read, `files` the
mount of the Cloud files and `signing` the signing-key rewrite. `files` and `signing` appear only
when the version changed since the record last noted it. A slow hook with no child predates
this span (2026-12-14).

Since #3890 (2026-12-23) `uploads.place` for a file of the current message runs beside the model
call, so it can outlast its `context.prepare` parent and adds nothing to the time to first token.
`uploads.wait` is the part a tool call or the record of the final reply still waited for. Before #3890, and for an
older file placed again, `uploads.place` holds the model call.

The `resource.*` spans are plugin resources refreshing. They also appear under `tool.invoke` when
a tool triggers the refresh. A refresh that no turn starts is a root `resource.refresh` span with
`reason`: `initial` for the refresh a take-over starts, `reconnect` for the one after a daemon
restart. Its `resource.status`, `resource.load` and `resource.append` children say where a turn's
`resource.wait` with `waitFor=initial-refresh` went: join them on `sessionId` and time, because
the wait sits in the turn's trace and the loads in the refresh's. `resource.wait` is the time a turn start was blocked: the initial
refresh, a background load of one resource, the load of the resource whose cloud setting changed,
or every attempt to settle. A wait the turn does not block on records no `resource.wait`: a reload
started in the background because the pod is not ready, a background resource such as mcp-tools, a
watch-change reload, an after-turn refresh. The span is recorded in the waiting context, so it
appears under the `turn` or `hook` that waited even when the refresh itself started before that
turn, outside any trace.

On an `initial` or `reconnect` refresh, each `resource.arm` starts beside `resource.status`
(from the release that added it, 2026-12-07), so on a waking pod its duration covers the wake.
Measure the arm's cost on the turn as `max(arm end) - status end`, never as the arm's duration.
An after-turn refresh arms only a watch the status call did not report.

These root spans carry the same service:

```
prompt.post                     one per tRPC send, from apps/api
model.call                      a model call made outside any trace (see "Every model call")
holder.takeover                 one per take-over of a session in the holder
holder.wake-wait                one per turn that starts while the workspace gate is pending
holder.prepare                  one per workspace prepare attempt (sandbox wake to setup start)
holder.release                  one per idle release of a session's lease, its laps around the release
holder.release.prepare          one per final observation of an idle release, started before the release and awaited by it
context.mirror                  one per copy of the context folder to the store (watch change, turn end, idle release)
holder.cleanup                  one per holder's post-scope cleanup before teardown
resource.refresh                one per plugin-resource refresh that no turn started (reason)
context.rotation                one per rotation at turn end or on a pending release, outside any turn
context.summary                 one per automatic summary, wherever it started
```

A rotation, nudge or summary before a model step nests under `turn`, in the turn of the thread it
relieves; a sub-agent's sits in the sub-agent's own turn trace. A rotation at turn end, or the
release of a `rotation-pending`, is a root `context.rotation`. A summary started at a turn end is
a root `context.summary`, and so is one whose turn ended while it was still writing.

A new session's first prompt waits for `holder.prepare`, so it dominates cold `queuedMs`.
`prepareMs` minus the step laps is work the steps do not cover (token, signing, secrets, Cloud
file mounts, `mise install`).

A take-over of an idle session whose pod is awake still waits for a prepare the pod started
before the take-over: that wait is `holder.wake-wait`, a root of its own. A turn on a sleeping
sandbox starts without waiting for the wake, so this span overlaps the turn: it does not add to
the stretch from turn start to the first `model.call`, and its `state` says how the wake ended for
the turn. It is recorded only when the gate was pending; a gate already prepared records nothing,
because there is no wait.

A sub-agent's turn is its own trace, not a child of the tool call that spawned it. Join them on
the `turn` span's `threadId`.

`model.call` carries `threadId` and `purpose` from the release that added them (2026-12-06). On
older rows it carries neither: take the `trace_id` of the thread's turns first. `tool` carries
`threadId` and `runId`, so it needs no join.

**Every model call.** Every model request Atlas makes is one `model.call` span, whatever made it.
`purpose` says what it was for: `turn` (main thread and sub-agent steps), `advisor`,
`rotation-brief`, `summary`, `naming`, `diagram-repair`, `classifier`, `skill-suggest`,
`image-generation`; `unspecified` is a call site that names no purpose and is a
bug to fix. A call inside a turn or tool nests there. A call outside every trace (an automatic
rotation, session naming, diagram repair, a hook's classifier call) opens its own trace with
`model.call` as the root. A failed or aborted Anthropic call keeps the prompt tokens Anthropic
reported at `message_start`; other providers report nothing before `finish`, so their failed
calls carry no tokens. The classifier reports no cache tiers. Older releases traced only `turn`
calls, so spend before 2026-12-06 has no auxiliary rows.

Ignore these names when rows show them. The code no longer emits them, but PostHog keeps rows
from older releases: `record.load`, `record.read`, `tool.quality`, `pod.boot`, `pod.boot.*`,
`pod.provision`, `pod.provision.*`, `prompt.send`. Check the current `ESpan` list before you add
one back.

## Fields

| Field | On | Meaning |
| --- | --- | --- |
| `sessionId` | every span of a held session, `prompt.post` | The Atlas session. The host's tracer for a session stamps it on every span, so a sub-agent's spans carry the parent session too |
| `threadId` | `turn`, `model.call`, `step.intake`, `context.prepare`, `record.append`, `tool` | Join key into the session's event log. Absent on a `model.call` with no thread (naming, diagram repair, classifier) |
| `purpose` | `model.call` | What the call was for (see "Every model call") |
| `runId` | `turn`, `tool` | The run that wrote the events |
| `callId` | `tool` | The tool call id in the event log; the full command or input lives there, never in the span |
| `status` | `turn` | How the turn ended: `completed`, `failed`, `interrupted`, `idle`, `parked`, `relocation-paused` |
| `failureKind` | `turn`, failed `hook` | Failure class of a failed turn or a hook that hit its budget |
| `entry` | `turn` | `start` for a fresh turn, `resume` for a continued one |
| `wake` | `turn` | `cold` for the first turn on a thread in this pod process, `warm` for every later turn on that thread |
| `queuedMs` | `turn` | Pod wall time at turn start minus the post time of the operator prompt the turn answers. Absent when the turn answers no prompt (a notice or timer woke it) |
| `firstTokenMs` | `turn` | Turn start minus the same prompt post time, to the first streamed chunk of the turn's first `model.call` |
| `provider`, `model` | `turn`, `model.call`, `model.resolve` | Which model ran |
| `auth` | `model.call` | `oauth` or the API-key kind |
| `phase` | `model.resolve`, `resource.load`, `resource.status`, `cloud.sync` | `kept`, `timed-out` or `read-failed` on a resolve; the refresh reason on a resource span; `queue`, `versions`, `files` or `signing` on a cloud sync |
| `waitFor` | `resource.wait` | What the blocked turn start waited for: `initial-refresh`, `background-load`, `changed-resource` or `settle`; `resource` names the resource for a background load or the changed setting |
| `first_chunk_ms` | `model.call` | Request to the first streamed chunk of any kind |
| `first_reasoning_ms` | `model.call` | Request to the first thinking chunk; absent when the model did not think |
| `first_output_ms` | `model.call` | Request to the first visible text or tool-call chunk |
| `inputTokens`, `outputTokens` | `model.call` | Token counts for the attempt |
| `cacheReadTokens`, `cacheWriteTokens` | `model.call` | Prompt cache read back and written by this attempt. Absent when the provider reports no write |
| `finishReason`, `toolCalls`, `speed` | `model.call` | Why the step stopped, how many tools it asked for, and `fast` or `standard` routing |
| `size.*` | `model.call` | Characters per part of the request (see below) |
| `hash.*` | `model.call` | A stable hash per part. Equal hashes mean identical text between two calls |
| `delayMs` | `model.backoff` | Planned retry delay |
| `tool`, `outcome` | `tool` | Tool name; `ok`, `error`, `denied` or `handoff` |
| `hook` | `hook` | Hook name |
| `drafts` | `record.append`, `step.intake`, `resource.append` | How many drafts were written or read |
| `sessionId`, `inboxId`, `hasMedia` | `prompt.post` | The session, the inbox row the post wrote, and whether the message carried an attachment |
| `clientToApiMs` | `prompt.post` | Client `sentAt` to API receipt, dropped when negative or over a minute (clock skew) |
| `claimMs`, `configMs`, `recordMs`, `<lap>Ms`, `firstStepMs`, `promptWaitMs` | `holder.takeover` | The take-over's own timings: the claim wait, building the runtime, loading the record, each lap (`branches`, `commands`, `context`, `decide`, `settle`, `children`, `adopt`, `seed`), and the stretch to the first step. `childrenMs` and `adoptMs` are parts of `settleMs`: the check of every sub-agent for waiting input, and the load of the ones still open. A finished sub-agent costs no log read once its input count is stored (take-overs before 2027-01-01 read the logs again after each change of the fold key, and have neither field). `contextMs` is the wait for the model context before the first decision, plus a pending rotation when one is released there; take-overs before 2026-12-25 have no `contextMs`, and the time shows as a gap. A lap that runs more than once before the first step is a sum. `firstStepMs` includes idle waiting when no prompt was present. `promptWaitMs` measures from the later of the prompt post and claim start; neither includes a wait before the claim starts. Compare clean claims with `promptAtClaim=true` and `firstAction=turn`. `seedMs` is the context-file check before the turn; on a session prepared before whose sandbox still wakes it no longer waits for the wake (the seed holds the workspace gate instead) |
| `recordReadMs`, `recordDecodeMs`, `recordBlobMs`, `recordRebuildMs`, `recordHeadMs`, `recordFoldMs` | `holder.takeover` | Where `recordMs` went: reading pages from the control plane without decoding, decoding rows into events, fetching spilled blobs, rebuilding the cache, reading the head and checkpoint rows, and folding the suffix. Deferred model-context hydration is logged separately as `loaded the model context` and is not `context.prepare`. Since #3867 the context read starts beside the suffix read, as soon as the checkpoint row decodes, so its `loadMs` is only the wait left when the first step asks for it; `readMs` is still the read itself. `recordHeadMs` was two transactions and the uncompressed state until 2026-12-25; now it is one statement that returns the head, the headers and the newest state, compressed |
| `recordPath`, `recordEvents`, `recordPages`, `recordBlobs`, `recordBlobBytes`, `checkpointAtSeq`, `suffixEvents`, `windowEvents` | `holder.takeover` | How the record loaded: `checkpoint` (newest valid checkpoint plus suffix), `checkpoint-older` (an older retained checkpoint plus suffix after a history edit), or `cold` (full replay). Events and pages read, blobs fetched and their bytes, checkpoint sequence, suffix count and initial window count. A cold claim on a thread below the checkpoint threshold is expected. A thread that only summarises never rotates, so its context read starts at seq 1: the summarised range is one slice and the range after the last summary up to 4 more |
| `sandboxMs`, `daemonMs`, `cloneMs`, `setupMs`, `stepsMs`, `seedMs`, `recordMs`, `setupEndMs`, `prepareMs` | `holder.prepare` | Each workspace step from its first start report to done, the holder phases after it, and the whole attempt; with `attempt`, `outcome`, `preparedBefore`, `promptWaiting` |
| `state`, `reused` | `holder.wake-wait` | How the turn's wait on the workspace gate ended: `ready`, `failed` or `aborted`; and whether the prepare attempt found the workspace already prepared on the sandbox instance. `reused` is absent when the attempt had not settled, when it failed, and on an abort |
| `linkMs`, `linkReadyMs`, `verifyMs`, `reuseMs` | `holder.wake-wait`, `holder.prepare` | Where a prepare spent its time before setup: the whole link and its two parts (the first ready call, which wakes the pod and opens the websocket; then the daemon version check plus the second ready call), and the decision to reuse the prepared workspace |
| `contextRescanMs`, `branchesRefreshMs` | `holder.release.prepare` | The final observation as a snapshot in the background, while the holder still owns the lease and the runtime: mirroring the context directory once more and refreshing the branch observation the release publishes. It runs beside an arriving turn, so a large value here is not a large `holder.release`. No paths, command text or file content are exported |
| `files`, `mirror.changed`, `mirror.removed`, `mirror.capped`, `mirror.missing` | `context.mirror` | Files the scan found, files it had to upload, index rows it removed, and whether the folder holds more than the 2,000 files a scan keeps. A scan keeps the newest files, so a new file is mirrored in a folder of any size. `mirror.missing` marks a session whose context folder does not exist: it has `files` 0, no other `mirror.*` field and is not a failure. Before 2026-12-30 it was an `Error` span. `contextRescanMs` waits for a mirror that already runs, so join the two on `sessionId` and time |
| `browser.action`, `browser.fault` | `tool` with `tool=browser` | The action, and on a failure its cause as an enum (`EBrowserFault` in `apps/api/src/agent/browser/browser-fault.ts`). Read from the failure message, so a reworded message in `apps/mac` falls to `other` |
| `currentLeaseMs`, `beforeReleaseMs`, `closeTurnMs`, `markSettledMs`, `checkpointMs`, `runtimeReleaseMs`, `outcome` | `holder.release` | The idle release end to end: reading the lease and its epoch fence, the context rescan and branch refresh before release, closing a turn left open, recording the idle release, flushing the checkpoint, and the runtime release itself. `outcome` is `idle` for a release and `fenced` when the epoch had moved and the holder fenced instead. The rescan and refresh are awaited here only when a snapshot was prepared before the release, so `beforeReleaseMs` is the cheap finalisation, not the observation work |
| `observationStopMs`, `crewCloseMs`, `teardownMs`, `outcome` | `holder.cleanup` | The holder's cleanup after the scope ends, before and during teardown: stopping the observation, closing the sub-agent crew, and the teardown write. A gap here between the turn end and the next claim is time the holder spent releasing |
| `reason`, `status` | `context.rotation` | Why it rotated: `self` (the agent called `rotate_context`), `forced` (the hard token threshold), `auto` (the percent of the window) or `manual` (`/rotate`); and how it ended: `rotated`, `refused`, `pending` or `held` |
| `threadKind` | `context.rotation`, `context.nudge` | `top-level`, `teammate`, `spawned`, `routine` or `sub-agent` |
| `contextTokensBefore`, `contextTokensAfter` | `context.rotation` | Context tokens before the rotation, and an estimate after it (system and tool characters of the last request plus the brief, times the thread's tokens per character). `contextTokensAfter` is present only when it rotated |
| `windowTokens`, `thresholdTokens`, `atPercent` | `context.rotation`, `context.nudge` | The model's window, the token threshold that applied (`rotateAtTokens` for forced, `nudgeAtTokens` on a nudge, the halfway point to `rotateAtTokens` on a reminder, the three-quarter point on the last reminder) and the percent for auto |
| `afterNudge`, `runningAgents`, `instructed` | `context.rotation` | Whether a context nudge was live in this window, how many sub-agents still ran, and whether the brief got instructions. Instruction and brief text are never on a span |
| `contextTokens`, `rotateAtTokens` | `context.nudge` | Context tokens when the nudge was sent, and the hard threshold that follows it |
| `thresholdTokens`, `splitKind`, `percent`, `decidedBy` | `context.summary` | The size that made the summary due, the kind of point it split at (`message`, `turn`, `notice` or `step`), that point's percent of the window, and whether `jev` picked it or the `fallback` took the point nearest the middle |
| `status`, `windowTokens` | `context.summary` | `summarised`, `skipped` or `failed`, and the model's window. A summary carries no `contextTokensAfter`: nothing was sent after it landed. Summary text is never on a span |
| `error.class` | any failed span | Error constructor name only; the message is never exported |
| `service.version` | resource | The Atlas release. Read it as `resource_attributes['service.version']` |

Durations are nanoseconds (`duration_nano`). The `*_ms` fields are milliseconds.

`first_output_ms` minus `first_chunk_ms` is thinking time. `duration_nano` minus
`first_output_ms` is streaming time. A call with a low `first_output_ms` and a huge
`duration_nano` is a long stream, not slow thinking.

The `size.*` keys split the request:

- `size.system.<source>` splits the system prompt by producer: `system-prompt`, `instructions`,
  `memory-index`, `skills-listing`, `repo-agents`, `deferred-tools`, `environment`. Every source
  but `system-prompt` is pinned at the thread's opening (and again after a compaction or
  rotation); a later version reaches the model as a context message instead.
- `size.system.prompt.<section>` splits the main prompt section by section
  (`safety.git-etiquette`, `tools.parallel-calls`, ...).
- `size.tools.builtin` and `size.tools.mcp.<server>` split the tool declarations; add `.count`
  for the number of tools.
- `size.messages` covers the whole thread. `size.messages.context.<source>` splits the envelope
  sources (`mcp-instructions`, `workspace`, `plan`, `uploads`, `skill` ...), and
  `size.messages.tool-results` is the tool output share.
- `size.total` is the sum.

## Recipes

Every query below ran against project 411591 on 2026-11-25.

**Where did a slow turn go?** List recent turns, slowest first:

```sql
SELECT trace_id, timestamp, resource_attributes['service.version'] AS version,
       attributes['threadId'] AS threadId, attributes['status'] AS status,
       attributes['wake'] AS wake, round(duration_nano/1e9, 1) AS seconds
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND name = 'turn' AND timestamp > now() - INTERVAL 24 HOUR
ORDER BY duration_nano DESC LIMIT 10
```

Open one trace and sort its spans by duration:

```sql
SELECT name, parent_span_id, attributes['tool'] AS tool, round(duration_nano/1e6, 0) AS ms
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND trace_id = 'jtPdVh8LAHxEzC/Ig7KNmg=='
ORDER BY duration_nano DESC LIMIT 15
```

PostHog has no self-time column, and a child's time counts inside its parent. A `turn` with a
large duration and small children is an untraced gap: add a span where that time goes. In the
example above the 3052 s turn is 240-295 s `bash` calls. Look at `tool` rows first; a large
`tool.invoke` is the command, and a large `tool` with a small `tool.invoke` is the hooks.

**A resumed turn waits on the handed-over tool first.** A `turn` with `entry=resume` and
`wake=cold` usually starts with a `tool` span for a call that was in flight when the old host let
go. The new host takes over the same daemon call (same `callId`, the command runs once) and waits
for it, so turn start to first `model.call` is the rest of that command, not overhead. The same
`callId` then has a `tool` span on each host, and the old one closes with outcome `handoff`. To
measure the resume itself, subtract the longest `tool` span that starts before the first
`model.call`. `queuedMs` and `firstTokenMs` on a resume count from the original prompt post, so
they include the earlier turn.

**Slow model calls.** Compare the p50 and p95 of both marks per model:

```sql
SELECT attributes['provider'] AS provider, attributes['model'] AS model, count() AS calls,
       round(quantile(0.5)(toFloat64OrNull(attributes['first_chunk_ms'])), 0) AS p50_first_chunk_ms,
       round(quantile(0.95)(toFloat64OrNull(attributes['first_chunk_ms'])), 0) AS p95_first_chunk_ms,
       round(quantile(0.5)(toFloat64OrNull(attributes['first_output_ms'])), 0) AS p50_first_output_ms,
       round(quantile(0.95)(toFloat64OrNull(attributes['first_output_ms'])), 0) AS p95_first_output_ms
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND name = 'model.call' AND timestamp > now() - INTERVAL 24 HOUR
GROUP BY provider, model ORDER BY calls DESC
```

A high `first_chunk_ms` is provider latency or a cold prompt cache (check the cache fields). A
large gap between first chunk and first output is the model thinking.

**Slow tools.** Group `tool` by name; `tool` carries the real name, so an MCP tool appears as
`mcp__server__tool` and a deferred tool needs no special case:

```sql
SELECT attributes['tool'] AS tool, count() AS calls,
       round(avg(duration_nano)/1e6, 0) AS avg_ms,
       round(quantile(0.95)(duration_nano)/1e6, 0) AS p95_ms,
       round(max(duration_nano)/1e6, 0) AS max_ms,
       countIf(attributes['outcome'] = 'error') AS errors
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND name = 'tool' AND timestamp > now() - INTERVAL 24 HOUR
GROUP BY tool ORDER BY avg_ms DESC LIMIT 15
```

To see what a slow call actually ran, find its `callId` in the session's event log.

**Retries.** Failed attempts carry `error.class`:

```sql
SELECT attributes['error.class'] AS error_class, attributes['provider'] AS provider,
       attributes['model'] AS model, count() AS failed_calls, max(timestamp) AS last_seen
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND name = 'model.call'
  AND attributes['error.class'] IS NOT NULL AND timestamp > now() - INTERVAL 7 DAY
GROUP BY error_class, provider, model ORDER BY failed_calls DESC LIMIT 20
```

Then look for `model.backoff` spans and for more than one `model.call` in the same trace:

```sql
SELECT trace_id, timestamp, attributes['delayMs'] AS delay_ms
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND name = 'model.backoff' AND timestamp > now() - INTERVAL 24 HOUR
ORDER BY timestamp DESC LIMIT 20
```

**What is the prompt made of?** Read the `size.*` and `hash.*` attributes of one call:

```sql
SELECT arrayJoin(mapKeys(attributes)) AS attr, attributes[attr] AS value
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND name = 'model.call'
  AND trace_id = (SELECT trace_id FROM posthog.trace_spans
                  WHERE service_name = 'atlas-agent' AND name = 'turn'
                    AND attributes['threadId'] = '6d51199d-31ac-4fb6-a2ad-e4738f26434f'
                  ORDER BY timestamp LIMIT 1)
LIMIT 200
```

Characters to tokens is roughly chars / 4. Calibrate against `inputTokens` on the same span; the
ratio holds best on English prose and drifts on JSON, code and system text. A part that is large
but keeps the same `hash.*` between steps is a caching candidate. A part whose size grows every
step is a budget problem.

**Prompt-cache health.** Order a thread's `model.call` spans by time. Rows from 2026-12-06 on carry
`threadId`; this join through the thread's turns also reaches older rows:

```sql
SELECT m.timestamp, m.attributes['inputTokens'] AS input,
       m.attributes['cacheReadTokens'] AS cache_read,
       m.attributes['cacheWriteTokens'] AS cache_write,
       m.attributes['size.total'] AS size_total
FROM posthog.trace_spans m
WHERE m.service_name = 'atlas-agent' AND m.name = 'model.call'
  AND m.timestamp > now() - INTERVAL 24 HOUR
  AND m.trace_id IN (SELECT trace_id FROM posthog.trace_spans
                     WHERE service_name = 'atlas-agent' AND name = 'turn'
                       AND attributes['threadId'] = '6d51199d-31ac-4fb6-a2ad-e4738f26434f')
ORDER BY m.timestamp LIMIT 40
```

- Healthy: reads grow every step to roughly the previous step's input, and writes stay near one
  step's new content (a few thousand tokens).
- Broken: reads sit at a fixed level for several steps while writes are tens of thousands. A
  cache breakpoint landed on text that changes every step.
- A read of 0 with a write of the whole input is a cold cache: the first step of a session, or a
  cache whose TTL lapsed.

**Find a trace by thread.** The `turn` span carries `threadId`:

```sql
SELECT timestamp, trace_id, attributes['status'] AS status, attributes['wake'] AS wake,
       round(duration_nano/1e9, 1) AS seconds
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND name = 'turn'
  AND attributes['threadId'] = '6d51199d-31ac-4fb6-a2ad-e4738f26434f'
ORDER BY timestamp DESC LIMIT 10
```

Every span of a held session carries `sessionId`, so group by it to count per session. A session
owns several threads (the main thread and each sub-agent's); `uniq(attributes['threadId'])` on its
`turn` spans lists them. Spans exported before 2026-12-05 have no `sessionId`.

**Advisor calls per session.**

```sql
SELECT attributes['sessionId'] AS session, count() AS advisor_calls,
       uniq(attributes['threadId']) AS threads
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND name = 'tool' AND attributes['tool'] = 'advisor'
  AND timestamp > now() - INTERVAL 30 DAY
GROUP BY session ORDER BY advisor_calls DESC LIMIT 50
```

**Context rotations and nudges.** Count them by thread kind and reason over 7 days, and how many
self rotations followed a nudge:

```sql
SELECT name, attributes['threadKind'] AS thread_kind, attributes['reason'] AS reason,
       attributes['status'] AS status, count() AS spans,
       countIf(attributes['afterNudge'] = 'true') AS after_nudge,
       round(avg(toFloat64OrNull(attributes['contextTokensBefore'])), 0) AS avg_before,
       round(avg(toFloat64OrNull(attributes['contextTokensAfter'])), 0) AS avg_after
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND name IN ('context.rotation', 'context.nudge')
  AND timestamp > now() - INTERVAL 7 DAY
GROUP BY name, thread_kind, reason, status ORDER BY spans DESC LIMIT 50
```

A nudge row has no `reason`. A window can hold three, told apart by `thresholdTokens`: the nudge
(300k by default), the reminder (400k, sent from 2026-12-23 on) and the last reminder (450k, from
2026-12-27 on, never for a sub-agent). Nudges with few `self`
rotations `after_nudge` mean agents ignore the request; many `forced` rotations mean the hard
threshold does the work.

**Token spend by purpose.** `inputTokens` already includes both cache tiers, so the uncached part
is `inputTokens - cacheReadTokens - cacheWriteTokens`. Weight the tiers as the audit needs:

```sql
SELECT attributes['purpose'] AS purpose, count() AS calls,
       sum(toFloat64OrZero(attributes['inputTokens'])) AS input,
       sum(toFloat64OrZero(attributes['cacheReadTokens'])) AS cache_read,
       sum(toFloat64OrZero(attributes['cacheWriteTokens'])) AS cache_write,
       sum(toFloat64OrZero(attributes['outputTokens'])) AS output,
       countIf(attributes['error.class'] IS NOT NULL) AS failed
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND name = 'model.call' AND timestamp > now() - INTERVAL 24 HOUR
GROUP BY purpose ORDER BY input DESC LIMIT 20
```

**Compare releases.** Group on the resource attribute:

```sql
SELECT resource_attributes['service.version'] AS version, max(timestamp) AS last_seen,
       count() AS spans
FROM posthog.trace_spans
WHERE service_name = 'atlas-agent' AND timestamp > now() - INTERVAL 1 DAY
GROUP BY version ORDER BY last_seen DESC
```

## Ground rules

- Spans carry names, ids and counts only. Never try to add prompt text, paths or commands to a
  span; follow `callId` or `threadId` into the event log instead.
- Telemetry is off under tests and with `ATLAS_TELEMETRY=0`, so a session can legitimately send
  no traces.
- One trace is an anecdote. Before calling something a regression, check it across several turns
  and sessions.
