import { describe, expect, it } from 'bun:test'

import {
  EBacklogActor,
  EBacklogEnd,
  EBacklogEntryKind,
  EBacklogPullRequestState,
  EBacklogState,
} from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'

import {
  backlogAnswerOf,
  backlogDraftOf,
  backlogEntryLineOf,
  backlogGroupsOf,
  backlogMetaOf,
  backlogMoveOf,
  backlogSaveOf,
  backlogSessionsOf,
  EBacklogGroup,
  EBacklogSessionRole,
  movedItems,
  NO_ANSWER,
  NO_ROUTINE,
  ofRoutine,
  routineFilterOf,
} from '..'

const AT = '2027-01-01T10:00:00.000Z'

const decision = {
  question: 'Delete it?',
  options: ['Yes', 'No'],
  recommended: 'Yes',
  why: 'nothing reads it',
  askedAt: AT,
  askedBy: 'a',
  answer: null,
}

const itemOf = (over: Partial<BacklogItemSummary> = {}): BacklogItemSummary => ({
  projectId: 'project-1',
  number: 1,
  title: 'Flaky spec',
  routineId: null,
  routineName: null,
  position: 1024,
  state: EBacklogState.Found,
  reason: null,
  basis: null,
  sessionId: null,
  holderTitle: null,
  claimedAt: null,
  foundBySessionId: null,
  lastSessionId: null,
  sessions: { found: null, asked: null, worked: null },
  area: [],
  pullRequest: null,
  decision: null,
  createdAt: AT,
  updatedAt: AT,
  closedAt: null,
  ...over,
})

describe('the groups of a backlog', () => {
  it('puts the oldest open question first, then the open items in rank order', () => {
    const groups = backlogGroupsOf([
      itemOf({ number: 1 }),
      itemOf({
        number: 2,
        state: EBacklogState.NeedsDecision,
        decision: { ...decision, askedAt: '2027-01-01T12:00:00.000Z' },
      }),
      itemOf({ number: 3, state: EBacklogState.InReview }),
      itemOf({ number: 4, state: EBacklogState.NeedsDecision, decision }),
      itemOf({ number: 5, state: EBacklogState.Dropped }),
    ])
    expect(groups.map(({ group, items }) => [group, items.map((item) => item.number)])).toEqual([
      [EBacklogGroup.Decisions, [4, 2]],
      [EBacklogGroup.Open, [1, 3]],
      [EBacklogGroup.Closed, [5]],
    ])
  })

  it('filters by one routine, by none, or not at all', () => {
    const items = [itemOf({ number: 1, routineId: 'sweep' }), itemOf({ number: 2 })]
    const numbers = (choice: string) =>
      ofRoutine({ items, routineId: routineFilterOf(choice) }).map((item) => item.number)
    expect(numbers('all')).toEqual([1, 2])
    expect(numbers('sweep')).toEqual([1])
    expect(numbers(NO_ROUTINE)).toEqual([2])
  })
})

describe('a move in the list', () => {
  const numbers = [1, 2, 3]
  const order = (number: number, to: number) => {
    const move = backlogMoveOf({ numbers, number, to })
    if (move === undefined) return undefined
    const items = numbers.map((held) => ({ number: held }))
    return movedItems({ items, move }).map((item) => item.number)
  }

  it('names the neighbour that the server understands', () => {
    expect(backlogMoveOf({ numbers, number: 3, to: 0 })?.place).toEqual({ before: 1 })
    expect(backlogMoveOf({ numbers, number: 1, to: 2 })?.place).toEqual({ after: 3 })
    expect(backlogMoveOf({ numbers, number: 1, to: 0 })).toBeUndefined()
    expect(backlogMoveOf({ numbers, number: 9, to: 0 })).toBeUndefined()
  })

  it('shows the order that the server will return', () => {
    expect(order(3, 0)).toEqual([3, 1, 2])
    expect(order(1, 1)).toEqual([2, 1, 3])
    expect(order(1, 2)).toEqual([2, 3, 1])
    const items = numbers.map((number) => ({ number }))
    const top = movedItems({ items, move: { number: 3, place: EBacklogEnd.Top } })
    expect(top.map((item) => item.number)).toEqual([3, 1, 2])
  })
})

describe('the words of an item', () => {
  it('lists each session once with all of its roles, the working one first', () => {
    const link = { sessionId: 'a', title: 'Sweep' }
    const item = itemOf({
      sessions: { found: link, asked: { sessionId: 'b', title: null }, worked: link },
    })
    expect(backlogSessionsOf(item)).toEqual([
      {
        sessionId: 'a',
        title: 'Sweep',
        roles: [EBacklogSessionRole.Worked, EBacklogSessionRole.Found],
      },
      { sessionId: 'b', title: 'Untitled session', roles: [EBacklogSessionRole.Asked] },
    ])
  })

  it('names the routine, the pull request and why an item was dropped', () => {
    const pullRequest = { repo: 'acme/app', number: 7, state: EBacklogPullRequestState.Open }
    expect(backlogMetaOf(itemOf({ routineName: 'Sweep', pullRequest }))).toEqual([
      'Sweep',
      'acme/app#7',
    ])
    const dropped = itemOf({ state: EBacklogState.Dropped, reason: 'by design' })
    expect(backlogMetaOf(dropped)).toEqual(['by design'])
  })

  it('tells who did what', () => {
    expect(
      backlogEntryLineOf({
        kind: EBacklogEntryKind.PullRequestClosed,
        actor: EBacklogActor.Github,
        sessionId: null,
        sessionTitle: null,
        note: 'acme/app#7 closed without a merge',
        at: AT,
      }),
    ).toEqual({
      actor: 'GitHub',
      action: 'put it back:',
      note: 'acme/app#7 closed without a merge',
    })
  })
})

describe('the forms of an item', () => {
  it('needs a title and a problem, and trims both', () => {
    const draft = backlogDraftOf({ routineId: 'sweep' })
    expect(backlogSaveOf(draft)).toMatchObject({ ok: false })
    expect(backlogSaveOf({ ...draft, title: ' Flaky ' })).toMatchObject({ ok: false })
    expect(backlogSaveOf({ ...draft, title: ' Flaky ', problem: ' slow ' })).toEqual({
      ok: true,
      body: { title: 'Flaky', problem: 'slow', evidence: '', routineId: 'sweep' },
    })
  })

  it('answers with an option, with own words or with both', () => {
    expect(backlogAnswerOf({ decision, choice: NO_ANSWER })).toBeUndefined()
    expect(backlogAnswerOf({ decision, choice: { option: 'Yes', text: ' ' } })).toEqual({
      askedAt: AT,
      option: 'Yes',
    })
    expect(backlogAnswerOf({ decision, choice: { option: null, text: 'Later' } })).toEqual({
      askedAt: AT,
      text: 'Later',
    })
  })
})
