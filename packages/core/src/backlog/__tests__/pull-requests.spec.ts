import { describe, expect, it } from 'bun:test'

import {
  autoLinkTargetOf,
  backlogPullRequestStateOf,
  EBacklogChange,
  EBacklogEntryKind,
  EBacklogPullRequestState,
  EBacklogRefusal,
  EBacklogState,
} from '..'
import { GITHUB, heldBy, itemOf, sessionActor, step, stepped, T1 } from './support'

const pullRequest = (state = EBacklogPullRequestState.Open) => ({
  repo: 'acme/app',
  number: 7,
  state,
})
const link = (state?: EBacklogPullRequestState) => ({
  type: EBacklogChange.LinkPullRequest as const,
  pullRequest: pullRequest(state),
})
const moved = (state: EBacklogPullRequestState) => ({
  type: EBacklogChange.PullRequestMoved as const,
  state,
})
const inReview = heldBy('a', { state: EBacklogState.InReview, pullRequest: pullRequest() })

describe('a linked pull request', () => {
  it('moves a held item to review and keeps the holder', () => {
    const { item, entries } = stepped({
      item: heldBy('a'),
      change: link(),
      by: sessionActor('a'),
    })
    expect(item).toMatchObject({ state: EBacklogState.InReview, sessionId: 'a' })
    expect(entries).toMatchObject([
      { kind: EBacklogEntryKind.PullRequestLinked, note: 'acme/app#7' },
    ])
  })

  it('claims an unheld item for the session that links it', () => {
    const { item } = stepped({ item: itemOf(), change: link(), by: sessionActor('a') })
    expect(item).toMatchObject({ state: EBacklogState.InReview, sessionId: 'a', claimedAt: T1 })
  })

  it('ships at once when it is merged already', () => {
    const { item, entries } = stepped({
      item: heldBy('a'),
      change: link(EBacklogPullRequestState.Merged),
      by: sessionActor('a'),
    })
    expect(item).toMatchObject({ state: EBacklogState.Shipped, sessionId: null })
    expect(entries.map((entry) => entry.kind)).toEqual([
      EBacklogEntryKind.PullRequestLinked,
      EBacklogEntryKind.Shipped,
    ])
  })

  it('refuses a link on an item that another session holds, and on a closed one', () => {
    expect(step({ item: heldBy('a'), change: link(), by: sessionActor('b') })).toMatchObject({
      refusal: { kind: EBacklogRefusal.Held },
    })
    expect(step({ item: itemOf({ state: EBacklogState.Dropped }), change: link() })).toMatchObject({
      refusal: { kind: EBacklogRefusal.Closed },
    })
  })
})

describe('a pull request that moves', () => {
  it('ships the item on a merge, from every open state', () => {
    for (const state of [EBacklogState.InReview, EBacklogState.NeedsDecision]) {
      const { item, entries } = stepped({
        item: { ...inReview, state, sessionId: null },
        change: moved(EBacklogPullRequestState.Merged),
        by: GITHUB,
      })
      expect(item).toMatchObject({ state: EBacklogState.Shipped, closedAt: T1 })
      expect(entries).toMatchObject([
        { kind: EBacklogEntryKind.Shipped, note: 'acme/app#7 merged', actor: 'github' },
      ])
    }
  })

  it('puts the item back with a note when it closes, and ends the claim', () => {
    const { item, entries } = stepped({
      item: inReview,
      change: moved(EBacklogPullRequestState.Closed),
      by: GITHUB,
    })
    expect(item).toMatchObject({
      state: EBacklogState.Found,
      sessionId: null,
      pullRequest: pullRequest(EBacklogPullRequestState.Closed),
    })
    expect(entries).toMatchObject([
      {
        kind: EBacklogEntryKind.PullRequestClosed,
        sessionId: 'a',
        note: 'acme/app#7 closed without a merge',
      },
    ])
  })

  it('returns to review when it opens again', () => {
    const closed = stepped({
      item: inReview,
      change: moved(EBacklogPullRequestState.Closed),
      by: GITHUB,
    }).item
    expect(
      stepped({ item: closed, change: moved(EBacklogPullRequestState.Open), by: GITHUB }).item
        .state,
    ).toBe(EBacklogState.InReview)
  })

  it('does nothing for the same state, and never moves a dropped item', () => {
    expect(
      step({ item: inReview, change: moved(EBacklogPullRequestState.Open), by: GITHUB }),
    ).toEqual({ ok: true, item: inReview, entries: [] })
    const dropped = { ...inReview, state: EBacklogState.Dropped, sessionId: null }
    const { item, entries } = stepped({
      item: dropped,
      change: moved(EBacklogPullRequestState.Merged),
      by: GITHUB,
    })
    expect(item).toMatchObject({
      state: EBacklogState.Dropped,
      pullRequest: pullRequest(EBacklogPullRequestState.Merged),
    })
    expect(entries).toEqual([])
  })

  it('reads a draft as open', () => {
    expect(['open', 'draft', 'closed', 'merged'].map(backlogPullRequestStateOf)).toEqual([
      EBacklogPullRequestState.Open,
      EBacklogPullRequestState.Open,
      EBacklogPullRequestState.Closed,
      EBacklogPullRequestState.Merged,
    ])
  })
})

describe('the automatic link', () => {
  it('takes the one item in progress that waits for a pull request', () => {
    const waiting = heldBy('a', { number: 2 })
    expect(autoLinkTargetOf([inReview, waiting])).toBe(waiting)
  })

  it('takes none when the choice is not clear', () => {
    expect(autoLinkTargetOf([heldBy('a', { number: 2 }), heldBy('a', { number: 3 })])).toBe(
      undefined,
    )
    expect(autoLinkTargetOf([inReview])).toBe(undefined)
  })
})
