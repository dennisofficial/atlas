import { emptyRepoTrackingIndex, ERepoTracking, repoTrackingIndexOf } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import type { PullRequestEntry } from '../pull-request-entry'
import { withPolledCoverage } from '../repo-tracking'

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
