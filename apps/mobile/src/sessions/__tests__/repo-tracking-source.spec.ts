import { ERepoTracking, type RepoTrackingWireEntry } from '@dltech/atlas-core'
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

const gatedApi = () => {
  const queried: string[][] = []
  const dismissed: string[] = []
  const urls = new Map<string, string | undefined>()
  const pending: Array<() => void> = []
  const dismissalGate: Array<() => void> = []
  const state = { hold: false, failDismiss: false }
  let gated = false

  const entryOf = (repo: string): RepoTrackingWireEntry => {
    const installUrl = urls.has(repo) ? urls.get(repo) : INSTALL_URL
    return installUrl === undefined
      ? { repoFullName: repo, tracking: ERepoTracking.Polled }
      : { repoFullName: repo, tracking: ERepoTracking.Polled, installUrl }
  }

  const api: RepoTrackingApi = {
    github: {
      repoTracking: {
        query: async ({ repos }) => {
          queried.push([...repos])
          const answer = repos.map(entryOf)
          if (gated) await new Promise<void>((release) => pending.push(release))
          return { repos: answer }
        },
      },
      dismissAppInstallNotice: {
        mutate: async ({ repoFullName }) => {
          if (state.hold) await new Promise<void>((release) => dismissalGate.push(release))
          if (state.failDismiss) throw new Error('offline')
          dismissed.push(repoFullName)
          urls.set(repoFullName, undefined)
        },
      },
    },
  }

  const releaseQueries = async (): Promise<void> => {
    const waiting = pending.splice(0)
    for (const release of waiting) release()
    await Promise.resolve()
  }

  const releaseDismissal = async (): Promise<void> => {
    const waiting = dismissalGate.splice(0)
    for (const release of waiting) release()
    await Promise.resolve()
  }

  return {
    api,
    queried,
    dismissed,
    urls,
    state,
    gate: (on: boolean) => {
      gated = on
    },
    releaseQueries,
    releaseDismissal,
  }
}

const settle = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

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

  it('does not let a question asked before the dismissal introduce the notice', async () => {
    const kit = gatedApi()
    kit.gate(true)

    const first = loadRepoTracking({ api: kit.api, repos: ['owner/repo'] })
    await dismissAppInstallNotice({ api: kit.api, repoFullName: 'owner/repo' })
    await kit.releaseQueries()
    await first

    expect(installUrlIn({ span: 'owner/repo', repo: 'owner/repo' })).toBeUndefined()
  })

  it('asks a new question after the dismissal instead of joining the one in flight', async () => {
    const kit = gatedApi()
    await loadRepoTracking({ api: kit.api, repos: ['owner/repo'] })
    kit.gate(true)
    const refreshing = refreshRepoTracking({ api: kit.api })

    const dismissing = dismissAppInstallNotice({ api: kit.api, repoFullName: 'owner/repo' })

    await settle()
    expect(kit.queried).toHaveLength(3)
    await kit.releaseQueries()
    await Promise.all([refreshing, dismissing])
    expect(installUrlIn({ span: 'owner/repo', repo: 'owner/repo' })).toBeUndefined()
  })

  it('does not write the rollback of a dismissal into the next identity', async () => {
    const kit = gatedApi()
    identifyRepoTracker('user-a')
    await loadRepoTracking({ api: kit.api, repos: ['owner/repo'] })
    kit.state.hold = true
    kit.state.failDismiss = true

    const dismissing = dismissAppInstallNotice({ api: kit.api, repoFullName: 'owner/repo' })
    await Promise.resolve()
    identifyRepoTracker('user-b')
    kit.urls.set('owner/repo', undefined)
    await loadRepoTracking({ api: kit.api, repos: ['owner/repo'] })
    await kit.releaseDismissal()

    await expect(dismissing).rejects.toThrow('offline')
    expect(installUrlIn({ span: 'owner/repo', repo: 'owner/repo' })).toBeUndefined()
  })

  it('does not refetch the next identity for a dismissal of the previous one', async () => {
    const kit = gatedApi()
    identifyRepoTracker('user-a')
    await loadRepoTracking({ api: kit.api, repos: ['owner/repo'] })
    kit.state.hold = true

    const dismissing = dismissAppInstallNotice({ api: kit.api, repoFullName: 'owner/repo' })
    await Promise.resolve()
    identifyRepoTracker('user-b')
    await loadRepoTracking({ api: kit.api, repos: ['owner/repo'] })
    const asked = kit.queried.length
    await kit.releaseDismissal()
    await dismissing

    expect(kit.queried).toHaveLength(asked)
  })
})
