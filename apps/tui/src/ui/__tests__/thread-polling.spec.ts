import { describe, expect, it } from 'bun:test'

import { ERepoTracking } from '@dltech/atlas-core'

import { theme } from '../theme'
import {
  actionIndexAfter,
  chipsByThread,
  emptyRepoTracking,
  pollingNoticeOf,
  repoTrackingOf,
  threadChipsOf,
} from '../thread-polling'

const ENTRIES = [
  {
    repoFullName: 'hannibalai/lotus-maintainer',
    tracking: ERepoTracking.Polled,
    installUrl: 'https://github.com/apps/atlas/installations/new',
  },
  { repoFullName: 'acme/atlas', tracking: ERepoTracking.App },
  { repoFullName: 'acme/wired', tracking: ERepoTracking.User },
]

describe('what a repo tracking answer says', () => {
  it('reads a repo as polled only when the API said so', () => {
    const tracking = repoTrackingOf(ENTRIES)

    expect(tracking.isPolled('HannibalAI/Lotus-Maintainer')).toBe(true)
    expect(tracking.isPolled('acme/atlas')).toBe(false)
    expect(tracking.isPolled('acme/wired')).toBe(false)
  })

  it('knows nothing about a repo it never asked about', () => {
    const tracking = repoTrackingOf(ENTRIES)

    expect(tracking.isPolled('acme/unknown')).toBe(false)
    expect(tracking.installUrlOf('acme/unknown')).toBeUndefined()
    expect(emptyRepoTracking.isPolled('hannibalai/lotus-maintainer')).toBe(false)
  })

  it('offers the install only where the API still offers it', () => {
    const tracking = repoTrackingOf(ENTRIES)

    expect(tracking.installUrlOf('hannibalai/lotus-maintainer')).toBe(
      'https://github.com/apps/atlas/installations/new',
    )
    expect(tracking.installUrlOf('acme/atlas')).toBeUndefined()
  })
})

describe('the notice a project earns', () => {
  it('names the first repo of the project that still offers an install', () => {
    const tracking = repoTrackingOf(ENTRIES)
    const notice = pollingNoticeOf({
      repos: ['acme/atlas', 'hannibalai/lotus-maintainer', 'acme/wired'],
      tracking,
    })

    expect(notice).toEqual({
      repoFullName: 'hannibalai/lotus-maintainer',
      installUrl: 'https://github.com/apps/atlas/installations/new',
    })
  })

  it('says nothing for a project every covered repo backs', () => {
    const tracking = repoTrackingOf(ENTRIES)

    expect(pollingNoticeOf({ repos: ['acme/atlas', 'acme/wired'], tracking })).toBeUndefined()
    expect(pollingNoticeOf({ repos: [], tracking })).toBeUndefined()
  })

  it('says nothing while the answer has not landed', () => {
    expect(
      pollingNoticeOf({ repos: ['hannibalai/lotus-maintainer'], tracking: emptyRepoTracking }),
    ).toBeUndefined()
  })
})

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
    const tracking = repoTrackingOf(ENTRIES)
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
})

describe('picking one of the notice actions', () => {
  it('stays inside the two actions', () => {
    expect(actionIndexAfter({ index: 0, count: 2, delta: -1 })).toBe(0)
    expect(actionIndexAfter({ index: 0, count: 2, delta: 1 })).toBe(1)
    expect(actionIndexAfter({ index: 1, count: 2, delta: 1 })).toBe(1)
  })
})
