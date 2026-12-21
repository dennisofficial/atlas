import { describe, expect, it } from 'bun:test'

import { ERepoTracking } from '../repo-vocabulary'
import {
  emptyRepoTrackingIndex,
  pollingNoticeOf,
  repoIdentityOf,
  repoTrackingIndexOf,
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

describe('repoIdentityOf', () => {
  it('reads owner and name from every spelling of a GitHub repo', () => {
    for (const repo of [
      'Owner/Atlas',
      'github.com/owner/atlas',
      'git@github.com:owner/atlas.git',
      'https://github.com/owner/atlas/',
      'ssh://git@github.com/owner/atlas.git',
    ]) {
      expect(repoIdentityOf(repo)).toBe('owner/atlas')
    }
  })

  it('rejects another host and anything that is not a repo', () => {
    expect(repoIdentityOf('https://gitlab.com/owner/atlas')).toBeUndefined()
    expect(repoIdentityOf('atlas')).toBeUndefined()
  })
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

  it('answers nothing for no repos', () => {
    expect(pollingNoticeOf({ repos: [], tracking: repoTrackingIndexOf([POLLED]) })).toBeUndefined()
  })
})
