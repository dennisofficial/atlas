import { describe, expect, it } from 'bun:test'
import { ESubscriptionActor } from '@dltech/atlas-core'

import { actorLabelOf, subscriptionMetaOf, subscriptionTitleOf } from '../subscription-row-model'
import type { SubscriptionRow } from '../subscription-rows'

describe('actorLabelOf', () => {
  it('names who created the subscription', () => {
    expect(actorLabelOf(ESubscriptionActor.Operator)).toBe('You')
    expect(actorLabelOf(ESubscriptionActor.Clock)).toBe('Timer')
  })
})

describe('subscriptionMetaOf', () => {
  it('joins the meta parts and the actor, dropping empty parts', () => {
    const row = {
      id: 's',
      createdBy: ESubscriptionActor.Agent,
      target: null,
      presentation: { meta: ['all events', ''] },
    } as unknown as SubscriptionRow
    expect(subscriptionMetaOf(row)).toBe('all events, by Agent')
  })
})

describe('subscriptionTitleOf', () => {
  it('splits a pull request number from its title', () => {
    expect(subscriptionTitleOf('#12 Fix the bell')).toEqual({ number: '#12', text: 'Fix the bell' })
    expect(subscriptionTitleOf('#12')).toEqual({ number: '#12', text: '' })
    expect(subscriptionTitleOf('Every hour')).toEqual({ number: undefined, text: 'Every hour' })
  })
})
