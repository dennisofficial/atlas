import type { Event, EventId, TldrFooter } from '@dltech/atlas-core'

import type { AttachedContext } from './context-entries'
import { entriesOfEvent } from './event-entries'
import type { ToolCall, ToolRun } from '@dltech/atlas-tool-view'
import { turnEndedEntry } from './turn-rows'
import type { TurnSpend } from './turn-spend'
import {
  EAuthor,
  EEntryKind,
  type SystemContextEntry,
  type TranscriptEntry,
} from './transcript-model'

export type FragmentContext = {
  repeated: ReadonlySet<string>
  dropped: ReadonlySet<string>
  movedSummaries: ReadonlySet<EventId>
  opened: ReadonlyMap<string, ToolRun>
  contextByAnchor: ReadonlyMap<EventId, SystemContextEntry>
  steers: ReadonlySet<EventId>
  attached: ReadonlyMap<EventId, AttachedContext>
  pluginRows: ReadonlyMap<string, TranscriptEntry>
  footers: ReadonlyMap<number, TldrFooter>
  turns: ReadonlyMap<number, TurnSpend>
}

const footerDeps = (footer: TldrFooter | undefined): unknown[] =>
  footer === undefined
    ? []
    : [footer.id, footer.text, footer.anchorSeq, footer.throughSeq, footer.status]

const turnDeps = (turn: TurnSpend | undefined): unknown[] =>
  turn === undefined ? [] : [turn.durationMs, turn.outputTokens, turn.endedAt, turn.status]

const callDeps = (call: ToolCall): unknown[] => [
  call.callId,
  call.name,
  call.input,
  call.output,
  call.modelText,
  call.cwd,
  call.image,
  call.state,
  call.note,
  call.at,
  call.startedAt,
  call.waiting,
  call.settledAt,
  call.liveOutput,
  ...call.attachments,
]

const runDeps = (run: ToolRun | undefined): unknown[] =>
  run === undefined ? [] : run.calls.flatMap(callDeps)

const contextDeps = (run: SystemContextEntry | undefined): unknown[] =>
  run === undefined
    ? []
    : run.items.flatMap((item) => [
        item.key,
        item.label,
        item.content,
        item.superseded,
        item.removed,
      ])

const attachedDeps = (attached: AttachedContext | undefined): unknown[] =>
  attached === undefined ? [] : [...attached.skills, ...attached.files]

function depsOf(args: { event: Event; ctx: FragmentContext }): unknown[] {
  const { event, ctx } = args
  const deps: unknown[] = [
    ctx.repeated.has(event.id as string),
    ctx.dropped.has(event.id as string),
    ctx.movedSummaries.has(event.id),
  ]

  if (event.type === 'tool-called') deps.push(...runDeps(ctx.opened.get(event.callId)))
  if (event.type === 'context-loaded') deps.push(...contextDeps(ctx.contextByAnchor.get(event.id)))
  if (event.type === 'user-said') {
    deps.push(ctx.steers.has(event.id))
    deps.push(...attachedDeps(ctx.attached.get(event.id)))
  }

  deps.push(...footerDeps(ctx.footers.get(event.seq)))
  deps.push(...turnDeps(ctx.turns.get(event.seq)))
  return deps
}

const sameDeps = (a: readonly unknown[], b: readonly unknown[]): boolean => {
  if (a.length !== b.length) return false
  for (let index = 0; index < a.length; index += 1) {
    if (!Object.is(a[index], b[index])) return false
  }
  return true
}

function buildFragment(args: { event: Event; ctx: FragmentContext }): TranscriptEntry[] {
  const { event, ctx } = args
  const entries = entriesOfEvent({
    event,
    repeated: ctx.repeated,
    dropped: ctx.dropped,
    movedSummaries: ctx.movedSummaries,
    opened: ctx.opened,
    contextByAnchor: ctx.contextByAnchor,
    steers: ctx.steers,
    attached: ctx.attached,
    pluginRows: ctx.pluginRows,
  })

  const footer = ctx.footers.get(event.seq)
  const withFooter =
    footer === undefined
      ? entries
      : [
          ...entries,
          {
            kind: EEntryKind.TldrWritten as const,
            author: EAuthor.Model as const,
            key: footer.id,
            text: footer.text,
            anchorSeq: footer.anchorSeq,
            throughSeq: footer.throughSeq,
            status: footer.status,
          },
        ]

  const turn = ctx.turns.get(event.seq)
  return turn === undefined ? withFooter : [...withFooter, turnEndedEntry(turn)]
}

export type FragmentCache = WeakMap<Event, { deps: readonly unknown[]; value: TranscriptEntry[] }>

export function createFragments(args: {
  ctx: FragmentContext
  store: FragmentCache
}): (event: Event) => TranscriptEntry[] {
  const { ctx, store } = args
  return (event) => {
    if (ctx.pluginRows.has(event.id as string)) return buildFragment({ event, ctx })
    const deps = depsOf({ event, ctx })
    const held = store.get(event)
    if (held !== undefined && sameDeps(held.deps, deps)) return held.value
    const value = buildFragment({ event, ctx })
    store.set(event, { deps, value })
    return value
  }
}
