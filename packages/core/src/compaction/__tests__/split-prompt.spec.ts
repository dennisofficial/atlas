import { describe, expect, it } from 'bun:test'

import { ESplitKind, type SplitPoint } from '../split-window'
import {
  excerptOf,
  factsLineOf,
  SPLIT_FACTS_MIN_LIMIT,
  SPLIT_POINT_CHAR_LIMIT,
  SPLIT_REQUEST_CEILING_CHARS,
  SPLIT_STATE_CEILING_CHARS,
  splitBatchesOf,
  splitPointLimitOf,
  splitQuestionsOf,
  splitStateOf,
} from '../split-prompt'

const point = (args: { seq: number; label: number; kind: ESplitKind }): SplitPoint => ({
  label: args.label,
  seq: args.seq,
  kind: args.kind,
  percent: 50,
  lastRequest: 'ship the parser',
  before: 'I read the router.',
  arrived: 'the operator asked for the parser',
  next: 'starting on the parser',
})

describe('splitStateOf', () => {
  it('names every point oldest first', () => {
    const state = splitStateOf({
      points: [
        point({ seq: 4, label: 1, kind: ESplitKind.Message }),
        point({ seq: 9, label: 2, kind: ESplitKind.Turn }),
      ],
    })

    expect(state).toContain('outline of a coding session')
    expect(state.indexOf('[1]')).toBeLessThan(state.indexOf('[2]'))
    expect(state).toContain('Operator: the operator asked for the parser')
    expect(state).toContain('The agent woke up')
  })

  it('stays within the budget the provider gives a state', () => {
    const points = Array.from({ length: 200 }, (_, index) => ({
      ...point({ seq: index + 1, label: index + 1, kind: ESplitKind.Notice }),
      before: 'x'.repeat(5_000),
      arrived: 'y'.repeat(5_000),
    }))

    expect(splitStateOf({ points }).length).toBeLessThanOrEqual(SPLIT_STATE_CEILING_CHARS)
  })
})

describe('excerptOf at a zero limit', () => {
  it('keeps none of a long text, instead of all of it', () => {
    expect(excerptOf('a'.repeat(100), 0)).toBe(' … ')
    expect(excerptOf('a'.repeat(100), 1)).toBe(' … ')
  })
})

describe('the work since the last point', () => {
  const facts = {
    edits: 3,
    commands: 12,
    reads: 4,
    agents: 1,
    gapMinutes: 42,
    tasks: '2 of 5 done, now: ship the split',
  }

  it('says what happened, how long it took and where the task list stood', () => {
    expect(factsLineOf(facts)).toBe(
      'Work since the last point: 3 edits, 12 commands, 4 reads, 1 agents started; 42 minutes passed; task list: 2 of 5 done, now: ship the split',
    )
  })

  it('leaves out a short gap and an absent task list', () => {
    expect(factsLineOf({ ...facts, gapMinutes: 5, tasks: undefined })).toBe(
      'Work since the last point: 3 edits, 12 commands, 4 reads, 1 agents started',
    )
  })

  it('appears in the outline when the point has room', () => {
    const state = splitStateOf({
      points: [{ ...point({ seq: 4, label: 1, kind: ESplitKind.Turn }), facts }],
    })

    expect(state).toContain('Work since the last point: 3 edits')
  })

  it('stays out of the outline when the budget leaves no room for it', () => {
    const points = Array.from({ length: 700 }, (_, index) => ({
      ...point({ seq: index + 1, label: index + 1, kind: ESplitKind.Turn }),
      percent: 50,
      before: 'b'.repeat(5_000),
      facts: { ...facts, tasks: undefined },
    }))

    const state = splitStateOf({ points })

    expect(state.length).toBeLessThanOrEqual(SPLIT_STATE_CEILING_CHARS)
    expect(state).not.toContain('Work since the last point')
    expect(SPLIT_FACTS_MIN_LIMIT).toBeGreaterThan(0)
  })
})

describe('the tiers the outline tells', () => {
  const tiered = (): SplitPoint[] => [
    point({ seq: 1, label: 1, kind: ESplitKind.Message }),
    point({ seq: 2, label: 2, kind: ESplitKind.Turn }),
    point({ seq: 3, label: 3, kind: ESplitKind.Notice }),
    point({ seq: 4, label: 4, kind: ESplitKind.Step }),
  ]

  it('holds the asked tier and the tiers above it, and no others', () => {
    const messages = splitStateOf({
      points: tiered(),
      kinds: [ESplitKind.Message, ESplitKind.Turn],
    })
    const notices = splitStateOf({
      points: tiered(),
      kinds: [ESplitKind.Message, ESplitKind.Turn, ESplitKind.Notice],
    })
    const steps = splitStateOf({ points: tiered(), kinds: [ESplitKind.Step] })

    expect(messages).toContain('[2]')
    expect(messages).not.toContain('[3]')
    expect(messages).not.toContain('[4]')
    expect(notices).toContain('[3]')
    expect(notices).not.toContain('[4]')
    expect(steps).toContain('[4]')
    expect(steps).not.toContain('[3]')
    expect(splitStateOf({ points: tiered() })).toContain('[4]')
  })
})

describe('the room each point gets', () => {
  it('gives every point the smaller of 420 characters and 50,000 over the points, over 1.4', () => {
    expect(splitPointLimitOf(0)).toBe(SPLIT_POINT_CHAR_LIMIT)
    expect(splitPointLimitOf(1)).toBe(SPLIT_POINT_CHAR_LIMIT)
    expect(splitPointLimitOf(85)).toBe(SPLIT_POINT_CHAR_LIMIT)
    expect(splitPointLimitOf(100)).toBe(357)
    expect(splitPointLimitOf(500)).toBe(71)
  })

  it('lets a hundred points hold more text than the old 50,000-character state did', () => {
    const points = Array.from({ length: 100 }, (_, index) => ({
      ...point({ seq: index + 1, label: index + 1, kind: ESplitKind.Turn }),
      percent: 50,
      before: `${'b'.repeat(2_000)} ${index}`,
      arrived: 'a'.repeat(2_000),
    }))

    const state = splitStateOf({ points })
    const lines = state.split('\n\n').filter((line) => line.includes('Agent, just before'))

    expect(state.length).toBeGreaterThan(50_000)
    expect(state.length).toBeLessThanOrEqual(SPLIT_STATE_CEILING_CHARS)
    for (const line of lines) expect(line.length).toBeGreaterThan(357 + 357)
  })

  it('shrinks every point only when the whole request would go past its ceiling', () => {
    const points = Array.from({ length: 4_000 }, (_, index) => ({
      ...point({ seq: index + 1, label: index + 1, kind: ESplitKind.Step }),
      percent: 50,
      before: 'b'.repeat(5_000),
    }))

    const state = splitStateOf({ points })

    expect(state.length).toBeLessThanOrEqual(SPLIT_STATE_CEILING_CHARS)
    expect(splitPointLimitOf(4_000)).toBe(8)
  })
})

describe('splitStateOf with tool-only points', () => {
  const toolOnly = (args: { seq: number; kind: ESplitKind }): SplitPoint => ({
    ...point({ seq: args.seq, label: 0, kind: args.kind }),
    before: 'a tool call in the middle of a run',
    arrived: '',
    toolOnly: true,
  })

  it('leaves an unnumbered point out of the outline', () => {
    const state = splitStateOf({
      points: [
        point({ seq: 2, label: 1, kind: ESplitKind.Message }),
        toolOnly({ seq: 5, kind: ESplitKind.Step }),
        point({ seq: 8, label: 2, kind: ESplitKind.Turn }),
      ],
    })

    expect(state).not.toContain('[0]')
    expect(state).not.toContain('a tool call in the middle of a run')
    expect(state).toContain('[1]')
    expect(state).toContain('[2]')
  })

  it('keeps each real point long when the window is full of tool calls', () => {
    const long = 'z'.repeat(3_000)
    const real = [
      { ...point({ seq: 1, label: 1, kind: ESplitKind.Message }), before: long },
      { ...point({ seq: 2, label: 2, kind: ESplitKind.Turn }), before: long },
      { ...point({ seq: 3, label: 3, kind: ESplitKind.Turn }), before: long },
    ]
    const noise = Array.from({ length: 80 }, (_, index) =>
      toolOnly({ seq: 10 + index, kind: ESplitKind.Step }),
    )

    const state = splitStateOf({ points: [...real, ...noise] })

    expect(state.length).toBeLessThanOrEqual(SPLIT_STATE_CEILING_CHARS)
    const kept = state.split('\n\n').filter((line) => line.includes('Agent, just before'))
    for (const line of kept) expect(line.length).toBeGreaterThan(300)
  })
})

describe('excerptOf', () => {
  it('keeps a short text whole and shortens a long one from both ends', () => {
    expect(excerptOf('a  b\nc', 20)).toBe('a b c')
    const long = excerptOf('a'.repeat(100) + 'b'.repeat(100), 50)
    expect(long.length).toBeLessThanOrEqual(52)
    expect(long.startsWith('a'.repeat(27))).toBe(true)
    expect(long.endsWith('b'.repeat(20))).toBe(true)
  })
})

describe('splitQuestionsOf', () => {
  it('asks both questions for each point, in full, named by the point label', () => {
    const questions = splitQuestionsOf({
      points: [point({ seq: 12, label: 3, kind: ESplitKind.Turn })],
      state: 'the outline',
    })

    expect(Object.keys(questions).sort()).toEqual(['settled_12', 'start_12'])
    expect(questions.start_12?.instructions).toContain(
      'Does a new piece of work start at point [3]',
    )
    expect(questions.settled_12?.instructions).toContain('Is the work before point [3] finished')
    expect(questions.start_12?.instructions).toContain('Point [3] in full.')
    expect(questions.start_12?.instructions).toContain(
      'Last operator request before it: ship the parser',
    )
    expect(questions.start_12?.instructions).toContain(
      'What the agent said next: starting on the parser',
    )
    expect(questions.start_12?.type).toBe('noul')
  })
})

describe('splitBatchesOf', () => {
  it('splits points into batches of eight so one request stays inside the provider limit', () => {
    const points = Array.from({ length: 20 }, (_, index) => index)

    expect(splitBatchesOf(points).map((batch) => batch.length)).toEqual([8, 8, 4])
  })
})

describe('a full split request', () => {
  const many = (): SplitPoint[] =>
    Array.from({ length: 1_000 }, (_, index) => ({
      ...point({ seq: index + 1, label: index + 1, kind: ESplitKind.Step }),
      percent: index % 100 < 40 ? 50 : 90,
      before: 'b'.repeat(5_000),
      arrived: 'a'.repeat(5_000),
      lastRequest: 'l'.repeat(5_000),
      next: 'n'.repeat(2_000),
    }))

  it('keeps a 1,000-point state inside its budget and asks about the 40 band points', () => {
    const points = many()
    const state = splitStateOf({ points })
    const band = points.filter((point) => point.percent === 50)

    expect(state.length).toBeLessThanOrEqual(SPLIT_STATE_CEILING_CHARS)
    expect(band.every((point) => state.includes(`[${point.label}]`))).toBe(true)
  })

  it('drops band points from the outline when the band alone will not fit', () => {
    const points = Array.from({ length: 3_000 }, (_, index) =>
      point({ seq: index + 1, label: index + 1, kind: ESplitKind.Step }),
    )

    const state = splitStateOf({ points })

    expect(state.length).toBeLessThanOrEqual(SPLIT_STATE_CEILING_CHARS)
    expect([...state.matchAll(/^\[\d+\]$/gm)].length).toBeLessThan(3_000)
  })

  it('keeps the outline out of the questions and the whole request under 150k characters', () => {
    const points = many()
      .filter((point) => point.percent === 50)
      .slice(0, 8)
    const state = splitStateOf({ points: many() })
    const questions = splitQuestionsOf({ points, state })
    const instructions = Object.values(questions).map((question) => question.instructions)

    expect(instructions.every((text) => text.length < 6_000)).toBe(true)
    expect(instructions.every((text) => text.startsWith('The state is an outline'))).toBe(true)
    expect(JSON.stringify({ state, questions }).length).toBeLessThan(SPLIT_REQUEST_CEILING_CHARS)
  })
})
