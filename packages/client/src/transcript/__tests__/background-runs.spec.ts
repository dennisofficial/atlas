import { describe, expect, it } from 'bun:test'
import { recordEventSchema, type RecordEvent } from '@dltech/atlas-core'

import { backgroundRunsOf, EBackgroundRow, turnAnswerIdsOf } from '../background-runs'
import { backgroundFoldSpanOf, ETurnOpening, ETurnPart, type TurnPart } from '../turn-fold'

const { Work, Report, Card, Message, Answer, Boundary, Settled, Dock } = EBackgroundRow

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
  backgroundRunsOf({ rows, running, kindOf: (kind) => kind, agentsOf: () => ['agent'] })

describe('backgroundRunsOf', () => {
  it('keeps one working run across completions and keeps the live dock outside it', () => {
    const rows = [Work, Card, Report, Work, Card, Work]
    const runs = runsOf([...rows, Dock], true)
    expect(runs).toEqual([
      { rows, cards: [Card, Card], answer: undefined, running: true },
      { rows: [Dock], cards: [], answer: undefined, running: false },
    ])
  })

  it('keeps completions before the reply in its run and leaves the order for expansion', () => {
    const first = [Work, Message, Card, Work, Answer]
    const second = [Report, Card, Work, Card, Answer]
    const runs = runsOf([...first, ...second])
    expect(runs).toEqual([
      { rows: first, cards: [Card], answer: Answer, running: false },
      { rows: second, cards: [Card, Card], answer: Answer, running: false },
    ])
  })

  it('places a completion that lands after the reply below it, with the turn it wakes', () => {
    const runs = runsOf([Work, Answer, Card, Work, Answer])
    expect(runs.map((run) => run.rows)).toEqual([
      [Work, Answer],
      [Card, Work, Answer],
    ])
    expect(runs.map((run) => run.cards)).toEqual([[], [Card]])
  })

  it('keeps a completion after the reply in its run while no later turn follows', () => {
    const runs = runsOf([Work, Answer, Card])
    expect(runs.map((run) => run.rows)).toEqual([[Work, Answer, Card]])
    expect(runs.map((run) => run.cards)).toEqual([[Card]])
  })

  it('only folds reports with a matching card in the same run', () => {
    const rows = [
      { kind: Card, agent: 'one' },
      { kind: Report, agent: 'two' },
      { kind: Report, agent: 'outside' },
      { kind: Work },
      { kind: Report, agent: 'two' },
      { kind: Card, agent: 'two' },
      { kind: Work },
    ]
    const runs = backgroundRunsOf({
      rows,
      running: true,
      kindOf: (row) => row.kind,
      agentsOf: (row) => (row.agent ? [row.agent] : []),
    })
    expect(runs.map((run) => run.rows.map((row) => row.kind))).toEqual([
      [Card],
      [Report],
      [Report],
      [Work, Report, Card, Work],
    ])
    expect(runs.map((run) => run.running)).toEqual([false, false, false, true])
  })

  it('isolates requests and unrelated notices from the fold', () => {
    const runs = runsOf([Work, Card, Boundary, Card, Work], true)
    expect(runs.map((run) => run.rows)).toEqual([[Work, Card], [Boundary], [Card, Work]])
    expect(runs.map((run) => run.running)).toEqual([false, false, true])
  })

  it('keeps consecutive replies separate and does not reopen an ended run', () => {
    const runs = runsOf([Card, Answer, Answer, Card, Dock], true)
    expect(runs.map((run) => run.rows)).toEqual([[Card, Answer], [Answer, Card], [Dock]])
    expect(runs.every((run) => !run.running)).toBe(true)
  })

  it('keeps a settled row that outlived the reply inside the answered run', () => {
    const rows = [Work, Card, Answer, Settled, Settled]
    expect(runsOf(rows)).toEqual([{ rows, cards: [Card], answer: Answer, running: false }])
  })

  it('keeps a settled row with a reply that has no work before it', () => {
    const rows = [Message, Settled]
    expect(runsOf(rows)).toEqual([{ rows, cards: [], answer: Message, running: false }])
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

  it('still takes a card that follows a settled row into the answered run', () => {
    const rows = [Card, Answer, Settled, Card]
    expect(runsOf(rows)).toEqual([{ rows, cards: [Card, Card], answer: Answer, running: false }])
  })

  it('keeps a late card before a settled row that came after it', () => {
    const runs = runsOf([Work, Answer, Card, Settled])
    expect(runs.map((run) => run.rows)).toEqual([[Work, Answer, Card, Settled]])
  })

  it('moves a late card past a settled row to the turn that follows', () => {
    const runs = runsOf([Work, Answer, Settled, Card, Work, Answer])
    expect(runs.map((run) => run.rows)).toEqual([
      [Work, Answer, Settled],
      [Card, Work, Answer],
    ])
  })

  it('uses a trailing message when a transcript has no turn markers', () => {
    expect(runsOf([Message, Work, Card])[0]?.answer).toBeUndefined()
    expect(runsOf([Work, Message, Card])[0]?.answer).toBe(Message)
    expect(runsOf([Work, Message, Card], true)[0]?.answer).toBeUndefined()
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
