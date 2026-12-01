import { describe, expect, it } from 'bun:test'

import { COPY_FEEDBACK_MS, createCopyFeedback } from '../markdown/code-copy'
import { EMdBlock, parseMarkdown } from '../markdown/parse'

const deferred = () => {
  let resolve: () => void = () => undefined
  let reject: (error: unknown) => void = () => undefined
  const promise = new Promise<void>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

const createClock = () => {
  let now = 0
  let nextId = 1
  const pending: { id: number; at: number; callback: () => void }[] = []

  const timers = {
    setTimer: (callback: () => void, ms: number) => {
      const id = nextId
      nextId += 1
      pending.push({ id, at: now + ms, callback })
      return id
    },
    clearTimer: (handle: unknown) => {
      const index = pending.findIndex((timer) => timer.id === handle)
      if (index >= 0) {
        pending.splice(index, 1)
      }
    },
  }

  const advance = (ms: number) => {
    now += ms
    const due = pending.filter((timer) => timer.at <= now).sort((left, right) => left.at - right.at)
    for (const timer of due) {
      const index = pending.indexOf(timer)
      if (index >= 0) {
        pending.splice(index, 1)
      }
      timer.callback()
    }
  }

  return { timers, advance, pendingCount: () => pending.length }
}

const createFeedback = () => {
  const changes: boolean[] = []
  const clock = createClock()
  const feedback = createCopyFeedback({
    onChange: (copied) => changes.push(copied),
    timers: clock.timers,
  })
  return { changes, clock, feedback }
}

describe('copy feedback', () => {
  it('reports copied only once the write lands, then drops it after the window', async () => {
    const { changes, clock, feedback } = createFeedback()
    const write = deferred()
    feedback.setSource('const a = 1')
    feedback.copy({ value: 'const a = 1', write: () => write.promise })

    expect(changes).toEqual([])

    write.resolve()
    await write.promise

    expect(changes).toEqual([true])
    clock.advance(COPY_FEEDBACK_MS - 1)
    expect(changes).toEqual([true])
    clock.advance(1)
    expect(changes).toEqual([true, false])
  })

  it('does not report copied when the source changed while the write was pending', async () => {
    const { changes, feedback } = createFeedback()
    const write = deferred()
    feedback.setSource('const a = 1')
    feedback.copy({ value: 'const a = 1', write: () => write.promise })
    feedback.setSource('const b = 2')

    write.resolve()
    await write.promise

    expect(changes).toEqual([])
  })

  it('does not report copied when the same source came back after another value', async () => {
    const { changes, feedback } = createFeedback()
    const write = deferred()
    feedback.setSource('const a = 1')
    feedback.copy({ value: 'const a = 1', write: () => write.promise })
    feedback.setSource('const b = 2')
    feedback.setSource('const a = 1')

    write.resolve()
    await write.promise

    expect(changes).toEqual([])
  })

  it('ignores an earlier write that lands after a later one', async () => {
    const { changes, clock, feedback } = createFeedback()
    const first = deferred()
    const second = deferred()
    feedback.setSource('const a = 1')
    feedback.copy({ value: 'const a = 1', write: () => first.promise })
    feedback.copy({ value: 'const a = 1', write: () => second.promise })

    second.resolve()
    await second.promise
    first.resolve()
    await first.promise

    expect(changes).toEqual([true])
    clock.advance(COPY_FEEDBACK_MS)
    expect(changes).toEqual([true, false])
  })

  it('restarts the feedback window on a second successful copy', async () => {
    const { changes, clock, feedback } = createFeedback()
    const first = deferred()
    const second = deferred()
    feedback.setSource('const a = 1')
    feedback.copy({ value: 'const a = 1', write: () => first.promise })
    first.resolve()
    await first.promise

    clock.advance(1500)
    feedback.copy({ value: 'const a = 1', write: () => second.promise })
    second.resolve()
    await second.promise

    clock.advance(COPY_FEEDBACK_MS - 100)
    expect(changes).toEqual([true])
    clock.advance(100)
    expect(changes).toEqual([true, false])
  })

  it('never reports copied when the write rejects', async () => {
    const { changes, feedback } = createFeedback()
    const write = deferred()
    feedback.setSource('const a = 1')
    feedback.copy({ value: 'const a = 1', write: () => write.promise })

    write.reject(new Error('clipboard refused'))
    await write.promise.catch(() => undefined)

    expect(changes).toEqual([])
  })

  it('never reports copied when the write throws before returning a promise', () => {
    const { changes, clock, feedback } = createFeedback()
    feedback.setSource('const a = 1')
    feedback.copy({
      value: 'const a = 1',
      write: () => {
        throw new Error('no clipboard module')
      },
    })

    expect(changes).toEqual([])
    expect(clock.pendingCount()).toBe(0)
  })

  it('resets the feedback as soon as the source changes', async () => {
    const { changes, clock, feedback } = createFeedback()
    const write = deferred()
    feedback.setSource('const a = 1')
    feedback.copy({ value: 'const a = 1', write: () => write.promise })
    write.resolve()
    await write.promise

    feedback.setSource('const b = 2')

    expect(changes).toEqual([true, false])
    expect(clock.pendingCount()).toBe(0)
  })

  it('publishes nothing after it is disposed, and clears its timer', async () => {
    const { changes, clock, feedback } = createFeedback()
    const write = deferred()
    feedback.setSource('const a = 1')
    feedback.copy({ value: 'const a = 1', write: () => write.promise })

    feedback.dispose()
    write.resolve()
    await write.promise

    expect(changes).toEqual([])
    expect(clock.pendingCount()).toBe(0)
  })

  it('keeps a landed state still after it is disposed', async () => {
    const { changes, clock, feedback } = createFeedback()
    const write = deferred()
    feedback.setSource('const a = 1')
    feedback.copy({ value: 'const a = 1', write: () => write.promise })
    write.resolve()
    await write.promise

    feedback.dispose()
    clock.advance(COPY_FEEDBACK_MS)

    expect(changes).toEqual([true])
    expect(clock.pendingCount()).toBe(0)
  })

  it('writes the fenced source exactly, without the fence or the language label', () => {
    const [block] = parseMarkdown(
      ['```ts', 'const tabbed =\t1', '', '', 'const last = 2', '', '', '```'].join('\n'),
    )
    if (block?.type !== EMdBlock.Code) {
      throw new Error('expected a fenced code block')
    }

    const written: string[] = []
    const feedback = createCopyFeedback({ onChange: () => undefined })
    feedback.setSource(block.value)
    feedback.copy({
      value: block.value,
      write: (value) => {
        written.push(value)
      },
    })

    expect(written).toEqual(['const tabbed =\t1\n\n\nconst last = 2\n\n'])
    expect(written[0]).not.toContain('```')
  })
})
