import { describe, expect, it } from 'bun:test'

import {
  EMPTY,
  NOT_WAITED,
  confident,
  fakeClassifier,
  gated,
  never,
  session,
  stamped,
  settle,
} from './suggestion-rig'

describe('the skill suggestion flight', () => {
  it('does not hold the first step while the classifier is still working', async () => {
    const opened = await session({ classifier: fakeClassifier({ answer: never }) })
    const turn = new AbortController()
    const first = await Promise.race([
      opened.step(turn.signal),
      new Promise<typeof NOT_WAITED>((resolve) => setTimeout(() => resolve(NOT_WAITED), 250)),
    ])
    turn.abort()
    expect(first).not.toBe(NOT_WAITED)
    expect(first).toMatchObject({ assembled: EMPTY })
    expect(opened.appended()).toEqual([])
  })

  it('shows the suggestion at the next step of the turn, once', async () => {
    const classifier = fakeClassifier({ answer: confident })
    const opened = await session({ classifier })
    const turn = new AbortController().signal
    const first = await opened.step(turn)
    expect(first.assembled).toBe(EMPTY)
    expect(opened.appended()).toEqual([])
    await settle()
    const second = await opened.step(turn)
    expect(second.text).toContain('skill: clipper — 0.88')
    expect(second.assembled.messages[0]?.origin.eventId).toBe(opened.appended()[0]?.id)
    const third = await opened.step(turn)
    expect(third.assembled).toBe(EMPTY)
    expect(opened.appended()).toHaveLength(1)
    expect(classifier.calls).toBe(1)
  })

  it('waits for a slow classifier and shows it at the first step after it answers', async () => {
    const slow = gated()
    const opened = await session({ classifier: fakeClassifier({ answer: slow.answer }) })
    const turn = new AbortController().signal
    await opened.step(turn)
    expect((await opened.step(turn)).assembled).toBe(EMPTY)
    slow.release()
    await settle()
    expect((await opened.step(turn)).text).toContain('skill: clipper — 0.88')
    expect((await opened.step(turn)).assembled).toBe(EMPTY)
    expect(opened.appended()).toHaveLength(1)
  })

  it('drops an answer that arrives after its turn ended', async () => {
    const slow = gated()
    const classifier = fakeClassifier({ answer: slow.answer })
    const opened = await session({ classifier })
    await opened.step(new AbortController().signal)
    slow.release()
    await settle()
    opened.daemon.events.push(
      stamped({ type: 'assistant-said', parts: [{ type: 'text', text: 'done' }] }),
    )
    const later = await opened.step(new AbortController().signal)
    expect(later.assembled).toBe(EMPTY)
    expect(opened.appended().filter((event) => event.type === 'context-loaded')).toEqual([])
    expect(classifier.calls).toBe(1)
  })

  it('judges the next prompt afresh and never shows it the earlier answer', async () => {
    const slow = gated()
    const classifier = fakeClassifier({ answer: slow.answer })
    const opened = await session({ classifier })
    await opened.step(new AbortController().signal)
    opened.daemon.events.push(
      stamped({ type: 'assistant-said', parts: [{ type: 'text', text: 'done' }] }),
      stamped({ type: 'user-said', text: 'now make a demo clip again', inboxId: 5 }),
    )
    const nextTurn = new AbortController().signal
    expect((await opened.step(nextTurn)).assembled).toBe(EMPTY)
    slow.release()
    await settle()
    const second = await opened.step(nextTurn)
    expect(second.text).toContain('skill: clipper — 0.88')
    expect(opened.appended().filter((event) => event.type === 'context-loaded')).toMatchObject([
      { triggeredBy: 'inbox:5' },
    ])
    expect(classifier.calls).toBe(2)
  })

  it('replaces the work for a message queued mid-turn and aborts the old call', async () => {
    const signals: AbortSignal[] = []
    const classifier = fakeClassifier({
      answer: async (questions, signal) => {
        signals.push(signal)
        if (signals.length === 1) return await never(questions, signal)
        return await confident(questions, signal)
      },
    })
    const opened = await session({ classifier })
    const turn = new AbortController().signal
    await opened.step(turn)
    await settle()
    opened.daemon.events.push(stamped({ type: 'user-said', text: 'also clip the fix', inboxId: 5 }))
    await opened.step(turn)
    await settle()
    expect(signals[0]?.aborted).toBe(true)
    expect((await opened.step(turn)).text).toContain('skill: clipper — 0.88')
    expect(opened.appended().filter((event) => event.type === 'context-loaded')).toMatchObject([
      { triggeredBy: 'inbox:5' },
    ])
  })

  it('aborts the classifier call when the turn is aborted and records nothing', async () => {
    let seen: AbortSignal | undefined
    const classifier = fakeClassifier({
      answer: async (questions, signal) => {
        seen = signal
        return await never(questions, signal)
      },
    })
    const opened = await session({ classifier })
    const turn = new AbortController()
    await opened.step(turn.signal)
    await settle()
    expect(seen?.aborted).toBe(false)
    turn.abort()
    await settle()
    expect(seen?.aborted).toBe(true)
    expect((await opened.step(turn.signal)).assembled).toBe(EMPTY)
    expect(opened.appended()).toEqual([])
  })

  it('never shows an answer whose message already has a recorded suggestion', async () => {
    const slow = gated()
    const opened = await session({ classifier: fakeClassifier({ answer: slow.answer }) })
    const turn = new AbortController().signal
    await opened.step(turn)
    opened.daemon.events.push(
      stamped({
        type: 'context-loaded',
        slot: 'skill-suggestion',
        key: 'latest',
        content: 'skill: other — 0.9',
        triggeredBy: 'inbox:4',
      }),
    )
    slow.release()
    await settle()
    expect((await opened.step(turn)).assembled).toBe(EMPTY)
    expect(opened.appended()).toHaveLength(1)
  })
})
