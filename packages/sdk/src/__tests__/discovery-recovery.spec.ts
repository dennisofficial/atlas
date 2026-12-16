import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent, EToolApproval, ETurnStatus } from '../index'
import { EAgentStatus } from '../lifecycle'
import type { ObservableRuntime } from '../runtime'
import { sqliteRuntime } from '../runtime/backends'
import {
  draft,
  eventOf,
  postgresBackend,
  postgresPool,
  sleep,
  threadOf,
} from './runtime-fixtures/backends'

const pool = postgresPool()
if (pool !== undefined) {
  afterAll(async () => {
    await pool.end()
  })
}

type Rig = { runtime: ObservableRuntime; cleanup: () => Promise<void> }

const freshSqlite = async (leaseMs?: number): Promise<Rig> => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-sdk-discovery-'))
  const path = join(dir, 'threads.sqlite')
  const runtime = sqliteRuntime(leaseMs === undefined ? path : { path, leaseMs })
  return {
    runtime,
    cleanup: async () => {
      await runtime.close()
      await rm(dir, { recursive: true, force: true })
    },
  }
}

const idsOf = (page: { threads: readonly { threadId: string }[] }): readonly string[] =>
  page.threads.map((thread) => thread.threadId)

describe('recoverable thread discovery', () => {
  test('lists a thread with pending input and no owner', async () => {
    const { runtime, cleanup } = await freshSqlite()
    const thread = threadOf('disc-pending')
    try {
      await runtime.enqueue({ threadId: thread, draft: draft('go') })
      const page = await runtime.discover()
      expect(idsOf(page)).toEqual([thread])
      expect(page.threads[0]?.status.status).toBe(EAgentStatus.Recoverable)
      expect(page.next).toBeUndefined()
    } finally {
      await cleanup()
    }
  })

  test('skips a thread whose lease is still live', async () => {
    const { runtime, cleanup } = await freshSqlite()
    const thread = threadOf('disc-live')
    try {
      await runtime.enqueue({ threadId: thread, draft: draft('go') })
      const lease = await runtime.claim(thread)
      try {
        expect(idsOf(await runtime.discover())).toEqual([])
      } finally {
        await lease.release()
      }
    } finally {
      await cleanup()
    }
  })

  test('recovers a crashed thread once its lease expires', async () => {
    const { runtime, cleanup } = await freshSqlite(150)
    const thread = threadOf('disc-crash')
    try {
      await runtime.enqueue({ threadId: thread, draft: draft('go') })
      await runtime.claim(thread)
      expect(idsOf(await runtime.discover())).toEqual([])
      await sleep(400)
      const page = await runtime.discover()
      expect(idsOf(page)).toEqual([thread])
      expect(page.threads[0]?.status.status).toBe(EAgentStatus.Recoverable)
    } finally {
      await cleanup()
    }
  })

  test('recovers a thread whose input was consumed before the worker crashed', async () => {
    const { runtime, cleanup } = await freshSqlite()
    const thread = threadOf('disc-consumed')
    try {
      const id = await runtime.enqueue({ threadId: thread, draft: draft('go') })
      const lease = await runtime.claim(thread)
      await lease.append({
        events: [eventOf({ threadId: thread, seq: 1, text: 'go' })],
        consumed: [id],
      })
      await lease.release()

      const page = await runtime.discover()
      expect(idsOf(page)).toEqual([thread])
      expect(page.threads[0]?.status).toMatchObject({
        status: EAgentStatus.Recoverable,
        pendingInputs: 0,
      })
    } finally {
      await cleanup()
    }
  })

  test('skips a thread a worker paused on purpose', async () => {
    const { runtime, cleanup } = await freshSqlite()
    const thread = threadOf('disc-paused')
    try {
      await runtime.enqueue({ threadId: thread, draft: draft('go') })
      const lease = await runtime.claim(thread)
      await lease.mark?.({ status: EAgentStatus.Paused, pendingAtPause: 1 })
      await lease.release()
      expect(idsOf(await runtime.discover())).toEqual([])
    } finally {
      await cleanup()
    }
  })

  test('skips a thread that is waiting for an approval decision', async () => {
    const { runtime, cleanup } = await freshSqlite()
    const thread = threadOf('disc-approval')
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'write', input: { path: 'a' } }] },
    ])
    try {
      const agent = createAgent({
        runtime,
        threadId: thread,
        model,
        tools: {
          write: tool({
            inputSchema: z.object({ path: z.string() }),
            execute: async () => 'wrote',
          }),
        },
        toolApproval: { write: EToolApproval.UserApproval },
        analytics: false,
      })
      expect((await agent.send('write it')).status).toBe(ETurnStatus.Paused)
      await runtime.enqueue({ threadId: thread, draft: draft('next message') })
      expect((await runtime.status(thread)).status).toBe(EAgentStatus.AwaitingApproval)
      expect(idsOf(await runtime.discover())).toEqual([])
    } finally {
      await cleanup()
    }
  })

  test('pages through recoverable threads with a bounded cursor', async () => {
    const { runtime, cleanup } = await freshSqlite()
    const prefix = threadOf('disc-page')
    const threads = [`${prefix}-a`, `${prefix}-b`, `${prefix}-c`]
    try {
      for (const thread of threads) await runtime.enqueue({ threadId: thread, draft: draft('go') })

      const first = await runtime.discover({ limit: 2 })
      expect(idsOf(first)).toEqual(threads.slice(0, 2))
      expect(first.next).toBe(threads[1])

      const second = await runtime.discover({ limit: 2, after: first.next })
      expect(idsOf(second)).toEqual(threads.slice(2))
      expect(second.next).toBeUndefined()
    } finally {
      await cleanup()
    }
  })

  test('does not spend a page on settled history unless new input arrives', async () => {
    const { runtime, cleanup } = await freshSqlite()
    try {
      const threadId = 'a'
      const agent = createAgent({ threadId, runtime, model: new ScriptedModel([{ text: 'done' }]) })
      await agent.send('start')
      await runtime.enqueue({ threadId: 'b', draft: draft('new') })
      expect(idsOf(await runtime.discover({ limit: 1 }))).toEqual(['b'])
      await agent.enqueue('again')
      expect(idsOf(await runtime.discover({ limit: 1 }))).toEqual(['a'])
    } finally {
      await cleanup()
    }
  })

  test('rejects a limit outside its range', async () => {
    const { runtime, cleanup } = await freshSqlite()
    try {
      await expect(runtime.discover({ limit: 0 })).rejects.toBeInstanceOf(RangeError)
      await expect(runtime.discover({ limit: 501 })).rejects.toBeInstanceOf(RangeError)
    } finally {
      await cleanup()
    }
  })

  if (pool !== undefined) {
    const postgres = () => postgresBackend(pool).make()

    test('postgres discovers a recoverable thread and skips a live one', async () => {
      const runtime = postgres()
      const ready = threadOf('disc-pg-ready')
      const busy = threadOf('disc-pg-busy')
      try {
        await runtime.enqueue({ threadId: ready, draft: draft('go') })
        await runtime.enqueue({ threadId: busy, draft: draft('go') })
        const lease = await runtime.claim(busy)
        try {
          const page = await runtime.discover({ after: threadOf('disc-pg'), limit: 500 })
          const listed = idsOf(page)
          expect(listed).toContain(ready)
          expect(listed).not.toContain(busy)
          expect(page.threads.find((thread) => thread.threadId === ready)?.status.status).toBe(
            EAgentStatus.Recoverable,
          )
        } finally {
          await lease.release()
        }
      } finally {
        await runtime.close()
      }
    })
  }
})
