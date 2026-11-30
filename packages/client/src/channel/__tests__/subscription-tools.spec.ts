import { describe, expect, it } from 'bun:test'

import { toThreadId } from '@dltech/atlas-core'
import {
  ESubscriptionActorWire,
  ESubscriptionStatusWire,
  type SubscriptionsWire,
} from '@dltech/atlas-wire/web'

import { EClientRequest } from '../channel-wire'
import {
  listSubscriptions,
  setSubscriptionStatus,
  SUBSCRIPTIONS_TOO_OLD,
  subscribeTo,
  unsubscribeFrom,
} from '../subscription-tools'

import { fakeRequestChannel } from './fake-request-channel'

const THREAD = toThreadId('brn_cloud')

const set: SubscriptionsWire = {
  subscriptions: [
    {
      id: 'sub_1',
      provider: 'github.pull-request',
      target: { repo: 'github.com/o/r', number: 1 },
      label: 'o/r#1',
      threadId: THREAD,
      createdBy: ESubscriptionActorWire.Agent,
      status: ESubscriptionStatusWire.Active,
      createdAt: '2026-10-28T00:00:00.000Z',
      held: 0,
    },
  ],
  providers: [],
}

describe('the subscription channel', () => {
  it('lists over the wire and parses the reply', async () => {
    const fake = fakeRequestChannel()
    const listed = listSubscriptions({ channel: fake.channel })
    expect(fake.last().op).toBe(EClientRequest.ListSubscriptions)

    fake.last().answer(set)

    expect(await listed).toEqual(set)
  })

  it('reads an empty answer when the serve refuses the list', async () => {
    const fake = fakeRequestChannel()
    const listed = listSubscriptions({ channel: fake.channel })
    fake.last().refuse({ message: 'unknown op' })

    expect(await listed).toBeNull()
  })

  it('sends subscribe params and returns the parsed outcome', async () => {
    const fake = fakeRequestChannel()
    const done = subscribeTo({
      channel: fake.channel,
      threadId: THREAD,
      provider: 'github.pull-request',
      input: 'o/r#1',
    })
    expect(fake.last()).toMatchObject({
      op: EClientRequest.Subscribe,
      params: { threadId: THREAD, provider: 'github.pull-request', input: 'o/r#1' },
    })

    fake.last().answer({ ok: false, error: 'no such pull' })

    expect(await done).toEqual({ ok: false, error: 'no such pull' })
  })

  it('sends a status change and an unsubscribe', async () => {
    const fake = fakeRequestChannel()
    const paused = setSubscriptionStatus({
      channel: fake.channel,
      subscriptionId: 'sub_1',
      status: ESubscriptionStatusWire.Paused,
    })
    expect(fake.last()).toMatchObject({
      op: EClientRequest.SetSubscriptionStatus,
      params: { subscriptionId: 'sub_1', status: 'paused' },
    })
    fake.last().answer({ ok: true })
    expect(await paused).toEqual({ ok: true })

    const removed = unsubscribeFrom({ channel: fake.channel, subscriptionId: 'sub_1' })
    expect(fake.last()).toMatchObject({
      op: EClientRequest.Unsubscribe,
      params: { subscriptionId: 'sub_1' },
    })
    fake.last().answer({ ok: true })
    expect(await removed).toEqual({ ok: true })
  })

  it('answers a refused mutation with the too-old error instead of throwing', async () => {
    const fake = fakeRequestChannel()
    const done = unsubscribeFrom({ channel: fake.channel, subscriptionId: 'sub_1' })
    fake.last().refuse({ message: 'unknown op' })

    expect(await done).toEqual({ ok: false, error: SUBSCRIPTIONS_TOO_OLD })
  })
})
