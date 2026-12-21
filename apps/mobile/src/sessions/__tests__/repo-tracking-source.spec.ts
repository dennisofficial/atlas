import { ERepoTracking } from '@dltech/atlas-core'
import { beforeEach, describe, expect, it } from 'bun:test'

import {
  dismissAppInstallNotice,
  fetchRepoTracking,
  identifyRepoTracker,
  loadRepoTracking,
  refreshRepoTracking,
  repoTrackingSnapshot,
  repoSpanOf,
  resetRepoTracking,
  subscribeRepoTracking,
  type RepoTrackingApi,
} from '../repo-tracking-source'

const INSTALL_URL = 'https://github.com/apps/atlas/installations/new'

const trackingApi = () => {
  const queried: string[][] = []
  const dismissed: string[] = []
  const fail: { dismiss: boolean } = { dismiss: false }
  const polled: string[] = []
  const api: RepoTrackingApi = {
    github: {
      repoTracking: {
        query: async ({ repos }) => {
          queried.push(repos)
          return {
            repos: repos.map((repo) =>
              dismissed.includes(repo)
                ? { repoFullName: repo, tracking: ERepoTracking.Polled }
                : { repoFullName: repo, tracking: ERepoTracking.Polled, installUrl: INSTALL_URL },
            ),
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
  return { api, queried, dismissed, fail, polled }
}

const entriesOf = (span: string): readonly { repoFullName: string; installUrl?: string }[] =>
  repoTrackingSnapshot().spans[span] ?? []

const installUrlIn = (args: { span: string; repo: string }): string | undefined =>
  entriesOf(args.span).find((entry) => entry.repoFullName === args.repo)?.installUrl

beforeEach(() => {
  resetRepoTracking()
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
    expect(entries).toEqual([
      { repoFullName: 'owner/repo', tracking: ERepoTracking.Polled, installUrl: INSTALL_URL },
    ])
  })

  it('asks nothing when there are no repos', async () => {
    const { api, queried } = trackingApi()
    expect(await fetchRepoTracking({ api, repos: [] })).toEqual([])
    expect(queried).toEqual([])
  })
})

describe('loadRepoTracking', () => {
  it('publishes the coverage of the span to its subscribers', async () => {
    const { api } = trackingApi()
    let published = 0
    const unsubscribe = subscribeRepoTracking(() => {
      published += 1
    })
    await loadRepoTracking({ api, repos: ['owner/repo'] })
    unsubscribe()
    expect(published).toBeGreaterThan(0)
    expect(entriesOf('owner/repo').map((entry) => entry.repoFullName)).toEqual(['owner/repo'])
  })

  it('asks once while an identical request is in flight', async () => {
    const { api, queried } = trackingApi()
    const first = loadRepoTracking({ api, repos: ['owner/repo'] })
    const second = loadRepoTracking({ api, repos: ['https://github.com/Owner/Repo'] })
    await Promise.all([first, second])
    expect(queried).toEqual([['owner/repo']])
  })

  it('asks again once an earlier identical request has landed', async () => {
    const { api, queried } = trackingApi()
    await loadRepoTracking({ api, repos: ['owner/repo'] })
    await loadRepoTracking({ api, repos: ['owner/repo'] })
    expect(queried).toHaveLength(2)
  })
})

describe('refreshRepoTracking', () => {
  it('asks again about every span it has cached', async () => {
    const { api, queried } = trackingApi()
    await loadRepoTracking({ api, repos: ['owner/repo'] })
    await loadRepoTracking({ api, repos: ['owner/other'] })
    await refreshRepoTracking({ api })
    expect(queried).toEqual([['owner/repo'], ['owner/other'], ['owner/repo'], ['owner/other']])
  })
})

describe('identifyRepoTracker', () => {
  it('drops the coverage of the previous identity', async () => {
    const { api } = trackingApi()
    identifyRepoTracker('user-a')
    await loadRepoTracking({ api, repos: ['owner/repo'] })
    identifyRepoTracker('user-b')
    expect(entriesOf('owner/repo')).toEqual([])
  })

  it('does not write an answer requested for the previous identity', async () => {
    const { api } = trackingApi()
    identifyRepoTracker('user-a')
    const pending = loadRepoTracking({ api, repos: ['owner/repo'] })
    identifyRepoTracker('user-b')
    await pending
    expect(entriesOf('owner/repo')).toEqual([])
  })
})

describe('dismissAppInstallNotice', () => {
  it('hides the install URL of that repo in every cached span at once', async () => {
    const { api } = trackingApi()
    await loadRepoTracking({ api, repos: ['owner/repo', 'owner/other'] })
    await loadRepoTracking({ api, repos: ['owner/repo'] })
    let hiddenAtOnce = false

    const dismissing = dismissAppInstallNotice({
      api,
      repoFullName: 'https://github.com/Owner/Repo',
    })
    hiddenAtOnce =
      installUrlIn({ span: 'owner/other,owner/repo', repo: 'owner/repo' }) === undefined &&
      installUrlIn({ span: 'owner/repo', repo: 'owner/repo' }) === undefined
    await dismissing
    expect(hiddenAtOnce).toBe(true)
  })

  it('writes the dismissal for the normalised repo and keeps the refetched answer', async () => {
    const { api, dismissed, queried } = trackingApi()
    await loadRepoTracking({ api, repos: ['owner/repo'] })
    await dismissAppInstallNotice({ api, repoFullName: 'https://github.com/Owner/Repo' })
    expect(dismissed).toEqual(['owner/repo'])
    expect(queried).toHaveLength(2)
    expect(entriesOf('owner/repo')[0]?.installUrl).toBeUndefined()
  })

  it('keeps the install URL of a repo whose dismissal failed, and only that repo', async () => {
    const { api, fail } = trackingApi()
    await loadRepoTracking({ api, repos: ['owner/repo', 'owner/other'] })
    fail.dismiss = true
    await expect(dismissAppInstallNotice({ api, repoFullName: 'owner/repo' })).rejects.toThrow(
      'offline',
    )
    expect(entriesOf('owner/other,owner/repo').map((entry) => entry.installUrl)).toEqual([
      INSTALL_URL,
      INSTALL_URL,
    ])
  })

  it('leaves a repo the user did not dismiss untouched', async () => {
    const { api } = trackingApi()
    await loadRepoTracking({ api, repos: ['owner/repo', 'owner/other'] })
    await dismissAppInstallNotice({ api, repoFullName: 'owner/repo' })
    expect(installUrlIn({ span: 'owner/other,owner/repo', repo: 'owner/other' })).toBe(INSTALL_URL)
    expect(installUrlIn({ span: 'owner/other,owner/repo', repo: 'owner/repo' })).toBeUndefined()
  })
})
