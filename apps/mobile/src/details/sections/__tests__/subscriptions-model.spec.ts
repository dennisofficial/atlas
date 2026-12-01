import { describe, expect, it } from 'bun:test'

import { ESubscriptionTone } from '@dltech/atlas-core'
import { semantic, EColorScheme } from '@dltech/atlas-ui/tokens'

import {
  ESubscriptionIcon,
  livingRemovalsOf,
  shownSubscriptionsOf,
  subscriptionIconOf,
  subscriptionToneColorOf,
  withRemoval,
  withoutRemoval,
} from '../subscriptions-model'

const rowsOf = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `s${index}` }))

describe('subscriptionIconOf', () => {
  it('maps the known presenter icons', () => {
    expect(subscriptionIconOf('git-merge')).toBe(ESubscriptionIcon.Merge)
    expect(subscriptionIconOf('circle-play')).toBe(ESubscriptionIcon.RunPlay)
    expect(subscriptionIconOf('git-pull-request-draft')).toBe(ESubscriptionIcon.PullRequestDraft)
  })

  it('falls back to the bell for an unknown icon', () => {
    expect(subscriptionIconOf('rocket')).toBe(ESubscriptionIcon.Bell)
  })
})

describe('subscriptionToneColorOf', () => {
  const theme = semantic[EColorScheme.Dark]

  it('colours each tone from the theme', () => {
    expect(subscriptionToneColorOf({ tone: ESubscriptionTone.Open, theme })).toBe(theme.prOpen)
    expect(subscriptionToneColorOf({ tone: ESubscriptionTone.Merged, theme })).toBe(theme.prMerged)
    expect(subscriptionToneColorOf({ tone: ESubscriptionTone.Closed, theme })).toBe(theme.prClosed)
    expect(subscriptionToneColorOf({ tone: ESubscriptionTone.Failed, theme })).toBe(
      theme.destructive,
    )
    expect(subscriptionToneColorOf({ tone: ESubscriptionTone.Running, theme })).toBe(theme.warning)
    expect(subscriptionToneColorOf({ tone: ESubscriptionTone.Neutral, theme })).toBe(
      theme.mutedForeground,
    )
  })
})

describe('removal bookkeeping', () => {
  it('hides rows that are being removed', () => {
    const removing = withRemoval({ removing: new Set(), id: 's1' })
    expect(shownSubscriptionsOf({ rows: rowsOf(3), removing }).map((row) => row.id)).toEqual([
      's0',
      's2',
    ])
  })

  it('restores a row after a failed removal', () => {
    const removing = withRemoval({ removing: new Set(), id: 's1' })
    expect(withoutRemoval({ removing, id: 's1' }).size).toBe(0)
  })

  it('forgets a removal once the row is gone from the view', () => {
    const removing = new Set(['s1', 'gone'])
    expect([...livingRemovalsOf({ rows: rowsOf(3), removing })]).toEqual(['s1'])
  })

  it('keeps the same set when nothing is stale', () => {
    const removing = new Set(['s1'])
    expect(livingRemovalsOf({ rows: rowsOf(3), removing })).toBe(removing)
  })
})
