import { describe, expect, test } from 'bun:test'

import { createEventHub } from '../remote/hub'

import { row, turnEnd } from './remote-fixture'

describe('the handlers', () => {
  test('keeps the events of a restarted producer instead of dropping them as duplicates', () => {
    const hub = createEventHub()
    expect(
      hub.accept({
        streamId: 'thread-1',
        epoch: 'a',
        seq: 0,
        events: [row({ seq: 1, text: 'one' })],
      }),
    ).toBe('stored')
    expect(
      hub.accept({
        streamId: 'thread-1',
        epoch: 'b',
        seq: 0,
        events: [row({ seq: 2, text: 'two' })],
      }),
    ).toBe('stored')
    expect(hub.cursor('thread-1')).toBe(2)
  })

  test('drops a duplicate within one producer epoch', () => {
    const hub = createEventHub()
    const batch = { streamId: 'thread-1', epoch: 'a', seq: 3, events: [turnEnd] }
    expect(hub.accept(batch)).toBe('stored')
    expect(hub.accept(batch)).toBe('duplicate')
    expect(hub.cursor('thread-1')).toBe(1)
  })

  test('keeps every event a live reader has not read yet', async () => {
    const hub = createEventHub({ maxEventsPerStream: 2 })
    hub.accept({ streamId: 'thread-1', seq: 0, events: [row({ seq: 1, text: 'one' })] })
    const reader = hub.subscribe({ streamId: 'thread-1' })[Symbol.asyncIterator]()

    const seen = [(await reader.next()).value]
    hub.accept({
      streamId: 'thread-1',
      seq: 1,
      events: [row({ seq: 2, text: 'two' })],
    })
    hub.accept({
      streamId: 'thread-1',
      seq: 2,
      events: [row({ seq: 3, text: 'three' })],
    })
    hub.accept({ streamId: 'thread-1', seq: 3, events: [row({ seq: 4, text: 'four' })] })

    for (let index = 0; index < 2; index += 1) seen.push((await reader.next()).value)
    await reader.return?.(undefined)

    expect(JSON.stringify(seen)).toContain('two')
    expect(JSON.stringify(seen)).toContain('three')
  })

  test('fails a reader that falls past the hard retention cap', async () => {
    const hub = createEventHub({ maxEventsPerStream: 2, maxRetainedEvents: 4 })
    hub.accept({ streamId: 'thread-1', seq: 0, events: [row({ seq: 1, text: 'one' })] })
    const reader = hub.subscribe({ streamId: 'thread-1' })[Symbol.asyncIterator]()
    const first = await reader.next()

    for (let index = 2; index <= 12; index += 1)
      hub.accept({
        streamId: 'thread-1',
        seq: index,
        events: [row({ seq: index, text: `event ${String(index)}` })],
      })

    expect(JSON.stringify(first.value)).toContain('one')
    const lagged = await reader.next()
    expect(lagged.value).toMatchObject({ type: 'stream-error' })
    const ended = await reader.next()
    expect(ended.done).toBe(true)
  })

  test('bounds what a stream keeps and moves its cursor past the dropped events', async () => {
    const hub = createEventHub({ maxEventsPerStream: 2 })
    hub.accept({
      streamId: 'thread-1',
      seq: 0,
      events: [row({ seq: 1, text: 'one' }), row({ seq: 2, text: 'two' }), turnEnd],
    })

    expect(hub.cursor('thread-1')).toBe(3)
    const kept: string[] = []
    for await (const event of hub.subscribe({ streamId: 'thread-1', after: 0, once: true })) {
      kept.push(JSON.stringify(event))
    }
    expect(kept).toHaveLength(2)
    expect(kept.join('')).not.toContain('one')
  })

  test('drops the least recently used stream past its bound', () => {
    const hub = createEventHub({ maxStreams: 1 })
    hub.accept({ streamId: 'thread-1', seq: 0, events: [turnEnd] })
    hub.accept({ streamId: 'thread-2', seq: 0, events: [turnEnd] })

    expect(hub.cursor('thread-1')).toBe(0)
    expect(hub.cursor('thread-2')).toBe(1)
  })

  test('forgets a stream once its reader has gone', async () => {
    const hub = createEventHub()
    hub.accept({ streamId: 'thread-1', seq: 0, events: [turnEnd] })
    const controller = new AbortController()
    const reading = (async () => {
      for await (const event of hub.subscribe({
        streamId: 'thread-1',
        signal: controller.signal,
      })) {
        if (event.type === 'turn-end') return
      }
    })()
    await reading
    controller.abort()
    hub.release('thread-1')

    expect(hub.cursor('thread-1')).toBe(0)
  })
})
