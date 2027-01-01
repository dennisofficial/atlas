import { describe, expect, it } from 'bun:test'

import {
  backlogAnswerText,
  backlogStartText,
  backlogTalkText,
  EBacklogChange,
  EBacklogEntryKind,
  EBacklogRefusal,
  EBacklogState,
} from '..'
import { claimed, heldBy, itemOf, OPERATOR, sessionActor, stepped } from './support'

const question = {
  question: 'Delete the exporter?',
  options: ['Yes', 'No'],
  recommended: 'Yes',
  why: 'nothing reads it',
}
const asked = stepped({
  item: claimed({ item: itemOf(), sessionId: 'a', area: ['apps/web'] }).item,
  change: { type: EBacklogChange.Ask, question },
  by: sessionActor('a'),
}).item
const answer = { type: EBacklogChange.Answer as const, option: 'Yes', text: 'after the demo' }
const answered = stepped({ item: asked, change: answer }).item

describe('the sessions of an item', () => {
  it('keeps the last session that worked on it after the claim ends', () => {
    const held = claimed({ item: itemOf(), sessionId: 'a' }).item
    const released = stepped({ item: held, change: { type: EBacklogChange.Release } }).item
    expect(released).toMatchObject({ sessionId: null, lastSessionId: 'a' })
    expect(claimed({ item: released, sessionId: 'b' }).item.lastSessionId).toBe('b')
  })

  it('links a session that talks about the item and changes nothing else', () => {
    const dropped = itemOf({ state: EBacklogState.Dropped, reason: 'by design' })
    const { item, entries } = stepped({
      item: dropped,
      change: { type: EBacklogChange.Discuss, sessionId: 'c' },
      by: OPERATOR,
    })
    expect(item).toMatchObject({
      state: EBacklogState.Dropped,
      sessionId: null,
      lastSessionId: 'c',
    })
    expect(entries).toMatchObject([{ kind: EBacklogEntryKind.Discussed, sessionId: 'c' }])
  })

  it('remembers the area while the question is open', () => {
    expect(asked.area).toEqual(['apps/web'])
    expect(answered.area).toEqual([])
  })
})

describe('an answer that is sent twice', () => {
  it('changes nothing the second time, also when a session holds the item by then', () => {
    expect(stepped({ item: answered, change: answer })).toMatchObject({
      item: answered,
      entries: [],
    })
    const held = claimed({ item: answered, sessionId: 'a' }).item
    expect(stepped({ item: held, change: answer }).entries).toEqual([])
  })
})

describe('the messages of an item', () => {
  it('starts a session with the item and its answer', () => {
    const text = backlogStartText({ item: answered, note: 'Keep it small.' })
    for (const part of [
      '#1: Flaky sweep spec',
      'the spec waits on a real clock',
      'sweep.spec.ts:40',
      'Question: Delete the exporter?\nMy answer: Yes\nafter the demo',
      'Keep it small.',
      'This session holds the item.',
    ]) {
      expect(text).toContain(part)
    }
  })

  it('tells the asking session whether it holds the item again', () => {
    expect(backlogAnswerText({ item: heldBy('a', { decision: answered.decision }) })).toContain(
      'This session holds the item.',
    )
    const refused = backlogAnswerText({
      item: answered,
      refusal: { kind: EBacklogRefusal.OverLimit, limit: 2 },
    })
    expect(refused).toContain('My answer: Yes')
    expect(refused).toContain('allows 2 items')
    expect(refused).toContain('Claim it before you work on it')
  })

  it('talks about an item without giving it away', () => {
    const text = backlogTalkText({ item: asked, note: 'Why is this a problem?' })
    expect(text.startsWith('Why is this a problem?')).toBe(true)
    expect(text).toContain('Open question: Delete the exporter?')
    expect(text).toContain('does not hold the item')
  })
})
