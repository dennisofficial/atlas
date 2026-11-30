import { afterAll, describe, expect, it } from 'bun:test'
import pg from 'pg'

import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'
import { PG_PRESENCE_LOCK_NAMESPACE } from '@dltech/atlas-protocol'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { createSessionParams } from '../src/testing/conformance/support'

const testDb = useTestDatabase()
const clients: pg.Client[] = []

afterAll(async () => {
  for (const client of clients.splice(0)) await client.end().catch(() => undefined)
})

const holdPresence = async (hostId: number): Promise<void> => {
  const client = new pg.Client(testDb().url)
  clients.push(client)
  await client.connect()
  await client.query('SELECT pg_advisory_lock($1, $2)', [PG_PRESENCE_LOCK_NAMESPACE, hostId])
}

const NOW = '2026-11-30T12:00:00.000Z'

const claimStatements = async (params: {
  hostId: number
  prefix: string
  sessions: number
}): Promise<{ statements: string[]; claimed: number }> => {
  const plane = new ControlPlane({
    store: new PostgresControlStore(testDb().db),
    clock: () => NOW,
  })
  await holdPresence(params.hostId)
  for (let index = 0; index < params.sessions; index += 1) {
    await plane.createSession(
      createSessionParams({
        sessionId: `${params.prefix}-${index}`,
        mainThreadId: `${params.prefix}-thread-${index}`,
      }),
    )
  }
  const counter = countQueries()
  const batch = await plane.claimNext({ hostId: params.hostId, limit: 25 })
  return { statements: counter.stop(), claimed: batch.leases.length }
}

describe('claim transaction statements (postgres)', () => {
  it('claims a batch in the same number of statements as a single session', async () => {
    const one = await claimStatements({ hostId: 601, prefix: 'cs-one', sessions: 1 })
    expect(one.claimed).toBe(1)
    await testDb().db.orm.public.Lease.where({ holderHostId: 601 }).updateAndCount({
      holderHostId: null,
      wantsHolder: false,
    })
    const many = await claimStatements({ hostId: 602, prefix: 'cs-many', sessions: 12 })
    expect(many.claimed).toBe(12)
    expect(many.statements.length).toBe(one.statements.length)
    expect(many.statements.length).toBeLessThanOrEqual(6)
  })

  it('writes epoch, attempts and retryAfter of every claimed lease', async () => {
    const result = await claimStatements({ hostId: 603, prefix: 'cs-fields', sessions: 3 })
    expect(result.claimed).toBe(3)
    const rows = await testDb().db.orm.public.Lease.where({ holderHostId: 603 }).all()
    expect(rows.length).toBe(3)
    for (const row of rows) {
      expect(row.epoch).toBe(1)
      expect(row.attempts).toBe(1)
      expect(row.wantsHolder).toBe(false)
      expect(row.retryAfter?.toISOString()).toBe('2026-11-30T12:00:01.000Z')
    }
  })
})
