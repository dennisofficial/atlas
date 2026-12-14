import { describe, expect, it } from 'bun:test'

import { COALESCE_FLUSH_MS } from '../follower-render'
import { memorySessionLog } from '../session-log'
import { createSessionFollower } from '../session-follower'
import { createFakeScheduler, eventsMessage, mintUserEvents } from './support'

const SHELL_FRAMES = 256
const PAGE_SIZE = 1_000
const EVENT_PAGES = 5

const shellFrame = (index: number) => ({
  type: 'frame' as const,
  id: 's1',
  frame: {
    type: 'shell-output' as const,
    shellId: 'shell-1',
    offset: index * 5,
    text: `line ${index}\n`,
  },
})

const pagesOf = (): ReturnType<typeof mintUserEvents>[] => {
  const all = mintUserEvents({ count: PAGE_SIZE * EVENT_PAGES })
  return Array.from({ length: EVENT_PAGES }, (_, index) =>
    all.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE),
  )
}

const setup = () => {
  const clock = createFakeScheduler()
  const follower = createSessionFollower({
    sessionId: 'session-1',
    log: memorySessionLog(),
    scheduler: clock.scheduler,
    onResnap: () => undefined,
  })
  let calls = 0
  follower.subscribe(() => void (calls += 1))
  return { follower, clock, calls: () => calls }
}

describe('a burst of stream messages', () => {
  it('notifies once after the burst and lands the same snapshot as one flush per message', () => {
    const burst = setup()
    const settled = setup()

    for (let index = 0; index < SHELL_FRAMES; index += 1) {
      burst.follower.handleMessage(shellFrame(index))
      settled.follower.handleMessage(shellFrame(index))
      settled.clock.advance(COALESCE_FLUSH_MS)
    }
    for (const page of pagesOf()) {
      burst.follower.handleMessage(eventsMessage({ id: 's1', events: page, live: true }))
      settled.follower.handleMessage(eventsMessage({ id: 's1', events: page, live: true }))
      settled.clock.advance(COALESCE_FLUSH_MS)
    }

    expect(burst.calls()).toBe(0)
    burst.clock.advance(COALESCE_FLUSH_MS)

    expect(burst.calls()).toBe(1)
    expect(burst.follower.getSnapshot()).toEqual(settled.follower.getSnapshot())
    expect(burst.follower.getSnapshot().events).toHaveLength(PAGE_SIZE * EVENT_PAGES)
  })

  it('keeps flushing while a stream keeps arriving, instead of waiting for it to stop', () => {
    const { follower, clock, calls } = setup()
    for (let tick = 0; tick < 40; tick += 1) {
      follower.handleMessage(shellFrame(tick))
      clock.advance(10)
    }

    expect(calls()).toBe(8)
  })

  it('keeps the same snapshot object for every reader until the flush', () => {
    const { follower, clock, calls } = setup()
    follower.handleMessage(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 3 }), live: true }),
    )
    clock.advance(COALESCE_FLUSH_MS)
    expect(calls()).toBe(1)

    const before = follower.getSnapshot()
    for (const page of pagesOf()) {
      follower.handleMessage(eventsMessage({ id: 's1', events: page, live: true }))
    }

    expect(calls()).toBe(1)
    const after = follower.getSnapshot()
    expect(after).not.toBe(before)
    expect(after).toBe(follower.getSnapshot())
    expect(after.view).toBeDefined()

    clock.advance(COALESCE_FLUSH_MS)
    expect(calls()).toBe(2)
  })
})
