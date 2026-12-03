import { describe, expect, it } from 'bun:test'

import type { RailPromptMark } from '@dltech/atlas-client/stream'

import { EMessageAuthor, ERowKind, type MessageRow, type ThreadRow } from '../../row-types'
import { ERailJumpStep, railJumpPlanOf, railJumpStepOf } from '../transcript-rail-jump'

const messageOf = (id: string): MessageRow => ({
  kind: ERowKind.Message,
  id,
  author: EMessageAuthor.You,
  at: undefined,
  text: id,
  streaming: false,
  steer: false,
  attachments: [],
})

const rowsOf = (ids: readonly string[]): ThreadRow[] => ids.map(messageOf)

const markOf = (key: string, seq: number, loaded: boolean): RailPromptMark => ({
  key,
  seq,
  preview: key,
  text: key,
  loaded,
})

describe('railJumpPlanOf', () => {
  const marks = [markOf('a', 1, false), markOf('b', 4, false), markOf('c', 9, true)]

  it('releases the mark the window does not hold, after the marks it tries first', () => {
    expect(railJumpPlanOf({ marks, key: 'b' })).toEqual({
      keys: ['b', 'a'],
      release: { key: 'b', seq: 4, preview: 'b', text: 'b', loaded: false },
    })
  })

  it('releases nothing for a mark the window already holds', () => {
    expect(railJumpPlanOf({ marks, key: 'c' })).toEqual({ keys: ['c', 'b', 'a'] })
  })

  it('falls back to the key itself when the marks do not carry it', () => {
    expect(railJumpPlanOf({ marks, key: 'gone' })).toEqual({ keys: ['gone'] })
  })
})

describe('railJumpStepOf', () => {
  it('waits while neither the window nor the transcript holds the mark', () => {
    expect(
      railJumpStepOf({
        keys: ['a', 'b'],
        rows: rowsOf(['d', 'e']),
        allRows: rowsOf(['c', 'd', 'e']),
      }),
    ).toBeNull()
  })

  it('scrolls to the mark once its row arrives', () => {
    expect(
      railJumpStepOf({
        keys: ['c', 'b', 'a'],
        rows: rowsOf(['c', 'd', 'e']),
        allRows: rowsOf(['c', 'd', 'e']),
      }),
    ).toEqual({ kind: ERailJumpStep.Scroll, index: 0 })
  })

  it('takes the first candidate the window holds, not the highest row', () => {
    expect(
      railJumpStepOf({
        keys: ['c', 'b'],
        rows: rowsOf(['b', 'x', 'c']),
        allRows: rowsOf(['b', 'x', 'c']),
      }),
    ).toEqual({ kind: ERailJumpStep.Scroll, index: 2 })
  })

  it('reveals a loaded mark the tail window has moved past', () => {
    expect(
      railJumpStepOf({
        keys: ['b', 'a'],
        rows: rowsOf(['d', 'e']),
        allRows: rowsOf(['a', 'b', 'c', 'd', 'e']),
      }),
    ).toEqual({ kind: ERailJumpStep.Reveal, revealKey: 'b' })
  })
})
