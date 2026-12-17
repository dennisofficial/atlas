import { describe, expect, it } from 'bun:test'

import { SessionViews } from '../session-views'
import { systemHostTimers } from '../system-timers'

const SESSION = 'close-session'
const THREAD = 'close-thread'

describe('session views close', () => {
  it('settles only once the read it started has finished', async () => {
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let started = (): void => undefined
    const reading = new Promise<void>((resolve) => {
      started = resolve
    })
    const views = new SessionViews({
      read: async () => {
        started()
        await held
        throw new Error('the entry was dropped under the read')
      },
      timers: systemHostTimers,
      log: undefined,
    })
    views.add({
      id: 'sub-1',
      sessionId: SESSION,
      threadId: THREAD,
      protocolVersion: 3,
      send: () => undefined,
    })
    await reading
    let settled = false
    const closing = views.close().then(() => {
      settled = true
    })
    await Promise.resolve()
    expect(settled).toBe(false)
    release()
    await closing
    expect(settled).toBe(true)
  })
})
