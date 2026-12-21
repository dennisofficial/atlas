import { describe, expect, it } from 'bun:test'
import { recordEventSchema, type RecordEvent } from '@dltech/atlas-core'

import { backgroundRunsOf, EBackgroundRow, turnAnswerIdsOf } from '../background-runs'
import {
  backgroundFoldSpanOf,
  ETurnOpening,
  ETurnPart,
  type TurnPart,
} from '@dltech/atlas-tool-view'

const { Work, Message, Answer, Boundary, Settled, Dock } = EBackgroundRow
const Card = Boundary

describe('backgroundFoldSpanOf', () => {
  const work: TurnPart = {
    kind: ETurnPart.Work,
    startedAt: '2026-12-17T10:00:00Z',
    stopped: false,
    unsettled: false,
    calls: [{ name: 'bash', failed: true }],
    edits: [{ path: 'one', added: 3, removed: 1 }],
  }
  const message: TurnPart = {
    kind: ETurnPart.Message,
    text: 'Done',
    at: '2026-12-17T10:00:10Z',
    stopped: false,
    streaming: false,
  }
  const opening = ETurnOpening.Prompt

  it('keeps a single segment expandable when it contains background work', () => {
    const span = backgroundFoldSpanOf({ body: [work], answer: message, opening })
    expect(span.durationMs).toBe(10000)
    expect(span.files).toEqual({ count: 1, added: 3, removed: 1 })
    expect(span.keptCalls).toEqual([{ part: 0, call: 0 }])
  })

  it('keeps messages visible during work and images visible after it ends', () => {
    const body = [work, message, work, { kind: ETurnPart.Images } as const]
    expect(backgroundFoldSpanOf({ body, answer: undefined, opening }).shownWhenFolded).toEqual([
      1, 3,
    ])
    expect(backgroundFoldSpanOf({ body, answer: message, opening }).shownWhenFolded).toEqual([3])
  })
})

const runsOf = (rows: EBackgroundRow[], running = false) =>
  backgroundRunsOf({ rows, running, kindOf: (kind) => kind })

describe('backgroundRunsOf', () => {
  it('pins a finished card where it landed, so the next output follows it', () => {
    const runs = runsOf([Work, Card, Work, Dock], true)
    expect(runs).toEqual([
      { rows: [Work], answer: undefined, running: false },
      { rows: [Card], answer: undefined, running: false },
      { rows: [Work], answer: undefined, running: true },
      { rows: [Dock], answer: undefined, running: false },
    ])
  })

  it('never lifts a card above a reply that came before it', () => {
    const runs = runsOf([Work, Answer, Card, Work, Answer])
    expect(runs.map((run) => run.rows)).toEqual([[Work, Answer], [Card], [Work, Answer]])
    expect(runs.map((run) => run.answer)).toEqual([Answer, undefined, Answer])
  })

  it('keeps a card that lands after the last reply below it', () => {
    const runs = runsOf([Work, Answer, Card])
    expect(runs.map((run) => run.rows)).toEqual([[Work, Answer], [Card]])
  })

  it('keeps consecutive replies separate and does not reopen an ended run', () => {
    const runs = runsOf([Work, Answer, Answer, Card, Dock], true)
    expect(runs.map((run) => run.rows)).toEqual([[Work, Answer], [Answer], [Card], [Dock]])
    expect(runs.every((run) => !run.running)).toBe(true)
  })

  it('keeps a settled row that outlived the reply inside the answered run', () => {
    const rows = [Work, Answer, Settled, Settled]
    expect(runsOf(rows)).toEqual([{ rows, answer: Answer, running: false }])
  })

  it('keeps a settled row with a reply that has no work before it', () => {
    const rows = [Message, Settled]
    expect(runsOf(rows)).toEqual([{ rows, answer: Message, running: false }])
  })

  it('treats a settled row before any reply as the work of its run', () => {
    const runs = runsOf([Work, Settled, Answer])
    expect(runs.map((run) => run.rows)).toEqual([[Work, Settled, Answer]])
  })

  it('starts a new run when a boundary sits between the reply and a settled row', () => {
    const runs = runsOf([Work, Answer, Boundary, Settled])
    expect(runs.map((run) => run.rows)).toEqual([[Work, Answer], [Boundary], [Settled]])
    expect(runs.map((run) => run.answer)).toEqual([Answer, undefined, undefined])
  })

  it('uses a trailing message when a transcript has no turn markers', () => {
    expect(runsOf([Message, Work])[0]?.answer).toBeUndefined()
    expect(runsOf([Work, Message])[0]?.answer).toBe(Message)
    expect(runsOf([Work, Message], true)[0]?.answer).toBeUndefined()
  })
})

const event = (body: Record<string, unknown>): RecordEvent =>
  recordEventSchema.parse({
    threadId: 'thread',
    runId: 'run',
    depth: 0,
    at: '2026-12-17T10:00:00Z',
    epoch: 0,
    prevHash: '0'.repeat(64),
    id: `e${body.seq}`,
    ...body,
  })

const text = [{ type: 'text', text: 'Hello' }]

it('selects the last parent reply of each ended turn, not reasoning or a live reply', () => {
  const events = [
    event({ seq: 1, type: 'assistant-said', parts: text }),
    event({ seq: 2, type: 'assistant-said', parts: text }),
    event({ seq: 3, type: 'assistant-said', parts: text, depth: 1 }),
    event({ seq: 4, type: 'assistant-said', parts: [{ type: 'reasoning', text: 'Hmm' }] }),
    event({ seq: 5, type: 'turn-ended', turnId: 'one', outcome: 'completed', by: 'agent' }),
    event({ seq: 6, type: 'turn-started', turnId: 'two', cause: 'input' }),
    event({ seq: 7, type: 'assistant-said', parts: text }),
    event({ seq: 8, type: 'turn-ended', turnId: 'two', outcome: 'completed', by: 'agent' }),
    event({ seq: 9, type: 'assistant-said', parts: text }),
  ]
  expect([...turnAnswerIdsOf(events)]).toEqual(['e2', 'e7'])
})
