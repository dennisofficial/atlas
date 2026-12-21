import { describe, expect, it } from 'bun:test'

import { emptyRepoTrackingIndex, ERepoTracking, repoTrackingIndexOf } from '@dltech/atlas-core'

import { theme } from '../theme'
import { actionIndexAfter, chipsByThread, threadChipsOf } from '../thread-polling'

const ENTRIES = [
  {
    repoFullName: 'hannibalai/lotus-maintainer',
    tracking: ERepoTracking.Polled,
    installUrl: 'https://github.com/apps/atlas/installations/new',
  },
  { repoFullName: 'acme/atlas', tracking: ERepoTracking.App },
  { repoFullName: 'acme/wired', tracking: ERepoTracking.User },
]

describe('the chips a pull request line carries', () => {
  it('reads the number and the checks that finished', () => {
    const chips = threadChipsOf({
      pullRequest: {
        repo: 'hannibalai/lotus-maintainer',
        number: 63,
        checks: { running: 0, passed: 1, failed: 0 },
      },
      polled: false,
    })

    expect(chips.map((chip) => chip.label)).toEqual(['#63  1✓'])
    expect(chips[0]?.ground).toBe(theme.ok)
  })

  it('counts a failure too, and gives it the failing ground', () => {
    const chips = threadChipsOf({
      pullRequest: {
        repo: 'acme/atlas',
        number: 7,
        checks: { running: 0, passed: 2, failed: 1 },
      },
      polled: false,
    })

    expect(chips.map((chip) => chip.label)).toEqual(['#7  2✓ 1✗'])
    expect(chips[0]?.ground).toBe(theme.error)
  })

  it('keeps the number alone when no check has finished', () => {
    const chips = threadChipsOf({
      pullRequest: { repo: 'acme/atlas', number: 7, checks: null },
      polled: false,
    })

    expect(chips.map((chip) => chip.label)).toEqual(['#7'])
    expect(chips[0]?.ground).toBe(theme.selectedBg)
  })

  it('tags a polled repo on the same line, after the number', () => {
    const chips = threadChipsOf({
      pullRequest: { repo: 'acme/atlas', number: 7, checks: null },
      polled: true,
    })

    expect(chips.map((chip) => chip.label)).toEqual(['#7', 'Polled'])
  })

  it('draws nothing for a conversation with no pull request', () => {
    expect(threadChipsOf({ pullRequest: undefined, polled: true })).toEqual([])
  })
})

describe('chips keyed by conversation', () => {
  it('stamps the polled tag from coverage, not from the row', () => {
    const tracking = repoTrackingIndexOf(ENTRIES)
    const chips = chipsByThread({
      rows: [
        {
          threadId: 'thread-a',
          pullRequest: { repo: 'hannibalai/lotus-maintainer', number: 63, checks: null },
        },
        { threadId: 'thread-b', pullRequest: { repo: 'acme/atlas', number: 8, checks: null } },
        { threadId: 'thread-c' },
      ],
      tracking,
    })

    expect(chips.get('thread-a')?.map((chip) => chip.label)).toEqual(['#63', 'Polled'])
    expect(chips.get('thread-b')?.map((chip) => chip.label)).toEqual(['#8'])
    expect(chips.has('thread-c')).toBe(false)
  })

  it('draws no polled tag while the answer has not landed', () => {
    const chips = chipsByThread({
      rows: [
        {
          threadId: 'thread-a',
          pullRequest: { repo: 'hannibalai/lotus-maintainer', number: 63, checks: null },
        },
      ],
      tracking: emptyRepoTrackingIndex,
    })

    expect(chips.get('thread-a')?.map((chip) => chip.label)).toEqual(['#63'])
  })
})

describe('picking one of the notice actions', () => {
  it('stays inside the two actions', () => {
    expect(actionIndexAfter({ index: 0, count: 2, delta: -1 })).toBe(0)
    expect(actionIndexAfter({ index: 0, count: 2, delta: 1 })).toBe(1)
    expect(actionIndexAfter({ index: 1, count: 2, delta: 1 })).toBe(1)
  })
})
