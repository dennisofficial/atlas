import { describe, expect, it } from 'bun:test'

import { CiFeedFragment } from '../ci-fragment'

describe('CiFeedFragment', () => {
  it('reproduces a CI failure locally before the next push', () => {
    const text = new CiFeedFragment().text().replace(/\n/gu, ' ')
    expect(text).toContain('reproduce failures locally before editing')
    expect(text).toContain('push only when all of them pass')
    expect(text).toContain('Never push a guess to see what CI says')
  })

  it('keeps the subscription lifecycle with the main thread', () => {
    const text = new CiFeedFragment().text().replace(/\n/gu, ' ')
    expect(text).toContain('about it reaches you unless a thread subscribes')
    expect(text).toContain('The latest CI notice is the truth about CI')
    expect(text).toContain('Never wait on a run that a notice already called finished')
  })

  it('hands one round of feedback to one fresh ci worker', () => {
    const text = new CiFeedFragment().text().replace(/\n/gu, ' ')
    expect(text).toContain('`agent_spawn` with agentType `ci`')
    expect(text).toContain('reviewed commit, current head')
    expect(text).toContain('instead of starting a second writer')
    expect(text).toContain(
      'Keep subscriptions, replies, thread resolution, commits, pushes and merges on this thread',
    )
  })
})
