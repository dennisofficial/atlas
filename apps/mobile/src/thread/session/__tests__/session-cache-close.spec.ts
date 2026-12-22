import { afterEach, describe, expect, it } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createSqliteSessionLog, type SqliteExecutor } from '@dltech/atlas-client/stream'
import { mintUserEvents } from '@dltech/atlas-client/stream-fixture'

import { closeQueuedLog, queuedSessionLog } from '../session-cache-queue'

type Gate = { reached: Promise<void>; release: () => void; arrive: () => Promise<void> }

const gateOf = (): Gate => {
  let arrived = () => {}
  let release = () => {}
  const reached = new Promise<void>((resolve) => {
    arrived = resolve
  })
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  return {
    reached,
    release,
    arrive: () => {
      arrived()
      return released
    },
  }
}

const connectionOf = (args: { path: string; pauseAfterFirstWrite?: Gate }) => {
  const db = new Database(args.path)
  let paused = false
  const executor: SqliteExecutor & { closeAsync(): Promise<void> } = {
    execAsync: async (sql) => {
      db.exec(sql)
    },
    runAsync: async (sql, ...params) => {
      const statement = db.prepare(sql)
      try {
        statement.run(...params)
      } finally {
        statement.finalize()
      }
      if (args.pauseAfterFirstWrite === undefined || paused) return
      paused = true
      await args.pauseAfterFirstWrite.arrive()
    },
    getAllAsync: async (sql, ...params) => {
      const statement = db.prepare(sql)
      try {
        return statement.all(...params)
      } finally {
        statement.finalize()
      }
    },
    withTransactionAsync: async (run) => {
      db.exec('BEGIN')
      try {
        await run()
        db.exec('COMMIT')
      } catch (error) {
        if (db.inTransaction) db.exec('ROLLBACK')
        throw error
      }
    },
    closeAsync: async () => {
      db.close()
    },
  }
  return executor
}

const headAt = (seq: number) => ({ seq, hash: `h${seq}` })

const directories: string[] = []

const databasePath = (): string => {
  const directory = mkdtempSync(join(tmpdir(), 'session-cache-close-'))
  directories.push(directory)
  return join(directory, 'atlas-sessions.db')
}

const preparedLog = async (db: SqliteExecutor) => {
  const log = createSqliteSessionLog({ db, createStoreId: () => 'store' })
  await log.prepare()
  return log
}

const writeOpenWhenReloaded = async (path: string) => {
  const gate = gateOf()
  const oldRuntime = connectionOf({ path, pauseAfterFirstWrite: gate })
  const queued = queuedSessionLog(await preparedLog(oldRuntime))
  void queued
    .appendPage({ sessionId: 's1', events: mintUserEvents({ count: 2 }), head: headAt(2) })
    .catch(() => undefined)
  await gate.reached
  return { gate, oldRuntime, queued }
}

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('closing the session cache before a JS reload', () => {
  it('locks the next runtime out when the old connection is left mid-write', async () => {
    const path = databasePath()
    await writeOpenWhenReloaded(path)

    const newRuntime = await preparedLog(connectionOf({ path }))

    await expect(
      newRuntime.appendPage({
        sessionId: 's2',
        events: mintUserEvents({ count: 1 }),
        head: headAt(1),
      }),
    ).rejects.toThrow('database is locked')
  })

  it('releases the lock when a write never finishes before the reload', async () => {
    const path = databasePath()
    const { oldRuntime, queued } = await writeOpenWhenReloaded(path)

    await closeQueuedLog({
      log: queued,
      closeDatabase: () => oldRuntime.closeAsync(),
      drainTimeoutMs: 10,
    })
    const newRuntime = await preparedLog(connectionOf({ path }))
    const events = mintUserEvents({ count: 1 })
    await newRuntime.appendPage({ sessionId: 's2', events, head: headAt(1) })

    expect(await newRuntime.readTail({ sessionId: 's2', count: 10 })).toEqual(events)
  })

  it('lets the in-flight write commit before it closes', async () => {
    const path = databasePath()
    const { gate, oldRuntime, queued } = await writeOpenWhenReloaded(path)

    const closing = closeQueuedLog({
      log: queued,
      closeDatabase: () => oldRuntime.closeAsync(),
      drainTimeoutMs: 1_000,
    })
    gate.release()
    await closing
    const newRuntime = await preparedLog(connectionOf({ path }))

    expect(await newRuntime.readTail({ sessionId: 's1', count: 10 })).toHaveLength(2)
  })
})
