import { describe, expect, it } from 'bun:test'

import { trailingWriterOf, type WriterTimers } from '../trailing-writer'

const manualTimers = () => {
  const scheduled = new Map<number, () => void>()
  let next = 0
  const timers: WriterTimers = {
    start: ({ run }) => {
      next += 1
      scheduled.set(next, run)
      return next
    },
    stop: (handle) => {
      scheduled.delete(handle as number)
    },
  }
  const fire = () => {
    for (const [handle, run] of [...scheduled]) {
      scheduled.delete(handle)
      run()
    }
  }
  return { timers, fire, pending: () => scheduled.size }
}

const writerOf = () => {
  const clock = manualTimers()
  const written: number[] = []
  const writer = trailingWriterOf<number>({
    delayMs: 1000,
    write: (value) => written.push(value),
    timers: clock.timers,
  })
  return { writer, written, clock }
}

describe('trailingWriterOf', () => {
  it('writes only the latest value once the delay passes', () => {
    const { writer, written, clock } = writerOf()
    writer.push(1)
    writer.push(2)
    writer.push(3)
    expect(written).toEqual([])
    clock.fire()
    expect(written).toEqual([3])
  })

  it('writes nothing when no value is pending', () => {
    const { writer, written, clock } = writerOf()
    writer.flush()
    clock.fire()
    expect(written).toEqual([])
  })

  it('flush writes the pending value now and stops the timer', () => {
    const { writer, written, clock } = writerOf()
    writer.push(1)
    writer.flush()
    expect(written).toEqual([1])
    expect(clock.pending()).toBe(0)
    writer.flush()
    expect(written).toEqual([1])
  })

  it('cancel drops the pending value', () => {
    const { writer, written, clock } = writerOf()
    writer.push(1)
    writer.cancel()
    clock.fire()
    expect(written).toEqual([])
  })

  it('schedules a new window after a write', () => {
    const { writer, written, clock } = writerOf()
    writer.push(1)
    clock.fire()
    writer.push(2)
    clock.fire()
    expect(written).toEqual([1, 2])
  })
})
