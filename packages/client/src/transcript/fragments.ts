import type { Event, EventId, TldrFooter } from '@dltech/atlas-core'

import type { AttachedContext } from './context-entries'
import { entriesOfEvent } from './event-entries'
import type { ToolRun } from './tool-runs'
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
  opened: ReadonlyMap<string, ToolRun>
  contextByAnchor: ReadonlyMap<EventId, SystemContextEntry>
  steers: ReadonlySet<EventId>
  attached: ReadonlyMap<EventId, AttachedContext>
  pluginRows: ReadonlyMap<string, TranscriptEntry>
  footers: ReadonlyMap<number, TldrFooter>
  turns: ReadonlyMap<number, TurnSpend>
}

const footerSignature = (footer: TldrFooter | undefined): string =>
  footer === undefined
    ? 'F-'
    : `F${footer.id}\u0000${footer.text}\u0000${footer.anchorSeq}\u0000${footer.throughSeq}\u0000${footer.status ?? ''}`

const turnSignature = (turn: TurnSpend | undefined): string =>
  turn === undefined
    ? 'N-'
    : `N${turn.durationMs}\u0000${turn.outputTokens}\u0000${turn.endedAt}\u0000${turn.status}`

const runSignature = (run: ToolRun | undefined): string =>
  run === undefined
    ? 'T-'
    : `T${run.calls
        .map(
          (call) =>
            `${call.callId}:${call.state}:${call.note ?? ''}:${call.attachments
              .map((attachment) => attachment.id)
              .join('+')}`,
        )
        .join(',')}`

const contextSignature = (run: SystemContextEntry | undefined): string =>
  run === undefined
    ? 'C-'
    : `C${run.items
        .map((item) => `${item.key}${item.superseded ? 's' : ''}${item.removed ? 'r' : ''}`)
        .join(',')}`

const attachedSignature = (attached: AttachedContext | undefined): string =>
  attached === undefined ? '' : `U${attached.skills.join('~')}|${attached.files.join('~')}`

function signatureOf(event: Event, ctx: FragmentContext): string {
  const parts: string[] = [event.type]
  if (ctx.repeated.has(event.id as string)) parts.push('r')
  if (ctx.dropped.has(event.id as string)) parts.push('d')

  if (event.type === 'tool-called') parts.push(runSignature(ctx.opened.get(event.callId)))
  if (event.type === 'context-loaded')
    parts.push(contextSignature(ctx.contextByAnchor.get(event.id)))
  if (event.type === 'user-said') {
    parts.push(ctx.steers.has(event.id) ? 'S' : '')
    parts.push(attachedSignature(ctx.attached.get(event.id)))
  }

  parts.push(footerSignature(ctx.footers.get(event.seq)))
  parts.push(turnSignature(ctx.turns.get(event.seq)))
  return parts.join('|')
}

function buildFragment(event: Event, ctx: FragmentContext): TranscriptEntry[] {
  const entries = entriesOfEvent({
    event,
    repeated: ctx.repeated,
    dropped: ctx.dropped,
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

export type FragmentCache = WeakMap<Event, { signature: string; value: TranscriptEntry[] }>

export function createFragments(
  ctx: FragmentContext,
  store: FragmentCache,
): (event: Event) => TranscriptEntry[] {
  return (event) => {
    if (ctx.pluginRows.has(event.id as string)) return buildFragment(event, ctx)
    const signature = signatureOf(event, ctx)
    const held = store.get(event)
    if (held !== undefined && held.signature === signature) return held.value
    const value = buildFragment(event, ctx)
    store.set(event, { signature, value })
    return value
  }
}
