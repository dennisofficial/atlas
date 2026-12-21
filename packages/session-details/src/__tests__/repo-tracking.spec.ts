import { ERepoTracking } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import type { PullRequestEntry } from '../pull-request-entry'
import {
  emptyRepoTrackingIndex,
  pollingNoticeOf,
  repoTrackingIndexOf,
  withPolledCoverage,
} from '../repo-tracking'

const POLLED = {
  repoFullName: 'HannibalAI/lotus-maintainer',
  tracking: ERepoTracking.Polled,
  installUrl: 'https://github.com/apps/atlas-by-dl/installations/new',
}

const DISMISSED = {
  repoFullName: 'HannibalAI/lotus-marketing',
  tracking: ERepoTracking.Polled,
}

const APP = { repoFullName: 'trycompai/comp-v2', tracking: ERepoTracking.App }

const entryOf = (repo: string): PullRequestEntry => ({
  repo,
  number: 63,
  url: 'https://github.com/x/y/pull/63',
  branch: 'main',
  state: 'open',
  checksRunning: 0,
  checksPassed: 1,
  checksFailed: 0,
  checksExpected: undefined,
  checksState: undefined,
  mergeable: true,
  current: true,
  via: undefined,
})

describe('repoTrackingIndexOf', () => {
  it('matches repos by owner/repo, github.com prefix, url and case', () => {
    const index = repoTrackingIndexOf([POLLED])
    expect(index.isPolled('hannibalai/lotus-maintainer')).toBe(true)
    expect(index.isPolled('github.com/HannibalAI/lotus-maintainer')).toBe(true)
    expect(index.isPolled('https://github.com/HannibalAI/lotus-maintainer.git')).toBe(true)
  })

  it('answers nothing for a repo outside the map', () => {
    const index = repoTrackingIndexOf([APP])
    expect(index.coverageOf('trycompai/other')).toBeUndefined()
    expect(index.isPolled('trycompai/comp-v2')).toBe(false)
    expect(index.installUrlOf('trycompai/comp-v2')).toBeUndefined()
  })

  it('keeps coverage but no install url for a dismissed repo', () => {
    const index = repoTrackingIndexOf([DISMISSED])
    expect(index.isPolled('HannibalAI/lotus-marketing')).toBe(true)
    expect(index.installUrlOf('HannibalAI/lotus-marketing')).toBeUndefined()
  })
})

describe('pollingNoticeOf', () => {
  it('picks the first repo that still offers the app install', () => {
    const index = repoTrackingIndexOf([DISMISSED, POLLED, APP])
    expect(
      pollingNoticeOf({
        repos: ['HannibalAI/lotus-marketing', 'HannibalAI/lotus-maintainer', 'trycompai/comp-v2'],
        tracking: index,
      }),
    ).toEqual({
      repoFullName: 'hannibalai/lotus-maintainer',
      installUrl: 'https://github.com/apps/atlas-by-dl/installations/new',
    })
  })

  it('answers nothing when every polled repo is dismissed', () => {
    const index = repoTrackingIndexOf([DISMISSED])
    expect(
      pollingNoticeOf({ repos: ['HannibalAI/lotus-marketing'], tracking: index }),
    ).toBeUndefined()
    expect(pollingNoticeOf({ repos: ['a/b'], tracking: emptyRepoTrackingIndex })).toBeUndefined()
  })
})

describe('withPolledCoverage', () => {
  it('stamps coverage onto each entry and keeps dismissed repos polled', () => {
    const index = repoTrackingIndexOf([POLLED, DISMISSED, APP])
    const entries = withPolledCoverage({
      entries: [
        entryOf('https://github.com/HannibalAI/lotus-maintainer'),
        entryOf('HannibalAI/lotus-marketing'),
        entryOf('trycompai/comp-v2'),
      ],
      tracking: index,
    })
    expect(entries.map((entry) => entry.polled)).toEqual([true, true, false])
  })

  it('leaves an entry untouched when its coverage already matches', () => {
    const entry = { ...entryOf('trycompai/comp-v2'), polled: false }
    const entries = withPolledCoverage({
      entries: [entry],
      tracking: emptyRepoTrackingIndex,
    })
    expect(entries[0]).toBe(entry)
  })
})
