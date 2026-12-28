import { describe, expect, it } from 'bun:test'

import { ESplitKind, type SplitPoint } from '../split-window'
import {
  excerptOf,
  SPLIT_STATE_BUDGET_CHARS,
  splitBatchesOf,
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
    const state = splitStateOf([
      point({ seq: 4, label: 1, kind: ESplitKind.Message }),
      point({ seq: 9, label: 2, kind: ESplitKind.Turn }),
    ])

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

    expect(splitStateOf(points).length).toBeLessThanOrEqual(SPLIT_STATE_BUDGET_CHARS + 1_000)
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
