import { describe, expect, it } from 'bun:test'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'

import { createIndexedDbSessionLog } from '../indexed-db-session-log'
import type { IdbFactory, IdbKeyRangeFactory } from '../indexed-db-types'
import { memorySessionLog } from '../session-log'
import { createSessionLogWriter } from '../session-log-writer'
import { applyPage, EMPTY_WINDOW } from '../session-window'
import { headOf, mintEvents, mintUserEvents, settle, userSaid } from './support'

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
    expect(writer.takeHealth()).toEqual({ writeFailures: 1, degraded: false, writeError: 'Error' })
    expect(writer.takeHealth()).toEqual({ writeFailures: 0, degraded: false })
  })

  it('reports the first failure name once without its message or a longer prefix', async () => {
    let attempts = 0
    const writer = createSessionLogWriter({
      sessionId: SESSION,
      log: {
        ...memorySessionLog(),
        appendPage: async () => {
          attempts += 1
          throw Object.assign(new DOMException('the quota was exceeded', 'QuotaExceededError'), {
            longName: 'a'.repeat(120),
          })
        },
      },
    })
    writer.append({ events, head })
    await settle()
    await settle()

    expect(attempts).toBe(2)
    expect(writer.takeHealth()).toEqual({
      writeFailures: 2,
      degraded: true,
      writeError: 'QuotaExceededError',
    })
    expect(writer.takeHealth()).toEqual({ writeFailures: 0, degraded: true })
  })

  it('names a failure that carries no error object as unknown', async () => {
    const writer = createSessionLogWriter({
      sessionId: SESSION,
      log: { ...memorySessionLog(), appendPage: () => Promise.reject('storage gone') },
    })
    writer.append({ events, head })
    await settle()
    await settle()

    expect(writer.takeHealth()).toEqual({
      writeFailures: 2,
      degraded: true,
      writeError: 'unknown',
    })
  })

  it('truncates a long failure name to 64 characters', async () => {
    const long = Object.assign(new Error('quota'), { name: 'Q'.repeat(120) })
    const { failing } = failingOnce(long)
    const writer = createSessionLogWriter({ sessionId: SESSION, log: failing })

    writer.append({ events, head })
    await settle()
    await settle()

    expect(writer.takeHealth()).toEqual({
      writeFailures: 1,
      degraded: false,
      writeError: 'Q'.repeat(64),
    })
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

    expect(writer.takeHealth()).toEqual({ writeFailures: 2, degraded: true, writeError: 'Error' })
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

    expect(next.takeHealth()).toEqual({ writeFailures: 1, degraded: false, writeError: 'Error' })
    expect(closed.takeHealth()).toEqual({ writeFailures: 0, degraded: false })
  })
})

const indexedLog = () =>
  createIndexedDbSessionLog({
    factory: new IDBFactory() as unknown as IdbFactory,
    keyRanges: IDBKeyRange as unknown as IdbKeyRangeFactory,
  })

const replacementOf = (count: number, prefix: string) =>
  mintEvents({
    bodies: Array.from({ length: count }, (_, index) => userSaid(`${prefix}${index}`)),
  })

const drain = async (): Promise<void> => {
  for (let turn = 0; turn < 4; turn += 1) {
    await new Promise<void>((done) => setTimeout(done, 0))
  }
}

const appendAndSave = async (args: {
  writer: ReturnType<typeof createSessionLogWriter>
  events: ReturnType<typeof mintUserEvents>
}) => {
  args.writer.append({ events: args.events, head: headOf(args.events) })
  await drain()
  args.writer.save({
    window: applyPage({
      window: EMPTY_WINDOW,
      page: { events: args.events, head: headOf(args.events) },
    }),
    completeFrom: 1,
  })
  await drain()
}

describe('the session log writer head', () => {
  it('starts a fresh head when a dropped log is replaced by a shorter one', async () => {
    const log = indexedLog()
    const writer = createSessionLogWriter({ sessionId: SESSION, log })

    await appendAndSave({ writer, events: mintUserEvents({ count: 100 }) })
    writer.drop()
    await drain()

    const replacement = replacementOf(20, 'r')
    await appendAndSave({ writer, events: replacement })

    const snapshot = await log.loadSnapshot(SESSION)
    expect(snapshot?.cursor).toEqual(headOf(replacement))
    expect(
      await log.readRange({ sessionId: SESSION, fromSeq: 1, toSeq: snapshot?.cursor?.seq ?? 0 }),
    ).toHaveLength(20)
  })

  it('keeps the replacement head when a forked log keeps the same length', async () => {
    const log = indexedLog()
    const writer = createSessionLogWriter({ sessionId: SESSION, log })

    await appendAndSave({ writer, events: mintUserEvents({ count: 100 }) })
    writer.drop()
    await drain()

    const replacement = replacementOf(100, 'r')
    await appendAndSave({ writer, events: replacement })

    expect((await log.loadSnapshot(SESSION))?.cursor).toEqual(headOf(replacement))
  })
})
