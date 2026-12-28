import type { UIMessageChunk } from 'ai'

import { handleChunk } from './live-chunks'
import { handleRow, runIdOfRow } from './live-rows'
import { appendBlock, closeMessage, startMessage, type LiveState } from './live-state'
import {
  advanceStep,
  beginsStep,
  isLateMark,
  messageIdOf,
  noteStepKey,
  stepMessageIdOf,
  stepsAfterKey,
  stepsAfterRow,
} from './step-tracker'
import { redactOf, redactedText, rowOf, type UiEvent, type UiStreamOptions } from './ui-chunks'
import { noticeChunkOf } from './stream-notice'
import { textStreamOf } from '../redact-stream'

const asItem = (item: { type: string }): UiEvent => item as unknown as UiEvent

const FAILED_TURN_TEXT = 'The turn failed.'

const ASSISTANT_ROWS = new Set([
  'assistant-said',
  'tool-called',
  'tool-result',
  'tool-denied',
  'approval-requested',
])

type OutcomeRead = { status: string; runId?: string | undefined; message?: string | undefined }

export const outcomeOf = (item: { type: string }): OutcomeRead | undefined => {
  const outcome = (item as { outcome?: Record<string, unknown> }).outcome
  if (outcome === undefined || typeof outcome.status !== 'string') return undefined
  return {
    status: outcome.status,
    ...(typeof outcome.runId === 'string' ? { runId: outcome.runId } : {}),
    ...(typeof outcome.message === 'string' ? { message: outcome.message } : {}),
  }
}

const runIdOf = (item: { type: string }): string | undefined => {
  const event = asItem(item)
  if (event.type === 'step-start' || event.type === 'chunk' || event.type === 'step-end')
    return event.key.runId
  if ('runId' in event && typeof event.runId === 'string') return event.runId
  return undefined
}

/** The step a live marker or chunk belongs to, when its key names one. */
const markOf = (item: { type: string }): { runId: string; step: number } | undefined => {
  const key = (item as { key?: { runId?: unknown; step?: unknown } }).key
  if (typeof key?.runId !== 'string') return undefined
  if (typeof key.step !== 'number' || !Number.isSafeInteger(key.step) || key.step < 0)
    return undefined
  return { runId: key.runId, step: key.step }
}

const usageChunkOf = (row: object): UIMessageChunk[] => {
  const usage = 'usage' in row ? row.usage : undefined
  return typeof usage === 'object' && usage !== null
    ? [{ type: 'message-metadata', messageMetadata: { usage } }]
    : []
}

const startFor = (args: {
  state: LiveState
  options: UiStreamOptions
  runId: string
}): UIMessageChunk[] =>
  startMessage(
    args.state,
    messageIdOf({ steps: args.state.steps, options: args.options, runId: args.runId }),
  )

/** Start the message a turn's outcome lands on, when the turn drew no step of its own. */
const startTurn = (args: {
  state: LiveState
  options: UiStreamOptions
  runId: string
}): UIMessageChunk[] => {
  const { state, options, runId } = args
  if (options.messagePer !== 'step') return startMessage(state, runId)
  if (state.messageId !== undefined) return []
  const at = state.steps.at
  return startMessage(
    state,
    stepMessageIdOf({ runId, step: at === undefined || at.runId !== runId ? 0 : at.step }),
  )
}

const turnMetadataOf = (outcome: OutcomeRead | undefined): UIMessageChunk[] => {
  if (outcome === undefined) return []
  if (outcome.status === 'interrupted' || outcome.status === 'stopped')
    return [{ type: 'message-metadata', messageMetadata: { interrupted: true } }]
  if (outcome.status === 'relocation-paused')
    return [{ type: 'message-metadata', messageMetadata: { handedOff: true } }]
  return []
}

/** A stored `turn-ended` row carries the turn's outcome where a live stream carries `turn-end`. */
const storedOutcomeOf = (item: { type: string }): OutcomeRead | undefined => {
  const outcome = (item as { outcome?: unknown }).outcome
  if (typeof outcome !== 'string') return outcomeOf(item)
  const runId = (item as { runId?: unknown }).runId
  return { status: outcome, ...(typeof runId === 'string' ? { runId } : {}) }
}

const droppedForStep = (state: LiveState, options: UiStreamOptions): void => {
  if (options.messagePer !== 'step') return
  state.calls.clear()
  for (const [callId, call] of state.known) if (call.input === undefined) state.known.delete(callId)
}

/** A step the log already drew. An error chunk still counts: no row repeats it. */
const isLate = (args: { state: LiveState; item: { type: string } }): boolean => {
  const mark = markOf(args.item)
  if (mark === undefined) return false
  const chunk = (args.item as { chunk?: { type?: unknown } }).chunk
  return chunk?.type !== 'error' && isLateMark({ steps: args.state.steps, mark })
}

/** Fold the step a marker or a chunk belongs to in, and drop what the step before it held. */
const noteMark = (args: {
  state: LiveState
  options: UiStreamOptions
  item: { type: string }
}): void => {
  const mark = markOf(args.item)
  if (mark === undefined) return
  const before = args.state.steps.at
  const at = noteStepKey({ steps: args.state.steps, runId: mark.runId, step: mark.step })
  if (before === undefined || before.runId !== at.runId || before.step !== at.step)
    droppedForStep(args.state, args.options)
}

/** Whether handling this item can open a new AI SDK message, so a snapshot may be worth taking. */
export const mayStartMessage = (args: {
  state: LiveState
  item: { type: string }
  options: UiStreamOptions
}): boolean => {
  const row = rowOf(asItem(args.item))
  if (row !== undefined) {
    if (!ASSISTANT_ROWS.has(row.type)) return false
    if (row.type === 'assistant-said' && row.placeholder !== undefined) return false
    if (args.options.messagePer === 'step')
      return (
        messageIdOf({
          steps: stepsAfterRow({ steps: args.state.steps, row }),
          options: args.options,
          runId: runIdOfRow(row),
        }) !== args.state.messageId
      )
    return runIdOfRow(row) !== args.state.messageId
  }
  if (args.item.type === 'turn-end') {
    const outcome = outcomeOf(args.item)
    if (args.options.messagePer === 'step')
      return args.state.messageId === undefined && outcome !== undefined
    return outcome?.status === 'failed' && (outcome.runId ?? 'atlas') !== args.state.messageId
  }
  if (args.item.type === 'chunk') {
    if (isLate(args)) return false
    const runId = runIdOf(args.item)
    if (runId === undefined) return false
    if (args.options.messagePer !== 'step') return runId !== args.state.messageId
    const mark = markOf(args.item)
    return (
      messageIdOf({
        steps:
          mark === undefined ? args.state.steps : stepsAfterKey({ steps: args.state.steps, mark }),
        options: args.options,
        runId,
      }) !== args.state.messageId
    )
  }
  return false
}

const closeTurn = (args: {
  state: LiveState
  item: { type: string }
  options: UiStreamOptions
  stream: ReturnType<typeof textStreamOf>
}): UIMessageChunk[] => {
  const { state, options, stream } = args
  const block = state.block
  const held = block === undefined ? '' : stream.flush(`${block.kind}:${block.id}`)
  if (block !== undefined) appendBlock(state, block.kind, held)
  const delta: UIMessageChunk[] =
    held === '' || block === undefined
      ? []
      : [
          {
            type: block.kind === 'text' ? 'text-delta' : 'reasoning-delta',
            id: block.id,
            delta: held,
          },
        ]
  const outcome = storedOutcomeOf(args.item)
  const failed = outcome?.status === 'failed'
  const metadata = options.messagePer === 'step' ? turnMetadataOf(outcome) : []
  const started =
    outcome !== undefined && (failed || metadata.length > 0)
      ? startTurn({ state, options, runId: outcome.runId ?? 'atlas' })
      : []
  const error: UIMessageChunk[] =
    !failed || state.errored
      ? []
      : [
          {
            type: 'error',
            errorText: redactedText({
              redact: redactOf(options.redact),
              kind: 'text',
              text: state.failure ?? outcome?.message ?? FAILED_TURN_TEXT,
            }),
          },
        ]
  const chunks = [
    ...delta,
    ...started,
    ...metadata,
    ...error,
    ...closeMessage(state),
    ...state.pending.splice(0),
  ]
  state.errored = false
  state.failure = undefined
  return chunks
}

export const handle = (args: {
  state: LiveState
  item: { type: string }
  options: UiStreamOptions
  stream: ReturnType<typeof textStreamOf>
}): UIMessageChunk[] => {
  const item = asItem(args.item)
  const notice = noticeChunkOf({ item, redact: redactOf(args.options.redact) })
  if (notice.length > 0) return notice
  if (item.type === 'turn-ended') return args.options.messagePer === 'step' ? closeTurn(args) : []
  const row = rowOf(item)
  if (row?.type === 'run-failed') args.state.failure = row.failure.message
  if (row !== undefined) {
    if (!ASSISTANT_ROWS.has(row.type))
      return handleRow({ state: args.state, row, options: args.options })
    if (beginsStep({ steps: args.state.steps, row })) droppedForStep(args.state, args.options)
    advanceStep({ steps: args.state.steps, row })
    const drawn = !(row.type === 'assistant-said' && row.placeholder !== undefined)
    const started = drawn ? startFor({ ...args, runId: runIdOfRow(row) }) : []
    return [
      ...started,
      ...handleRow({ state: args.state, row, options: args.options }),
      ...(args.options.messagePer === 'step' ? usageChunkOf(row) : []),
    ]
  }
  if (item.type === 'step-start') {
    if (!isLate(args)) noteMark({ state: args.state, options: args.options, item })
    return []
  }
  if (item.type === 'step-end') return []
  if (item.type === 'turn-end') return closeTurn(args)
  if (item.type !== 'chunk' || isLate(args)) return []
  noteMark({ state: args.state, options: args.options, item })
  const runId = runIdOf(item)
  const started = runId === undefined ? [] : startFor({ ...args, runId })
  return [
    ...started,
    ...handleChunk({ state: args.state, item, options: args.options, stream: args.stream }),
  ]
}
