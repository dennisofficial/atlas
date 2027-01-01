# Design: summarise at a message

Status: **design, 2026-11-03, decisions settled by the operator the same day.** A design section, not a roadmap slice: it
is built as one native command in slice 6 (`commands/`), on top of slice 3 (holder, inbox) and
slice 5 (client SDK). Anchors are `path:line` at `ac1dfb7e6`; re-check before relying on one.

## What the operator does

Under any of their own messages, a **Summarize up to here** button opens a confirm dialog naming
what becomes one summary. On confirm, the earlier messages and their replies leave the model's
context, replaced by one summary; the transcript keeps them. This is the TUI rewind picker's
`summarize up to here` verb (`apps/tui/src/ui/rewind-model.ts`), on every surface.
- **Up to here** (`anchor: prefix`) covers everything before the message: `fromSeq` = first
  uncovered seq, `throughSeq` = message seq − 1. Offered when at least one earlier message is
  uncovered.
- **From here was dropped (decided 2026-11-03).** The operator never used it; web and the TUI
  removed it. v2 builds prefix only. v1 serve and wire still accept `anchor: suffix` until a
  later release, so an older client is never refused; v2 does not carry it.

## What exists in v1 (shipped)

- Pure guards: `compactionTarget` (`packages/core/src/compaction/compaction-target.ts:43`) and
  `suffixCompactionTarget` (`suffix-target.ts:6`) refuse a target outside the log, under an
  existing summary, splitting a tool call, or (suffix) saving nothing.
- Pure points: `summarisePoints` (`packages/core/src/compaction/summarise-points.ts`) maps each
  user message to its up-to reach `{ throughSeq, messages }`. Web and the TUI rules agree.
- The harness op: `summariseAt` (`packages/harness/src/composition/compact-turn.ts:107`) →
  `compactThread({ destructive: true })` (`packages/harness/src/store/compact.ts:101`), which
  summarises the range, **deletes** the covered rows, raises the rewind floor
  (`replacedThrough`, `packages/core/src/compaction/watermark.ts:52`) and removes sub-agents
  spawned in the range that have not ended (`delegationsCutBy`, `compact.ts:76`).
- Transport: `EClientRequest.SummariseHistory` (`packages/wire/src/channel-wire.ts:136`), params
  `{ threadId, operationId, anchor, seq }` (`packages/wire/src/compaction-wire.ts:24`), answered by
  serve (`apps/serve/src/compaction-requests.ts:29`) under `holdHistory`, which refuses while a turn
  runs (`apps/serve/src/history-admission.ts:40`). Cancel is `CancelCompaction` by `operationId`.
  Client timeout 10 min (`packages/client/src/channel/request-timeout.ts:5`).
- Surfaces: TUI rewind picker; web `UserMessage` summarise menu
  (`packages/ui/src/ai/internal/summarise-action.tsx`), `useSummarise` + `SummariseDialog`
  (`apps/web/src/features/threads/data/use-summarise.ts`,
  `apps/web/src/features/threads/transcript/summarise-dialog.tsx`).

## v2 shape

### Record (core)

`history-summarised{ fromSeq, throughSeq, anchor, summary }` already exists
(`packages/core/src/record/event.ts:24-30`) and its visibility rule hides the range while keeping
`SURVIVES_SUMMARY` types (`packages/core/src/record/visibility.ts:32-39`). Nothing is deleted
(P5). Two additions:
1. **v2 guards.** `compactionTarget` / `summarisePoints` read the floor
   from v1's `history-compacted` (`compactedThrough`, `watermark.ts:40`). Generalise them to take
   the floor as a parameter, with a v2 floor function over `history-summarised` events and the
   visible events (`visibleEvents`, `visibility.ts:94`). v1 passes `compactedThrough(events)` and
   does not change.
2. **A refusal outcome (decided 2026-11-03).** Today the only outcome record is
   `input-consumed{inboxId}` (`event.ts:31`). Add `RecordBody` member
   `input-refused{ inboxId, reason }`, appended after `input-consumed` for the same entry when the
   holder gives up: a guard fails at consumption time, the summariser fails or returns nothing,
   or the operator cancels. It is generic, so rename and model change use it too. A `refusal` field
   on `input-consumed` was rejected: `input-consumed` is appended before the work starts, and the
   log cannot edit it to record a failure found later.

### Flow

```mermaid
sequenceDiagram
  participant C as Client
  participant CP as Control plane
  participant H as Holder (agent host)
  C->>CP: post inbox {kind: summarise-history, throughSeq}
  CP-->>H: wake
  H->>H: wait for the turn to settle
  H->>CP: append input-consumed{inboxId}
  H->>H: guard over visible events, summarise the range
  H->>CP: append history-summarised{fromSeq, throughSeq, anchor: prefix, summary}
  CP-->>C: log tail: rows hidden, summary shown
```

- **Inbox, not a request (D4).** The client posts `summarise-history{ throughSeq }`. There is no
  reply channel and no 10-minute request timeout: the client shows the entry as pending from the
  inbox, then the outcome from the log.
- **Settled only.** The holder consumes it between turns, like v1's `holdHistory`. While it is
  summarising it accepts no new turn: later sends stay in the inbox and are consumed after. The
  client still only offers the button when the session is settled, as v1 web does.
- **Consume first, then the outcome.** `input-consumed` is appended when work starts, so a
  take-back after that is a request to the holder (P2). Cancelling is the stop path (holder polls
  its inbox every 2 s), which appends `input-refused{reason: cancelled}`.
- **Guard at consumption time.** The holder runs the v2 guards over the visible events at the
  moment it consumes. A refusal appends `input-refused{ inboxId, reason }`; the client shows the
  reason.
- **Crash mid-summary.** A consumed `summarise-history` with neither `history-summarised` nor
  `input-refused` after it is re-run by the next holder. The summariser has no side effects, so
  re-running is safe; this is the "no tool run twice" rule's easy case and needs no `OnceLedger`
  entry.
- **Sub-agents in the range.** v1 removes children spawned in the range that have not ended. In
  v2 agents belong to the crew plugin (slice 7). Until then the guard **refuses** a range holding a
  running agent ("stop the agent first"); slice 7 decides whether summarise stops them instead.

### Rewind undoes a summary (decided 2026-11-03)

In v1 summarising deletes rows, so a rewind can never reach back past the summary. In v2 a
`history-rewound{toSeq}` with `toSeq` before the summary drops the summary's span
(`visibility.ts:23`), so the summarised rows come back to the agent. **Decided by the operator:**
this is the v2 behaviour. A rewind to before a summary undoes it, and the v2 rewind guard does not
keep v1's floor. The rows are not rewind points themselves, because the host refuses a rewind to a
message a summary covers.

### The transcript keeps what the summary covers (2026-12-28, decided by the operator)

A summary changes what the agent reads, not what the operator sees. The transcript shows every row
that survives a rewind, including the ones a summary covers. The marker of every summary, manual or
automatic, sits between them and the recent part: above it is summarized, below it is read word for
word. For one day (#4015) an automatic marker sat where the summary was written, because at its cut
it looked as if the session had been summarized minutes before it was. The operator then read the
line as the boundary and asked for the cut back (2027-01-01), so the title names the boundary
("Context above summarized automatically") and not a moment. A plain line, "Summary written here",
marks the moment (asked for the same day). The `history-summarised` event stays where it was written
and draws that line, because a turn's end row hangs on the last event of its run; the boundary at the
cut is a copy with an id and a sequence of its own (`withSummaryBoundaries`). A row a rewind removed
stays hidden, even when a summary covers it too. `transcriptWithin` and `transcriptSegments`
(`visibility.ts`) are the one rule: they read the log with the rewind spans only, while `isVisible`
and `visibleSegments` remain the agent's view. The context meter, the rewind and summarize points,
the summary target and the session view fold keep reading the agent's view; the transcript, its
older paging, the local cache and the REST page read the operator's. The local cache carries a new
structure version, so a cache filled before this change refetches and shows the old messages too.

### Command package (0019)

`commands/summarise/`:

| File        | Holds                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| `spec.ts`   | Inbox payload schema `{ throughSeq }`, the command name, settled-only timing                                           |
| `pod.ts`    | The holder handler: guard, summarise with the compaction role's model, append outcome; reuses the v1 summariser prompt |
| `client.ts` | `summarisePoints` over the v2 view, the pending/outcome state from inbox + log, the confirm copy (moved from web)      |
| `web.tsx`   | The `UserMessage` summarise button and `SummariseDialog` already shipped in v1 web                                     |
| `tui.tsx`   | The rewind picker's summarize-up-to verb                                                                               |

## Validation

- Core: property test that `visibleEvents` after a prefix `history-summarised` equals a
  reference model (extend `packages/core/src/record/__tests__/visibility.spec.ts`); guard specs for
  the v2 floor beside the existing `compaction-target.spec.ts`; `summarisePoints` with a v2 floor.
- Holder (with slice 3's scripted model and in-memory record): a summarise appends
  `input-consumed` then `history-summarised`; a split tool call appends `input-refused`; a send
  posted mid-summary is consumed after; killing the holder after `input-consumed` re-runs the
  summary on the next holder exactly once.
- Client: the button appears only on points; the pending state shows from the inbox entry; a
  refusal shows its reason.

## Out of scope

Fork-from-here (a separate command), auto-compaction (assembly, L4), GC of hidden rows (P5 storage
policy).

## Automatic summaries (2026-12-28)

Dennis approved automatic summaries the same day: "automatically summarize maybe like the first 20%
or up to a specific chapter … so that the tail is still fresh but the context is lower", written by
Jev's cheap classifier and the session's own model. Settings:
`context.autoSummary` (Toggle, on), `context.summaryAt` (Range, 400k, capped at 70% of the window).

### Choosing the split

Pure code in `packages/core/src/compaction`: `splitWindowOf` measures the visible events after the
latest rotation and after the last summary's `throughSeq`, in percent of context weight (a character
proxy), not event counts. Allowed band 30% to 70%. Three kinds of point, in strict order:
1. a turn start or an operator message;
2. a notice that arrived while the agent worked (sub-agent ended or reported, teammate message,
   background command, PR or CI event);
3. a step boundary.

A lower kind is used only when the band holds none of a higher one. Measured on 70 long sessions
with no operator message in the band: Jev on turn starts scored 53% / 96% across two graders with 0%
harmful, and mixing in notices or steps made it worse. Across 255 rotations, operator messages alone
left 126 with no split, turn starts added 33, notices 6 and steps 2.

One moment gives one point. A turn start and the operator message that belongs to it, in either
order, are one message point that shows the message, so Jev never judges a blind "the agent woke
up" with nothing to show; several operator messages that arrive together are one point as well. A
turn that starts because of notices is one turn point that says what woke the agent ("a sub-agent
finished: …"), and those notices are not points of their own. Several notices the agent worked
through are one notice point. A turn point exists only once the agent has replied since the point
before it, so a window never opens on a wake with nothing before it that could settle.

The outline holds the points of the tier being asked about and of the tiers above it, never the ones
below: asking about operator messages and turn starts leaves every notice and step out, so the state
is not diluted by points nothing will choose.

A point at a single tool call exists only as a fallback: it is unnumbered, stays out of the outline
and the drop order, and Jev is never asked about it, so a long run of tool calls does not shrink the
text of the real points. Jev is asked only about the points of the winning kind, never every band
point.

Each outline entry also says the work since the point before it — edits, commands, reads and agents
started, a gap of 20 minutes or more, and the agent's task list when it wrote one — because Jev
judges a break better when it can see whether a run of work had just finished. That line is dropped
first when the outline has no room for it.

Jev, through the classifier role, answers two yes/no questions per point (start of new work, work
before it settled) and the product picks the highest, ties to the point nearest 50%. Input is a
budgeted outline of the whole window plus the point in full (last operator request, the reply just
before, the message or notice, what the agent said next), in batches of 8, one retry per batch. Each
field of an outline entry gets the smaller of 420 characters and `50,000 / points / 1.4`, so a
hundred points hold 357 characters each rather than shrinking to a bare label, and the state may
pass 50,000 characters. The provider caps a request at 64k tokens, so a hard ceiling still holds:
the state stays under 85,000 characters and the whole request under 165,000, about 55,000 tokens at
three characters per token, and the text shrinks only past that — first every point, then the points
farthest from the middle. `SPLIT_TIMEOUT_MS` is 2 s per request;
on the 60 largest real windows 55 of 60 were decided by Jev and 5 fell back with `no-points` (the
band held only tool calls), with no faults. A whole decision took p50 0.7 s and p95 3.1 s over 2.7
batches on average, one classifier call was answered in p50 0.4 s and p95 0.5 s, the largest request
was 130,000 characters, about 43,000 tokens at three characters per token, and the last operator
message and the last reply before the split were kept every time. Classifier off, unavailable
or failing: the point nearest 50% of the highest kind present. When the band holds no point at all,
the nearest point outside it whose percent still leaves at least 20% of the window in the range, so
one step whose parallel calls hold most of the weight still splits; if no point passes that floor,
the run logs why once and waits for the context to grow before trying again. A tool call is never split from its result. The whole decision — which points
to ask about, the state, the batches, the retry, the fallback with its reason — is
`decideSplit` in `packages/core/src/compaction/split-decision.ts`, which the host and the replay
script both call.

### What stays word for word

Everything from the split on, the agent's last visible reply before it, and — when the range covers the
reply the last operator message answers — that reply, with the operator message too when the range
covers it, added by code to what the summariser reads. The operator's last message is never lost. The range ends just before the agent's
last reply only when that still keeps 30% of the window's weight; a tool-only run leaves the reply
far back, so the range ends at the split point instead and the reply is carried word for word
beside the operator exchange, once. A split inside a long tool call moves back to the call's own
safe boundary.

The range also runs over the summary events before it: a later summary starts at the last kept
floor, so it covers the earlier summary's own event. That marker stays visible (an automatic
summary's spans leave a hole at each earlier marker) and keeps speaking for content the new range
does not touch, so consecutive summaries keep moving forward instead of stopping a few dozen events
past the last one. The writer is shown the range without those summaries, so it never repeats one
that stays in the context.

The carried exchange comes from one source of truth that reads the record's visibility: a message a
rewind removed is never carried, while a message hidden only by an earlier summary still counts. A
rotation also runs when a summary covers the whole request: a visible `history-compacted` counts as
content, and the operator's message and the reply it answers stay word for word through the turn
fold. An archive abandons a running summary at once, bounded like the drain, so nothing is appended
after the archive is latched.

### Writing it

The session's own model writes the summary in the background while the agent keeps working; it lands
between two steps (`ContextRelief.beforeStep`) or at a turn end. It never pauses the agent, except
when the request the step is about to send is at 90% of the window, where that step waits for it and
is then assembled again so the model sees the summary. A Stop that has already fired skips that
wait, and the wait's listener goes when the wait ends. One at a time per thread. Before the append
the range is checked again: a rotation, another summary or a rewind that touched it drops the write,
which is logged and retried once the context grows 5% of the window past the failure, at most 50k
tokens. An empty answer counts as that failure. A reading that falls back below the threshold after
a summary landed — the usual case, since the summary is what shrank it — clears both gates, so the
next summary runs at the threshold again rather than one growth gap higher; a landed summary also
clears the failure gate. A successful summary is not repeated for the same record head, and below
90% waits for the same growth. Nothing starts until a model call has finished after the last
summary — the agent's reply or a tool call — because the usage meter is stale until then, so a
stale reading cannot start a second summary at a turn end or after a takeover by a new host. When
no point is worth splitting (no point at all, no usable split, or no range), the run logs one line
with the reason and sets the growth gate instead of trying again at every step. The transcript
budget counts 3 characters per token and leaves room for the carried request in front of it. That
guess is optimistic for dense text — JSON and code tokenize near 1.9 characters per token — so the
writer retries a request the provider refuses as too long, through `writeWithFittingTranscript`
(see `rotate.md`, "A brief or a summary is written again when the text does not fit"): it uses the
`Got=` count in the error to learn the real ratio, keeps a margin, and tries 3 times at most. A range
that still does not fit is a failed summary, which stays as it is. A summary started at a turn end
holds the idle release until it lands; a drain, a fence
or a lost lease abandons it without appending anything. Earlier summaries stay; the next covers the
next chapter. The `history-summarised` event gains `auto: true`, and the row says it was automatic
on web, mobile, Mac (the web UI) and the TUI.

### What was wrong before

`transcriptOfRange` cut every line to 600 characters; the writer saw cut messages, replies and
results. A rotation brief started after the previous boundary, so it never read the previous brief.
A rotation between turns carried no operator message, and never the reply it answered.

### Faults and spans

`handoff-auto-summary.fault.spec.ts` runs the summary through a host drain, a SIGKILL and a pod
restart, and asserts exactly one `history-summarised` with `auto: true` each time. `context.summary`
on the agent trace carries `thresholdTokens`, `splitKind`, `percent`, `decidedBy`, the tokens before,
`windowTokens` and `status`; no text goes on a span.
