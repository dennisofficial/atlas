import { describe, expect, it } from 'bun:test'

import { EAuthor, EEntryKind } from '@dltech/atlas-client/transcript'

import { MAIN_THREAD, recordOf } from '../../core/__tests__/fixture'
import { goalEntries, goalEntriesAt } from '../entries'

const rowsOf = (events: Parameters<typeof goalEntriesAt>[0]['events']) => [
  ...goalEntriesAt({ events }).values(),
]

describe('the goal entry fold', () => {
  it('draws no row for the event that records the goal', () => {
    expect(rowsOf([recordOf({ type: 'goal-set', goalId: 'goal-1', text: 'ship it' })])).toEqual([])
  })

  it('draws the shown goal as a notice', () => {
    const event = recordOf({ type: 'goal-shown', goalId: 'goal-1', text: 'ship goal mode' })

    expect(rowsOf([event])).toEqual([
      {
        kind: EEntryKind.SystemNotice,
        author: EAuthor.Model,
        key: event.id,
        text: 'goal',
        content: 'ship goal mode',
      },
    ])
  })

  it('draws the completed goal as a notice with the summary', () => {
    const event = recordOf({
      type: 'goal-completed',
      goalId: 'goal-1',
      summary: 'shipped goal mode',
    })

    expect(rowsOf([event])).toEqual([
      {
        kind: EEntryKind.SystemNotice,
        author: EAuthor.Model,
        key: event.id,
        text: 'goal completed',
        content: 'shipped goal mode',
      },
    ])
  })

  it('draws the cleared goal as a notice', () => {
    const event = recordOf({ type: 'goal-cleared', goalId: 'goal-1' })

    expect(rowsOf([event])).toMatchObject([{ key: event.id, text: 'goal cleared' }])
  })

  it('keys every row by the event that opened it', () => {
    const shown = recordOf({ type: 'goal-shown', goalId: 'goal-1', text: 'ship it' }, MAIN_THREAD)
    const folded = goalEntries([
      recordOf({ type: 'goal-set', goalId: 'goal-1', text: 'ship it' }),
      shown,
      recordOf({ type: 'goal-cleared', goalId: 'goal-1' }),
    ])

    expect([...folded.keys()]).toHaveLength(2)
    expect(folded.has(shown.id)).toBe(true)
  })
})
