import { describe, expect, it } from 'bun:test'

import {
  EBacklogChange,
  EBacklogEntryKind,
  EBacklogPullRequestState,
  EBacklogRefusal,
  EBacklogState,
  isAnsweredBacklogItem,
} from '..'
import { claimed, heldBy, itemOf, OPERATOR, sessionActor, step, stepped, T1 } from './support'

const question = {
  question: 'Delete the v1 exporter?',
  options: ['Delete it', 'Keep it one more release'],
  recommended: 'Delete it',
  why: 'nothing has read it since November',
}
const ask = { type: EBacklogChange.Ask as const, question }
const openPullRequest = { repo: 'acme/app', number: 7, state: EBacklogPullRequestState.Open }

describe('a decision', () => {
  it('asks, ends the claim and keeps the question', () => {
    const { item, entries } = stepped({ item: heldBy('a'), change: ask, by: sessionActor('a') })
    expect(item).toMatchObject({
      state: EBacklogState.NeedsDecision,
      sessionId: null,
      decision: { ...question, askedBy: 'a', askedAt: T1, answer: null },
    })
    expect(entries).toMatchObject([{ kind: EBacklogEntryKind.Asked, note: question.question }])
  })

  it('needs a recommendation that is one of the options', () => {
    const change = { ...ask, question: { ...question, recommended: 'Rewrite it' } }
    expect(step({ item: itemOf(), change })).toMatchObject({
      refusal: { kind: EBacklogRefusal.UnknownOption },
    })
  })

  it('returns to the list with the answer, as an option or in own words', () => {
    const asked = stepped({ item: itemOf(), change: ask, by: sessionActor('a') }).item
    const byOption = stepped({
      item: asked,
      change: { type: EBacklogChange.Answer, option: 'Delete it' },
      by: OPERATOR,
    })
    expect(byOption.item).toMatchObject({
      state: EBacklogState.Found,
      decision: { answer: { option: 'Delete it', text: null, at: T1 } },
    })
    expect(isAnsweredBacklogItem(byOption.item)).toBe(true)
    const byText = stepped({
      item: asked,
      change: { type: EBacklogChange.Answer, text: 'Delete it, but export the rows first' },
      by: OPERATOR,
    })
    expect(byText.entries).toMatchObject([
      { kind: EBacklogEntryKind.Answered, note: 'Delete it, but export the rows first' },
    ])
  })

  it('takes one answer for a question, also while no session holds the item', () => {
    const asked = stepped({ item: itemOf(), change: ask }).item
    const first = stepped({
      item: asked,
      change: { type: EBacklogChange.Answer, option: 'Delete it' },
    }).item
    const second = { type: EBacklogChange.Answer as const, option: 'Keep it one more release' }
    const refusal = { kind: EBacklogRefusal.NotAsked }
    expect(step({ item: first, change: second })).toMatchObject({ refusal })
    const taken = claimed({ item: first, sessionId: 'b' }).item
    expect(step({ item: taken, change: second })).toMatchObject({ refusal })
    const askedAgain = stepped({ item: first, change: ask }).item
    expect(stepped({ item: askedAgain, change: second }).item.decision?.answer?.option).toBe(
      'Keep it one more release',
    )
  })

  it('refuses an unknown option, an empty answer and an item without a question', () => {
    const asked = stepped({ item: itemOf(), change: ask }).item
    const answer = (fields: { option?: string; text?: string }) => ({
      type: EBacklogChange.Answer as const,
      ...fields,
    })
    expect(step({ item: asked, change: answer({ option: 'Other' }) })).toMatchObject({
      refusal: { kind: EBacklogRefusal.UnknownOption },
    })
    expect(step({ item: asked, change: answer({}) })).toMatchObject({
      refusal: { kind: EBacklogRefusal.EmptyAnswer },
    })
    expect(step({ item: itemOf(), change: answer({ text: 'yes' }) })).toMatchObject({
      refusal: { kind: EBacklogRefusal.NotAsked },
    })
  })

  it('goes back to review when the pull request is still open', () => {
    const inReview = heldBy('a', { state: EBacklogState.InReview, pullRequest: openPullRequest })
    const asked = stepped({ item: inReview, change: ask, by: sessionActor('a') }).item
    const answered = stepped({
      item: asked,
      change: { type: EBacklogChange.Answer, option: 'Delete it' },
    }).item
    expect(answered.state).toBe(EBacklogState.InReview)
  })
})
