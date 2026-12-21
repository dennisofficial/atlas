import { ERepoTracking } from '@dltech/atlas-core'
import { beforeEach, describe, expect, it } from 'bun:test'

import {
  dismissAppInstallNotice,
  fetchRepoTracking,
  repoSpanOf,
  resetDismissedPollingNoticesForTests,
  type RepoTrackingApi,
  withoutDismissed,
} from '../repo-tracking-source'

const INSTALL_URL = 'https://github.com/apps/atlas/installations/new'

const trackingApi = () => {
  const queried: string[][] = []
  const dismissed: string[] = []
  const fail: { dismiss: boolean } = { dismiss: false }
  const api: RepoTrackingApi = {
    github: {
      repoTracking: {
        query: async ({ repos }) => {
          queried.push(repos)
          return {
            repos: repos.map((repo) => ({ repoFullName: repo, tracking: ERepoTracking.Polled })),
          }
        },
      },
      dismissAppInstallNotice: {
        mutate: async ({ repoFullName }) => {
          if (fail.dismiss) throw new Error('offline')
          dismissed.push(repoFullName)
        },
      },
    },
  }
  return { api, queried, dismissed, fail }
}

beforeEach(() => {
  resetDismissedPollingNoticesForTests()
})

describe('repoSpanOf', () => {
  it('normalises, dedupes and sorts every GitHub spelling of a repo', () => {
    expect(
      repoSpanOf([
        'github.com/Owner/Repo',
        'https://github.com/owner/repo.git',
        'git@github.com:owner/other.git',
        'not-a-repo',
        'OWNER/repo',
      ]),
    ).toEqual(['owner/other', 'owner/repo'])
  })
})

describe('fetchRepoTracking', () => {
  it('asks the API for the coverage of the given repos', async () => {
    const { api, queried } = trackingApi()
    const entries = await fetchRepoTracking({ api, repos: ['owner/repo'] })
    expect(queried).toEqual([['owner/repo']])
    expect(entries).toEqual([{ repoFullName: 'owner/repo', tracking: ERepoTracking.Polled }])
  })

  it('asks nothing when there are no repos', async () => {
    const { api, queried } = trackingApi()
    expect(await fetchRepoTracking({ api, repos: [] })).toEqual([])
    expect(queried).toEqual([])
  })
})

describe('dismissAppInstallNotice', () => {
  it('writes the dismissal for the normalised repo and hides its install URL', async () => {
    const { api, dismissed } = trackingApi()
    const entries = [
      { repoFullName: 'owner/repo', tracking: ERepoTracking.Polled, installUrl: INSTALL_URL },
    ]
    await dismissAppInstallNotice({ api, repoFullName: 'https://github.com/Owner/Repo' })
    expect(dismissed).toEqual(['owner/repo'])
    expect(withoutDismissed(entries)).toEqual([
      { repoFullName: 'owner/repo', tracking: ERepoTracking.Polled, installUrl: undefined },
    ])
  })

  it('keeps the install URL when the dismissal fails', async () => {
    const { api, fail } = trackingApi()
    fail.dismiss = true
    const entries = [
      { repoFullName: 'owner/repo', tracking: ERepoTracking.Polled, installUrl: INSTALL_URL },
    ]
    await expect(dismissAppInstallNotice({ api, repoFullName: 'owner/repo' })).rejects.toThrow(
      'offline',
    )
    expect(withoutDismissed(entries)).toEqual(entries)
  })

  it('leaves a repo the user did not dismiss untouched', async () => {
    const { api } = trackingApi()
    const entries = [
      { repoFullName: 'owner/repo', tracking: ERepoTracking.Polled, installUrl: INSTALL_URL },
      { repoFullName: 'owner/other', tracking: ERepoTracking.Polled, installUrl: INSTALL_URL },
    ]
    await dismissAppInstallNotice({ api, repoFullName: 'owner/repo' })
    expect(withoutDismissed(entries)[1]).toEqual(entries[1])
  })
})
