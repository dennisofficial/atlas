import { describe, expect, it } from 'bun:test'
import { ESubscriptionActor } from '@dltech/atlas-core'

import { bellCommandOf, subscriptionOf } from '../pull-request-bell-model'
import type { PullRequestEntry } from '../pull-request-entry'
import type { SubscriptionRow } from '../subscription-rows'

const entry = { repo: 'owner/atlas', number: 7 } as PullRequestEntry

const row = (number: number): SubscriptionRow => ({
  id: `sub_${number}`,
  createdBy: ESubscriptionActor.Agent,
  target: { repo: 'github.com/owner/atlas', number },
  presentation: { icon: 'git-pull-request', tone: 'open', title: `#${number}`, meta: [] } as never,
})

describe('subscriptionOf', () => {
  it('finds the subscription that watches the pull request', () => {
    expect(subscriptionOf({ entry, rows: [row(3), row(7)] })?.id).toBe('sub_7')
    expect(subscriptionOf({ entry, rows: [row(3)] })).toBeUndefined()
  })
})

describe('bellCommandOf', () => {
  it('subscribes when nothing watches and unsubscribes when something does', () => {
    expect(bellCommandOf({ entry, subscription: undefined })).toEqual({
      name: 'subscribe',
      provider: 'github.pull-request',
      target: 'owner/atlas#7',
    })
    expect(bellCommandOf({ entry, subscription: row(7) })).toEqual({
      name: 'unsubscribe',
      subscriptionId: 'sub_7',
    })
  })
})
