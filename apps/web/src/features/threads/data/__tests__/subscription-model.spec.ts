import { describe, expect, it } from 'bun:test'

import {
  ESubscriptionActorWire,
  ESubscriptionStatusWire,
  PULL_REQUEST_SUBSCRIPTION_PROVIDER,
  type SubscriptionWire,
  type WireThread,
} from '@dltech/atlas-wire/web'

import {
  detailOf,
  pullRequestBellOf,
  pullRequestBellsOf,
  pullRequestTargetOf,
  pullRequestTargetOfEntry,
  subscriptionForPullRequest,
} from '../subscription-model'

import type { PullRequestEntry } from '@dltech/atlas-session-details'

const row = (over: Partial<SubscriptionWire> = {}): SubscriptionWire => ({
  id: 'sub_1',
  provider: PULL_REQUEST_SUBSCRIPTION_PROVIDER,
  target: { repo: 'github.com/o/r', number: 4 },
  label: 'o/r#4',
  threadId: 'thr_1' as SubscriptionWire['threadId'],
  createdBy: ESubscriptionActorWire.Agent,
  status: ESubscriptionStatusWire.Active,
  createdAt: '2026-10-28T00:00:00.000Z',
  held: 0,
  ...over,
})

const threadWith = (pullRequests: NonNullable<WireThread['pullRequests']>): WireThread =>
  ({ id: 't', pullRequests }) as WireThread

describe('pullRequestTargetOf', () => {
  it('builds the owner/repo#n input from the linked pull request', () => {
    const thread = threadWith([
      {
        number: 4,
        url: 'https://github.com/o/r/pull/4',
        repo: 'github.com/o/r',
        branch: 'b',
      },
    ])
    expect(pullRequestTargetOf(thread)).toEqual({
      repo: 'github.com/o/r',
      number: 4,
      input: 'o/r#4',
    })
  })

  it('targets the open pull request on the current branch over a merged one', () => {
    const thread = {
      id: 't',
      worktree: { path: '/w', branch: 'b2' },
      pullRequests: [
        {
          number: 1467,
          url: 'u1',
          repo: 'github.com/o/r',
          branch: 'b1',
          state: 'merged',
        },
        {
          number: 1469,
          url: 'u2',
          repo: 'github.com/o/r',
          branch: 'b2',
          state: 'open',
        },
      ],
    } as WireThread
    expect(pullRequestTargetOf(thread)?.number).toBe(1469)
  })

  it('has no target without a linked pull request', () => {
    expect(pullRequestTargetOf(threadWith([]))).toBeUndefined()
    expect(pullRequestTargetOf(undefined)).toBeUndefined()
  })
})

describe('subscriptionForPullRequest', () => {
  const target = { repo: 'github.com/o/r', number: 4, input: 'o/r#4' }

  it('finds the subscription on that pull request only', () => {
    expect(subscriptionForPullRequest({ subscriptions: [row()], target })?.id).toBe('sub_1')
    expect(
      subscriptionForPullRequest({
        subscriptions: [row({ target: { repo: 'github.com/o/r', number: 5 } })],
        target,
      }),
    ).toBeUndefined()
    expect(
      subscriptionForPullRequest({
        subscriptions: [row({ provider: 'other' })],
        target,
      }),
    ).toBeUndefined()
  })
})

describe('session-wide matching', () => {
  const target = { repo: 'github.com/o/r', number: 4, input: 'o/r#4' }

  it('matches the repository case-insensitively', () => {
    const subscriptions = [row({ target: { repo: 'github.com/O/R', number: 4 } })]

    expect(subscriptionForPullRequest({ subscriptions, target })?.id).toBe('sub_1')
  })

  it('matches a subscription held by another thread of the session', () => {
    const subscriptions = [row({ threadId: 'thr_other' as SubscriptionWire['threadId'] })]

    expect(subscriptionForPullRequest({ subscriptions, target })?.id).toBe('sub_1')
  })

  it('lowercases the target built from a linked pull request', () => {
    const thread = threadWith([
      {
        number: 4,
        url: 'https://github.com/O/R/pull/4',
        repo: 'github.com/O/R',
        branch: 'b',
      },
    ])

    expect(pullRequestTargetOf(thread)?.repo).toBe('github.com/o/r')
  })
})

describe('pullRequestBellOf', () => {
  const target = { repo: 'github.com/o/r', number: 4, input: 'o/r#4' }

  it('is absent without a target', () => {
    expect(
      pullRequestBellOf({
        target: undefined,
        subscriptions: [],
        busy: new Set(),
      }),
    ).toBeUndefined()
  })

  it('watches only while the subscription is active', () => {
    const base = { target, busy: new Set<string>() }
    expect(pullRequestBellOf({ ...base, subscriptions: [] })?.watching).toBe(false)
    expect(pullRequestBellOf({ ...base, subscriptions: [row()] })?.watching).toBe(true)
    expect(
      pullRequestBellOf({
        ...base,
        subscriptions: [row({ status: ESubscriptionStatusWire.Paused })],
      })?.watching,
    ).toBe(false)
  })

  it('is busy while its input or subscription id is in flight', () => {
    expect(pullRequestBellOf({ target, subscriptions: [], busy: new Set(['o/r#4']) })?.busy).toBe(
      true,
    )
    expect(
      pullRequestBellOf({
        target,
        subscriptions: [row()],
        busy: new Set(['sub_1']),
      })?.busy,
    ).toBe(true)
  })
})

describe('detailOf', () => {
  it('joins provider, creator and held count', () => {
    const subscription = row({ held: 2, createdBy: ESubscriptionActorWire.Operator })
    expect(detailOf(subscription)).toBe('Pull request, You, 2 held')
  })
})

const entryOf = (number: number): PullRequestEntry => ({
  repo: 'github.com/O/R',
  number,
  url: `u${number}`,
  branch: `b${number}`,
  state: 'open',
  checksRunning: undefined,
  checksPassed: undefined,
  checksFailed: undefined,
  mergeable: undefined,
  current: false,
})

describe('pullRequestTargetOfEntry', () => {
  it('lowercases the repo and builds the input', () => {
    expect(pullRequestTargetOfEntry(entryOf(4))).toEqual({
      repo: 'github.com/o/r',
      number: 4,
      input: 'o/r#4',
    })
  })

  it('adds the github.com/ host to a bare owner/repo', () => {
    expect(pullRequestTargetOfEntry({ ...entryOf(4), repo: 'O/R' })).toEqual({
      repo: 'github.com/o/r',
      number: 4,
      input: 'o/r#4',
    })
  })
})

describe('pullRequestBellsOf', () => {
  it('keys a bell per entry and watches only the subscribed one', () => {
    const bells = pullRequestBellsOf({
      entries: [entryOf(4), entryOf(5)],
      subscriptions: [row()],
      busy: new Set(),
    })
    expect(Object.keys(bells)).toEqual(['o/r#4', 'o/r#5'])
    expect(bells['o/r#4']?.watching).toBe(true)
    expect(bells['o/r#5']?.watching).toBe(false)
  })
})
