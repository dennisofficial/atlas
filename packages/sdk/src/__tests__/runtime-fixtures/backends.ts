import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { stampEvent, toEventId, toRunId, toThreadId, type EventDraft } from '@dltech/atlas-core'
import { describe } from 'bun:test'
import { Pool } from 'pg'

import type { ObservableRuntime } from '../../runtime'
import { postgresRuntime, sqliteRuntime } from '../../runtime/backends'

import { claimTests } from './suite-claims'
import { inboxTests } from './suite-inbox'
import { jobTests } from './suite-jobs'

export const runId = crypto.randomUUID().slice(0, 8)

export const threadOf = (name: string): string => `${runId}-${name}`

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

export const captured = async (fn: () => Promise<unknown>): Promise<unknown> => {
  try {
    await fn()
    return undefined
  } catch (error) {
    return error
  }
}

export const draft = (text: string): EventDraft => ({ type: 'user-said', text })

export const eventOf = (args: { threadId: string; seq: number; text: string }) =>
  stampEvent({
    draft: { type: 'user-said', text: args.text },
    envelope: {
      id: toEventId(`${args.threadId}-${args.seq}`),
      seq: args.seq,
      threadId: toThreadId(args.threadId),
      runId: toRunId(`${runId}-run`),
      depth: 0,
      at: '2026-12-16T00:00:00.000Z',
    },
  })

export type Backend = {
  readonly name: string
  readonly make: (leaseMs?: number) => ObservableRuntime
  readonly end: () => Promise<void>
}

const sqliteDir = await mkdtemp(join(tmpdir(), 'atlas-sdk-runtime-'))

export const sqlitePath = join(sqliteDir, 'runtime.sqlite')

export const sqliteBackend: Backend = {
  name: 'sqlite',
  make: (leaseMs) =>
    sqliteRuntime(leaseMs === undefined ? sqlitePath : { path: sqlitePath, leaseMs }),
  end: async () => undefined,
}

export const postgresPool = (): Pool | undefined => {
  const url = process.env.ATLAS_TEST_DATABASE_URL
  if (url === undefined || url === '') return undefined
  return new Pool({ connectionString: url })
}

export const postgresBackend = (pool: Pool): Backend => ({
  name: 'postgres',
  make: (leaseMs) => postgresRuntime(leaseMs === undefined ? { db: pool } : { db: pool, leaseMs }),
  end: async () => undefined,
})

export const suite = (backend: Backend): void => {
  describe(`${backend.name} runtime`, () => {
    claimTests(backend)
    inboxTests(backend)
    jobTests(backend)
  })
}
