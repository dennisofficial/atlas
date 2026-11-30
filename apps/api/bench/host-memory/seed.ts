import {
  chainEvents,
  ECompactionAnchor,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  toCallId,
  toRunId,
  toThreadId,
  type LogHead,
  type RecordEventBody,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'

import { fillerOf, rngOf } from './rng'

export const SEED_HOST_ID = 2_000_000_001
export const EVENTS_PER_TURN = 7
const APPEND_CHUNK = 350
const MODEL_TEXT_CAP = 16_000
const HUGE_BYTES = 2_500_000
const SUMMARY_BYTES = 6_000
const KEPT_TAIL_TURNS = 12

export type SeedShape = { events: number; compact: boolean; seed: number }

export const toolResultBytesOf = (roll: number): number => {
  if (roll < 0.7) return 400
  if (roll < 0.95) return 4_000
  if (roll < 0.995) return 40_000
  return 250_000
}

export const hugeTurnsOf = (events: number): ReadonlySet<number> => {
  const turns = Math.floor(events / EVENTS_PER_TURN)
  const count = events >= 8_000 ? 3 : events >= 2_000 ? 1 : 0
  return new Set(
    Array.from({ length: count }, (_, index) => Math.floor((turns * (index + 1)) / (count + 1))),
  )
}

export const turnBodies = (args: {
  turn: number
  seed: number
  huge: boolean
}): RecordEventBody[] => {
  const rand = rngOf(args.seed + args.turn * 31)
  const turnId = `seed-turn-${args.turn}`
  const callId = toCallId(`seed-call-${args.turn}`)
  const resultBytes = args.huge ? HUGE_BYTES : toolResultBytesOf(rand())
  const stdout = fillerOf({ bytes: resultBytes, seed: args.turn })
  return [
    { type: 'turn-started', turnId, cause: ETurnCause.Input },
    {
      type: 'user-said',
      text: fillerOf({ bytes: 200 + Math.floor(rand() * 600), seed: args.turn + 1 }),
    },
    {
      type: 'assistant-said',
      parts: [
        {
          type: 'text',
          text: fillerOf({ bytes: 300 + Math.floor(rand() * 1_500), seed: args.turn + 2 }),
        },
      ],
    },
    {
      type: 'tool-called',
      callId,
      name: 'bash',
      input: { description: 'seeded call', command: fillerOf({ bytes: 120, seed: args.turn + 3 }) },
      ordinal: args.turn,
    },
    {
      type: 'tool-result',
      callId,
      name: 'bash',
      output: { stdout, exitCode: 0 },
      modelText: stdout.slice(0, MODEL_TEXT_CAP),
    },
    {
      type: 'assistant-said',
      parts: [
        {
          type: 'text',
          text: fillerOf({ bytes: 400 + Math.floor(rand() * 1_200), seed: args.turn + 4 }),
        },
      ],
    },
    { type: 'turn-ended', turnId, outcome: ETurnOutcome.Completed, by: ETurnEndedBy.Agent },
  ]
}

const append = async (args: {
  plane: ControlPlane
  threadId: string
  epoch: number
  bodies: RecordEventBody[]
  head: LogHead
}): Promise<LogHead> => {
  const events = chainEvents({
    threadId: toThreadId(args.threadId),
    runId: toRunId('seed-history'),
    epoch: args.epoch,
    at: new Date().toISOString(),
    bodies: args.bodies,
    from: args.head,
  })
  const outcome = await args.plane.append({
    threadId: args.threadId,
    epoch: args.epoch,
    events,
  })
  if (!outcome.ok) throw new Error(`seed append refused: ${JSON.stringify(outcome.refusal)}`)
  return outcome.head
}

export const seedHistory = async (args: {
  plane: ControlPlane
  sessionId: string
  threadId: string
  shape: SeedShape
}): Promise<{ events: number; bytes: number }> => {
  const { plane, shape } = args
  const turns = Math.floor(shape.events / EVENTS_PER_TURN)
  if (turns === 0) return { events: 0, bytes: 0 }
  const { epoch } = await plane.grant({ sessionId: args.sessionId, hostId: SEED_HOST_ID })
  let head = await plane.head({ threadId: args.threadId })
  const firstSeq = head.seq + 1
  const huge = hugeTurnsOf(shape.events)
  let bytes = 0
  let pending: RecordEventBody[] = []
  const flush = async (): Promise<void> => {
    if (pending.length === 0) return
    head = await append({ plane, threadId: args.threadId, epoch, bodies: pending, head })
    pending = []
  }
  for (let turn = 0; turn < turns; turn += 1) {
    const bodies = turnBodies({ turn, seed: shape.seed, huge: huge.has(turn) })
    bytes += JSON.stringify(bodies).length
    pending.push(...bodies)
    if (pending.length >= APPEND_CHUNK) await flush()
  }
  await flush()
  if (shape.compact && turns > KEPT_TAIL_TURNS + 1) {
    const throughSeq = head.seq - KEPT_TAIL_TURNS * EVENTS_PER_TURN
    head = await append({
      plane,
      threadId: args.threadId,
      epoch,
      head,
      bodies: [
        {
          type: 'history-summarised',
          fromSeq: firstSeq,
          throughSeq,
          anchor: ECompactionAnchor.Prefix,
          summary: fillerOf({ bytes: SUMMARY_BYTES, seed: shape.seed }),
        },
      ],
    })
  }
  await plane.revoke({ sessionId: args.sessionId, wantsHolder: false })
  return { events: head.seq, bytes }
}
