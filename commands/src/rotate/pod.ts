import type { CommandHandler, CommandResult } from '@dltech/atlas-commands'
import {
  EFinishReason,
  EModelPurpose,
  contextCarriedAcrossRotation,
  latestRotationOf,
  type Event,
  type EventDraft,
  type EventRef,
  type ModelPort,
  type PluginEventBody,
  type RecordBody,
  type ThreadId,
} from '@dltech/atlas-core'

import { TranscriptOverflowError, writeWithFittingTranscript } from '../compaction/transcript-retry'
import { FALLBACK_OVERFLOW_CAUSE, fallbackBriefOf, needsFallbackBrief } from './fallback-brief'
import { ROTATE_INSTRUCTION } from './prompt'
import { rotateArgs } from './spec'

export const REFUSAL_ROTATE_NOTHING = 'There is nothing to rotate: this thread has no messages yet.'
export const REFUSAL_ROTATE_NO_MODEL = 'This session has no model to rotate with.'
export const REFUSAL_ROTATE_FAILED = 'The handoff could not be written'
export const REFUSAL_ROTATE_UNCHANGED = 'This thread has nothing since the last rotation.'

export const ROTATE_TIMEOUT_MS = 600_000

const NOT_WORK: ReadonlySet<Event['type']> = new Set<Event['type']>([
  'rotated',
  'history-compacted',
  'context-loaded',
])

const hasWorkSince = (args: { events: readonly Event[]; seq: number }): boolean =>
  args.events.some((event) => event.seq > args.seq && !NOT_WORK.has(event.type))

const rotationContentOf = (args: {
  transcript: string
  instructions?: string | undefined
}): string =>
  args.instructions === undefined
    ? args.transcript
    : `Rotation instructions: ${args.instructions}\n\n${args.transcript}`

const rotationRequestCharsOf = (args: {
  transcript: string
  instructions?: string | undefined
}): number => ROTATE_INSTRUCTION.length + rotationContentOf(args).length

const handoffFrom = async ({
  model,
  origin,
  threadId,
  transcript,
  instructions,
  signal,
}: {
  model: ModelPort
  origin: EventRef
  threadId: ThreadId
  transcript: string
  instructions?: string | undefined
  signal: AbortSignal
}): Promise<{ text: string; finishReason: EFinishReason }> => {
  const content = rotationContentOf({ transcript, instructions })
  const result = await model.step({
    assembled: {
      system: [{ text: ROTATE_INSTRUCTION }],
      messages: [{ message: { role: 'user', content: [{ type: 'text', text: content }] }, origin }],
    },
    tools: [],
    signal,
    call: { purpose: EModelPurpose.RotationBrief, threadId },
  })
  const text = result.parts
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('')
    .trim()
  return { text, finishReason: result.finishReason }
}

const hasContent = (events: readonly Event[]): boolean =>
  events.some((event) => event.type === 'user-said' || event.type === 'history-compacted')

export async function rotateNow(args: {
  model: ModelPort | undefined
  visibleEvents(): readonly Event[]
  append(drafts: readonly (EventDraft | RecordBody | PluginEventBody)[]): Promise<void>
  instructions?: string | undefined
  auto?: { percent: number } | undefined
  inboxId?: number | undefined
  windowTokens?: number | null | undefined
  signal?: AbortSignal | undefined
  log?: ((message: string) => void) | undefined
}): Promise<CommandResult> {
  const events = args.visibleEvents()
  if (!hasContent(events)) {
    return { kind: 'refused', reason: REFUSAL_ROTATE_NOTHING }
  }
  if (args.model === undefined) return { kind: 'refused', reason: REFUSAL_ROTATE_NO_MODEL }
  const boundary = latestRotationOf(events)
  const head = events[events.length - 1]
  if (head === undefined) return { kind: 'refused', reason: REFUSAL_ROTATE_NOTHING }
  if (boundary !== undefined && !hasWorkSince({ events, seq: boundary.seq })) {
    return { kind: 'refused', reason: REFUSAL_ROTATE_UNCHANGED }
  }
  const fromSeq = boundary === undefined ? 0 : boundary.seq
  const carried = contextCarriedAcrossRotation(events)
  const carriedChars = carried.reduce(
    (total, draft) => (draft.type === 'context-loaded' ? total + draft.content.length : total),
    0,
  )
  const model = args.model
  let written: { text: string; finishReason: EFinishReason }
  let overflowed: TranscriptOverflowError | undefined
  try {
    written = (
      await writeWithFittingTranscript({
        events,
        fromSeq,
        throughSeq: head.seq,
        windowTokens: args.windowTokens ?? null,
        carriedChars,
        requestCharsOf: (transcript) =>
          rotationRequestCharsOf({ transcript, instructions: args.instructions }),
        timeoutMs: ROTATE_TIMEOUT_MS,
        signal: args.signal,
        write: ({ transcript, signal }) =>
          handoffFrom({
            model,
            origin: { eventId: head.id, seq: head.seq },
            threadId: head.threadId,
            transcript,
            instructions: args.instructions,
            signal,
          }),
      })
    ).result
  } catch (failure) {
    if (!(failure instanceof TranscriptOverflowError)) {
      const detail = failure instanceof Error ? failure.message : String(failure)
      return { kind: 'refused', reason: `${REFUSAL_ROTATE_FAILED}: ${detail}` }
    }
    overflowed = failure
    written = { text: '', finishReason: EFinishReason.Stop }
  }
  const fallback = needsFallbackBrief(written)
  const handoff = fallback
    ? fallbackBriefOf({
        events,
        fromSeq,
        throughSeq: head.seq,
        finishReason: written.finishReason,
        instructions: args.instructions,
        windowTokens: args.windowTokens ?? null,
        carriedChars,
        ...(overflowed === undefined
          ? {}
          : { cause: FALLBACK_OVERFLOW_CAUSE, charsPerToken: overflowed.charsPerToken }),
      })
    : written.text
  await args.append([
    {
      type: 'rotated',
      handoff,
      ...(args.instructions === undefined ? {} : { instructions: args.instructions }),
      ...(args.auto === undefined ? {} : { auto: args.auto }),
      ...(args.inboxId === undefined ? {} : { inboxId: args.inboxId }),
    },
    ...carried,
  ])
  args.log?.(
    `rotated from seq ${fromSeq} through ${head.seq}${fallback ? ` with a brief written without a model (${overflowed === undefined ? written.finishReason : 'the context overflowed'})` : ''}`,
  )
  return { kind: 'done' }
}

export const rotateHandler: CommandHandler<unknown> = async (context) => {
  const parsed = rotateArgs.safeParse(context.args)
  if (!parsed.success) return { kind: 'refused', reason: parsed.error.message }
  const instructions = parsed.data.instructions
  if (context.runningChildren() > 0) {
    await context.append([
      {
        type: 'rotation-pending',
        agents: context.runningAgents(),
        ...(instructions === undefined ? {} : { instructions }),
        inboxId: context.inboxId,
      },
    ])
    context.log('the rotation waits for the running sub-agents')
    return { kind: 'done' }
  }
  return rotateNow({
    model: context.model,
    visibleEvents: context.visibleEvents,
    append: context.append,
    inboxId: context.inboxId,
    windowTokens: context.windowTokens?.() ?? null,
    ...(instructions === undefined ? {} : { instructions }),
    log: context.log,
  })
}
