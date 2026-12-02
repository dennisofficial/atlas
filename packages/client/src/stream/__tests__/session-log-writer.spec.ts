import { describe, expect, it } from 'bun:test'

import { memorySessionLog } from '../session-log'
import { createSessionLogWriter } from '../session-log-writer'
import { applyPage, EMPTY_WINDOW } from '../session-window'
import { headOf, mintUserEvents, settle } from './support'

const SESSION = 'session-1'
const events = mintUserEvents({ count: 1 })
const head = headOf(events)
const window = applyPage({ window: EMPTY_WINDOW, page: { events, head } })

describe('session log writer health', () => {
  it('counts a failed append attempt and resets the count after reading it', async () => {
    const log = memorySessionLog()
    let attempts = 0
    const writer = createSessionLogWriter({
      sessionId: SESSION,
      log: {
        ...log,
        appendPage: async (args) => {
          attempts += 1
          if (attempts === 1) throw new Error('quota exceeded')
          await log.appendPage(args)
        },
      },
    })
    writer.append({ events, head })
    await settle()
    await settle()

    expect(attempts).toBe(2)
    expect(writer.takeHealth()).toEqual({ writeFailures: 1, degraded: false })
    expect(writer.takeHealth()).toEqual({ writeFailures: 0, degraded: false })
  })

  it('counts both failed snapshot attempts and stays degraded without more writes', async () => {
    let attempts = 0
    const writer = createSessionLogWriter({
      sessionId: SESSION,
      log: {
        ...memorySessionLog(),
        saveSnapshot: async () => {
          attempts += 1
          throw new Error('storage unavailable')
        },
      },
    })
    writer.save({ window, completeFrom: 1 })
    await settle()
    await settle()

    expect(writer.takeHealth()).toEqual({ writeFailures: 2, degraded: true })
    writer.save({ window, completeFrom: 1 })
    await settle()
    expect(attempts).toBe(2)
    expect(writer.takeHealth()).toEqual({ writeFailures: 0, degraded: true })
  })
})

const failingOnce = (error: Error) => {
  const log = memorySessionLog()
  let attempts = 0
  return {
    log,
    failing: {
      ...log,
      appendPage: async (args: Parameters<typeof log.appendPage>[0]) => {
        attempts += 1
        if (attempts === 1) throw error
        await log.appendPage(args)
      },
    },
  }
}

const quotaError = (): Error => {
  const error = new Error('quota')
  error.name = 'QuotaExceededError'
  return error
}

describe('session log writer eviction', () => {
  it("keeps other sessions' logs when a write fails for a reason other than quota", async () => {
    const { log, failing } = failingOnce(new Error('transaction aborted'))
    await log.appendPage({ sessionId: 'other', events, head })
    const writer = createSessionLogWriter({ sessionId: SESSION, log: failing })

    writer.append({ events, head })
    await settle()
    await settle()

    expect([...(await log.listSessions())].sort()).toEqual(['other', SESSION])
  })

  it("keeps other sessions' logs when the store is out of quota", async () => {
    const { log, failing } = failingOnce(quotaError())
    await log.appendPage({ sessionId: 'other', events, head })
    const writer = createSessionLogWriter({ sessionId: SESSION, log: failing })

    writer.append({ events, head })
    await settle()
    await settle()

    expect([...(await log.listSessions())].sort()).toEqual(['other', SESSION])
    expect(
      (await log.readTail({ sessionId: SESSION, count: 10 })).map((event) => event.seq),
    ).toEqual([1])
  })

  it('reports a closed writer failure on the next writer that shares the tally', async () => {
    const writeFailures = { count: 0 }
    const { failing } = failingOnce(new Error('transaction aborted'))
    const closed = createSessionLogWriter({ sessionId: SESSION, log: failing, writeFailures })
    closed.append({ events, head })
    await settle()
    await settle()

    const next = createSessionLogWriter({
      sessionId: 'other',
      log: memorySessionLog(),
      writeFailures,
    })

    expect(next.takeHealth()).toEqual({ writeFailures: 1, degraded: false })
    expect(closed.takeHealth()).toEqual({ writeFailures: 0, degraded: false })
  })
})
