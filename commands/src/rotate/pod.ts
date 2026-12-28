import type { CommandHandler, CommandResult } from '@dltech/atlas-commands'
import {
  EModelPurpose,
  contextCarriedAcrossRotation,
  latestRotationOf,
  transcriptForWindow,
  type EFinishReason,
  type Event,
  type EventDraft,
  type EventRef,
  type ModelPort,
  type PluginEventBody,
  type RecordBody,
  type ThreadId,
} from '@dltech/atlas-core'

import { fallbackBriefOf, needsFallbackBrief } from './fallback-brief'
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
  const content =
    instructions === undefined
      ? transcript
      : `Rotation instructions: ${instructions}\n\n${transcript}`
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
  const transcript = transcriptForWindow({
    events,
    fromSeq,
    throughSeq: head.seq,
    windowTokens: args.windowTokens ?? null,
  })
  const timeout = AbortSignal.timeout(ROTATE_TIMEOUT_MS)
  const signal = args.signal === undefined ? timeout : AbortSignal.any([args.signal, timeout])
  let written: Awaited<ReturnType<typeof handoffFrom>>
  try {
    written = await handoffFrom({
      model: args.model,
      origin: { eventId: head.id, seq: head.seq },
      threadId: head.threadId,
      transcript,
      instructions: args.instructions,
      signal,
    })
  } catch (failure) {
    const detail = failure instanceof Error ? failure.message : String(failure)
    return { kind: 'refused', reason: `${REFUSAL_ROTATE_FAILED}: ${detail}` }
  }
  const fallback = needsFallbackBrief(written)
  const handoff = fallback
    ? fallbackBriefOf({
        events,
        fromSeq,
        throughSeq: head.seq,
        finishReason: written.finishReason,
        instructions: args.instructions,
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
    ...contextCarriedAcrossRotation(events),
  ])
  args.log?.(
    `rotated from seq ${fromSeq} through ${head.seq}${fallback ? ` with a brief written without a model (${written.finishReason})` : ''}`,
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
