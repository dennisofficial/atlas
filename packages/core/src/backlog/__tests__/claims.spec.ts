import { describe, expect, it } from 'bun:test'

import {
  backlogRefusalText,
  EBacklogChange,
  EBacklogEntryKind,
  EBacklogPullRequestState,
  EBacklogRefusal,
  EBacklogState,
  EClaimEnd,
  pathsOverlap,
} from '..'
import {
  ATLAS,
  claim,
  claimed,
  heldBy,
  itemOf,
  OPERATOR,
  sessionActor,
  step,
  stepped,
  T0,
  T1,
} from './support'

const openPullRequest = { repo: 'acme/app', number: 7, state: EBacklogPullRequestState.Open }

describe('claiming an item', () => {
  it('gives a found item to the session, with the area it will change', () => {
    const { item, entries } = claimed({ item: itemOf(), sessionId: 'a', area: ['./apps/web/'] })
    expect(item).toMatchObject({
      state: EBacklogState.InProgress,
      sessionId: 'a',
      claimedAt: T1,
      area: ['apps/web'],
      updatedAt: T1,
    })
    expect(entries).toMatchObject([
      { kind: EBacklogEntryKind.Claimed, sessionId: 'a', note: 'apps/web' },
    ])
  })

  it('refuses a second session and leaves a repeated claim alone', () => {
    const held = heldBy('a', { area: ['apps/web'] })
    expect(claim({ item: held, sessionId: 'b' })).toEqual({
      ok: false,
      refusal: { kind: EBacklogRefusal.Held },
    })
    const again = { ok: true as const, item: held, entries: [] }
    expect(claim({ item: held, sessionId: 'a' })).toEqual(again)
    expect(claim({ item: held, sessionId: 'a', area: ['apps/web'] })).toEqual(again)
  })

  it('lets the holder change its area and keeps the time of the claim', () => {
    const { item } = claimed({ item: heldBy('a'), sessionId: 'a', area: ['packages/core'] })
    expect(item).toMatchObject({ area: ['packages/core'], claimedAt: T0 })
  })

  it('refuses an item that waits for a decision or is closed', () => {
    for (const [state, kind] of [
      [EBacklogState.NeedsDecision, EBacklogRefusal.Undecided],
      [EBacklogState.Shipped, EBacklogRefusal.Closed],
      [EBacklogState.Dropped, EBacklogRefusal.Closed],
    ] as const) {
      expect(claim({ item: itemOf({ state }), sessionId: 'a' })).toEqual({
        ok: false,
        refusal: { kind },
      })
    }
  })

  it('takes over an item in review that nobody holds, and keeps it in review', () => {
    const item = itemOf({ state: EBacklogState.InReview, pullRequest: openPullRequest })
    expect(claimed({ item, sessionId: 'b' }).item).toMatchObject({
      state: EBacklogState.InReview,
      sessionId: 'b',
    })
  })
})

describe('a claim that overlaps', () => {
  const other = heldBy('b', { number: 2, title: 'Split the store', area: ['packages/control'] })
  const area = ['packages/control/src/port.ts']

  it('is refused with the item and the path, and the text names the holder', () => {
    const item = itemOf()
    const refused = claim({ item, sessionId: 'a', area, others: [other] })
    if (refused.ok) throw new Error('expected a refusal')
    expect(refused.refusal).toEqual({ kind: EBacklogRefusal.Overlap, other, path: area[0] ?? '' })
    expect(
      backlogRefusalText({ refusal: refused.refusal, item, holderTitle: 'Store split' }),
    ).toContain('held by session "Store split" (b)')
  })

  it('ignores other areas, its own items and items that nobody works on', () => {
    const others = [
      { ...other, area: ['apps/web'] },
      { ...other, sessionId: 'a' },
      { ...other, state: EBacklogState.Found, sessionId: null },
    ]
    expect(claim({ item: itemOf(), sessionId: 'a', area, others }).ok).toBe(true)
  })

  it('still counts an open pull request whose session is gone', () => {
    const orphan = {
      ...other,
      state: EBacklogState.InReview,
      sessionId: null,
      pullRequest: openPullRequest,
    }
    expect(claim({ item: itemOf(), sessionId: 'a', area, others: [orphan] }).ok).toBe(false)
  })

  it('compares folders, files and globs', () => {
    const overlap = (left: string, right: string) => pathsOverlap({ left, right })
    expect(overlap('apps/web', 'apps/web/src/a.ts')).toBe(true)
    expect(overlap('apps/web', 'apps/web-next')).toBe(false)
    expect(overlap('packages/*/src', 'packages/core')).toBe(true)
    expect(overlap('docs/**', 'docs/slices/a.md')).toBe(true)
    expect(overlap('docs/*.md', 'docs/a.ts')).toBe(false)
    expect(overlap('.', 'docs')).toBe(true)
    expect(overlap('apps/web*', 'apps/mobile*')).toBe(false)
    expect(overlap('docs/*.md', 'docs/*.ts')).toBe(false)
    expect(overlap('apps/web*', 'apps/*-next')).toBe(true)
  })

  it('reads a path through its parent folder', () => {
    const left = 'packages/control/../core'
    expect(pathsOverlap({ left, right: 'packages/core/src' })).toBe(true)
    expect(pathsOverlap({ left, right: 'packages/control' })).toBe(false)
    expect(claimed({ item: itemOf(), sessionId: 'a', area: [left] }).item.area).toEqual([
      'packages/core',
    ])
  })
})

describe('the limit of a project', () => {
  const others = [
    heldBy('b', { number: 2 }),
    itemOf({ number: 3, state: EBacklogState.InReview, pullRequest: openPullRequest }),
    itemOf({ number: 4 }),
  ]

  it('counts items in progress and in review', () => {
    expect(claim({ item: itemOf(), sessionId: 'a', others, limit: 2 })).toEqual({
      ok: false,
      refusal: { kind: EBacklogRefusal.OverLimit, limit: 2 },
    })
    expect(claim({ item: itemOf(), sessionId: 'a', others, limit: 3 }).ok).toBe(true)
    expect(claim({ item: itemOf(), sessionId: 'a', others }).ok).toBe(true)
  })

  it('does not stop a takeover of an item that is counted already', () => {
    const item = itemOf({ state: EBacklogState.InReview, pullRequest: openPullRequest })
    expect(claim({ item, sessionId: 'a', others, limit: 1 }).ok).toBe(true)
  })
})

describe('ending a claim', () => {
  const end = (sessionId: string) => ({
    type: EBacklogChange.EndClaim as const,
    sessionId,
    cause: EClaimEnd.Archived,
  })

  it('puts the item back and frees its area when there is no open pull request', () => {
    const { item, entries } = stepped({
      item: heldBy('a', { area: ['apps/web'] }),
      change: end('a'),
      by: ATLAS,
    })
    expect(item).toMatchObject({
      state: EBacklogState.Found,
      sessionId: null,
      claimedAt: null,
      area: [],
    })
    expect(entries).toMatchObject([
      { kind: EBacklogEntryKind.ClaimEnded, sessionId: 'a', note: EClaimEnd.Archived },
    ])
  })

  it('leaves an item with an open pull request in review, with its area', () => {
    const item = heldBy('a', {
      state: EBacklogState.InReview,
      pullRequest: openPullRequest,
      area: ['apps/web'],
    })
    expect(stepped({ item, change: end('a'), by: ATLAS }).item).toMatchObject({
      state: EBacklogState.InReview,
      sessionId: null,
      area: ['apps/web'],
    })
  })

  it('does nothing when another session holds the item by now', () => {
    const item = heldBy('b')
    expect(step({ item, change: end('a'), by: ATLAS })).toEqual({ ok: true, item, entries: [] })
  })

  it('releases for its own session and for the operator, never for another session', () => {
    const release = { type: EBacklogChange.Release as const, note: 'branch left at wip' }
    expect(stepped({ item: heldBy('a'), change: release, by: sessionActor('a') }).entries).toEqual([
      {
        kind: EBacklogEntryKind.Released,
        actor: sessionActor('a').kind,
        sessionId: 'a',
        note: 'branch left at wip',
        at: T1,
      },
    ])
    expect(stepped({ item: heldBy('a'), change: release, by: OPERATOR }).item.sessionId).toBeNull()
    expect(step({ item: heldBy('a'), change: release, by: sessionActor('b') })).toMatchObject({
      refusal: { kind: EBacklogRefusal.Held },
    })
    expect(step({ item: itemOf(), change: release })).toMatchObject({
      refusal: { kind: EBacklogRefusal.NotHeld },
    })
  })
})
