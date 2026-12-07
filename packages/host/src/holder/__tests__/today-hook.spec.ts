import { describe, expect, it } from 'bun:test'

import { EPinnedKey, EPinnedSlot, toThreadId } from '@dltech/atlas-core'

import { todayLineOf } from '../local-day'
import { todayHook } from '../today-hook'

const turn = { threadId: toThreadId('thread'), projectDirectory: '/w' }

describe('the today hook', () => {
  it('records the local date as a pinned environment block', async () => {
    const at = new Date(2026, 11, 6, 9, 30)
    const outcome = await todayHook({ now: () => at }).run(turn)

    expect(outcome.drafts).toEqual([
      {
        type: 'context-loaded',
        slot: EPinnedSlot.Environment,
        key: EPinnedKey.Today,
        content: 'Today is Sunday, 2026-12-06.',
      },
    ])
  })

  it('records the same line all day, so the log dedupes it until midnight', async () => {
    const morning = await todayHook({ now: () => new Date(2026, 11, 6, 0, 1) }).run(turn)
    const night = await todayHook({ now: () => new Date(2026, 11, 6, 23, 59) }).run(turn)

    expect(night).toEqual(morning)
  })

  it('says nothing for an unreadable instant', () => {
    expect(todayLineOf('not a date')).toBe('')
  })
})
