import { describe, expect, it } from 'bun:test'

import { oneRunAtATime } from '../run-guard'

const pending = () => {
  let finish: () => void = () => {}
  let fail: (error: Error) => void = () => {}
  const done = new Promise<void>((resolve, reject) => {
    finish = resolve
    fail = reject
  })
  return { done, finish, fail }
}

const counted = (done: Promise<void>) => {
  const started: number[] = []
  const request = () => {
    started.push(1)
    return done
  }
  return { request, started }
}

describe('oneRunAtATime', () => {
  it('ignores a second start of the same routine while the first is on its way', async () => {
    const guard = oneRunAtATime()
    const first = pending()
    const { request, started } = counted(first.done)

    const running = guard({ key: 'rt-1', request })
    await guard({ key: 'rt-1', request })

    expect(started).toHaveLength(1)
    first.finish()
    await running
    await guard({ key: 'rt-1', request })
    expect(started).toHaveLength(2)
  })

  it('lets another routine start meanwhile', () => {
    const guard = oneRunAtATime()
    const { request, started } = counted(pending().done)

    void guard({ key: 'rt-1', request })
    void guard({ key: 'rt-2', request })

    expect(started).toHaveLength(2)
  })

  it('frees the routine when the request fails', async () => {
    const guard = oneRunAtATime()
    const first = pending()
    const { request, started } = counted(first.done)

    const running = guard({ key: 'rt-1', request })
    first.fail(new Error('offline'))
    await expect(running).rejects.toThrow('offline')
    await expect(guard({ key: 'rt-1', request })).rejects.toThrow('offline')

    expect(started).toHaveLength(2)
  })
})
