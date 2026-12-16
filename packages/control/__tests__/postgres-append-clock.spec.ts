import { describe, expect, it } from 'bun:test'

import type { LogHead, RecordEventBody, SessionViewState } from '@dltech/atlas-core'
import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { mint, said, SESSION, THREAD } from '../src/testing/conformance/support'

const testDb = useTestDatabase()

const store = (): PostgresControlStore => new PostgresControlStore(testDb().db)

const appendBodies = async (params: {
  plane: ControlPlane
  epoch: number
  bodies: readonly RecordEventBody[]
}): Promise<{ head: LogHead; statements: string[] }> => {
  const head = await params.plane.head({ threadId: THREAD })
  const events = mint({ bodies: params.bodies, epoch: params.epoch, from: head })
  const counter = countQueries()
  const outcome = await params.plane.append({ threadId: THREAD, epoch: params.epoch, events })
  const statements = counter.stop()
  if (!outcome.ok) throw new Error(`append refused: ${JSON.stringify(outcome.refusal)}`)
  return { head: outcome.head, statements }
}

const ISO_MILLIS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

describe('control append takes its clock from the opening statement (postgres)', () => {
  it('commits a one draft append in four statements when a view hook is wired', async () => {
    const observed: string[] = []
    const plane = new ControlPlane({
      store: store(),
      viewHooks: [
        {
          name: 'probe',
          handle: async ({ after, now }: { after: SessionViewState; now: string }) => {
            observed.push(now)
            expect(after.at).toBeGreaterThan(0)
          },
        },
      ],
    })
    await plane.createSession({
      sessionId: SESSION,
      userId: 'user-1',
      projectId: 'project-1',
      mainThreadId: THREAD,
    })
    const { epoch } = await plane.grant({ sessionId: SESSION, hostId: 9001 })
    await appendBodies({ plane, epoch, bodies: [said('warm')] })
    observed.length = 0
    const before = Date.now()

    const { head, statements } = await appendBodies({ plane, epoch, bodies: [said('one')] })

    expect(statements.map((statement) => statement.trim().split(/\s+/)[0])).toEqual([
      'BEGIN',
      'WITH',
      'WITH',
      'COMMIT',
    ])
    expect(head.seq).toBe(2)
    expect(observed).toHaveLength(1)
    const at = observed[0] as string
    expect(at).toMatch(ISO_MILLIS)
    expect(Date.parse(at)).toBeGreaterThanOrEqual(before - 5_000)
    expect(Date.parse(at)).toBeLessThanOrEqual(Date.now() + 5_000)
  })

  it('reports the opening clock on the opening the store hands the append', async () => {
    const plane = new ControlPlane({ store: store() })
    await plane.createSession({
      sessionId: SESSION,
      userId: 'user-1',
      projectId: 'project-1',
      mainThreadId: THREAD,
    })
    const opening = await store().transact((tx) => tx.openAppend(THREAD))
    const at = opening?.at as string
    expect(at).toMatch(ISO_MILLIS)
    expect(Date.now() - Date.parse(at)).toBeLessThan(60_000)
  })

  it('lets an injected clock override the database reading', async () => {
    const observed: string[] = []
    const plane = new ControlPlane({
      store: store(),
      clock: () => '2026-11-02T12:00:00.000Z',
      viewHooks: [
        {
          name: 'probe',
          handle: async ({ now }: { now: string }) => {
            observed.push(now)
          },
        },
      ],
    })
    await plane.createSession({
      sessionId: SESSION,
      userId: 'user-1',
      projectId: 'project-1',
      mainThreadId: THREAD,
    })
    const { epoch } = await plane.grant({ sessionId: SESSION, hostId: 9001 })
    await appendBodies({ plane, epoch, bodies: [said('warm')] })

    expect(observed).toEqual(['2026-11-02T12:00:00.000Z'])
  })

  it('leaves the transaction clock untouched for callers that did not open an append', async () => {
    const counter = countQueries()
    const reading = await store().transact((tx) => tx.now())
    const work = counter.stop().filter((statement) => !/^(BEGIN|COMMIT)$/i.test(statement.trim()))

    expect(work).toHaveLength(1)
    expect(work[0]?.trim().split(/\s+/)[0]).toBe('SELECT')
    expect(Date.now() - Date.parse(reading)).toBeLessThan(60_000)
  })
})
