import { describe, expect, it } from 'bun:test'
import { ESubscriptionActor } from '@dltech/atlas-core'
import {
  subscriptionRowsOf,
  type PullRequestEntry,
  type SubscriptionRow,
} from '@dltech/atlas-session-details'

import { pullRequestRowViewOf } from '../pull-requests-model'

const entry = (overrides: Partial<PullRequestEntry> = {}): PullRequestEntry => ({
  repo: 'owner/atlas',
  number: 7,
  url: 'https://github.com/owner/atlas/pull/7',
  branch: 'feature',
  state: 'open',
  title: 'Add details card',
  checksRunning: 1,
  checksPassed: 2,
  checksFailed: 0,
  checksExpected: 0,
  checksState: undefined,
  mergeable: true,
  current: true,
  via: undefined,
  ...overrides,
})

const watchingRows = (pullRequest: PullRequestEntry): readonly SubscriptionRow[] =>
  subscriptionRowsOf({
    subscriptions: [
      {
        id: 'sub_7',
        threadId: 'thr_1',
        provider: 'github.pull-request',
        target: { repo: `github.com/${pullRequest.repo}`, number: pullRequest.number },
        label: '',
        events: [],
        createdBy: ESubscriptionActor.Agent,
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    ],
    pullRequests: [pullRequest],
  })

describe('pullRequestRowViewOf', () => {
  it('shows the title with the repository and number as meta', () => {
    const view = pullRequestRowViewOf({
      entry: entry(),
      checkoutBranch: 'feature',
      subscriptionRows: [],
    })
    expect(view.title).toBe('Add details card')
    expect(view.meta).toBe('owner/atlas#7')
    expect(view.url).toBe('https://github.com/owner/atlas/pull/7')
  })

  it('falls back to the number when the pull request has no title', () => {
    const view = pullRequestRowViewOf({
      entry: entry({ title: undefined }),
      checkoutBranch: 'feature',
      subscriptionRows: [],
    })
    expect(view.title).toBe('#7')
    expect(view.meta).toBe('owner/atlas')
  })

  it('names a branch other than the checkout and the session that linked it', () => {
    const view = pullRequestRowViewOf({
      entry: entry({ branch: 'other', via: { threadId: 't', title: 'Sibling' } }),
      checkoutBranch: 'feature',
      subscriptionRows: [],
    })
    expect(view.meta).toBe('owner/atlas#7, other, via Sibling')
  })

  it('offers a subscribe bell until a subscription watches the pull request', () => {
    const pullRequest = entry()
    const unwatched = pullRequestRowViewOf({
      entry: pullRequest,
      checkoutBranch: 'feature',
      subscriptionRows: [],
    })
    expect(unwatched.watching).toBe(false)
    expect(unwatched.bell).toEqual({
      name: 'subscribe',
      provider: 'github.pull-request',
      target: 'owner/atlas#7',
    })
    expect(unwatched.bellLabel).toBe('Subscribe to #7')

    const watched = pullRequestRowViewOf({
      entry: pullRequest,
      checkoutBranch: 'feature',
      subscriptionRows: watchingRows(pullRequest),
    })
    expect(watched.watching).toBe(true)
    expect(watched.bell).toEqual({ name: 'unsubscribe', subscriptionId: 'sub_7' })
    expect(watched.bellLabel).toBe('Unsubscribe from #7')
  })

  it('shows the polled word in the meta line when coverage says the repository polls', () => {
    const view = pullRequestRowViewOf({
      entry: entry({ polled: true }),
      checkoutBranch: 'feature',
      subscriptionRows: [],
    })
    expect(view.meta).toBe('owner/atlas#7, polled')
  })

  it('hides checks once the pull request is settled', () => {
    const open = pullRequestRowViewOf({
      entry: entry(),
      checkoutBranch: 'feature',
      subscriptionRows: [],
    })
    const merged = pullRequestRowViewOf({
      entry: entry({ state: 'merged' }),
      checkoutBranch: 'feature',
      subscriptionRows: [],
    })
    expect(open.display.settled).toBe(false)
    expect(merged.display.settled).toBe(true)
  })
})
