import { describe, expect, it } from 'bun:test'
import type { PluginViewFold } from '@dltech/atlas-core'

import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { decodeViewState } from '../src/session-view-codec'
import {
  createSessionParams,
  HOLDER_HOST,
  mint,
  said,
  SESSION,
  THREAD,
  USER,
} from '../src/testing/conformance/support'

const testDb = useTestDatabase()

const PROSE = 'p'.repeat(240_000)

const CREW: PluginViewFold = {
  name: 'crew',
  initial: { prose: '' },
  fold: () => ({ prose: PROSE }),
}

const store = (): PostgresControlStore => new PostgresControlStore(testDb().db)

const seed = async (): Promise<{ plane: ControlPlane; epoch: number }> => {
  const plane = new ControlPlane({ store: store(), pluginViews: [CREW] })
  await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
  const { epoch } = await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })
  return { plane, epoch }
}

const append = async (args: {
  plane: ControlPlane
  epoch: number
  text: string
}): Promise<void> => {
  const head = await args.plane.head({ threadId: THREAD })
  const outcome = await args.plane.append({
    threadId: THREAD,
    epoch: args.epoch,
    events: mint({ bodies: [said(args.text)], epoch: args.epoch, from: head }),
  })
  if (!outcome.ok) throw new Error(`append refused: ${JSON.stringify(outcome.refusal)}`)
}

const fullStateOf = async (): Promise<string> => {
  const row = await store().transact((tx) => tx.readSessionView(SESSION))
  if (row === undefined) throw new Error('no stored view')
  return row.state
}

const digestStateOf = async (): Promise<string> => {
  const read = await store().transact((tx) =>
    tx.readDigestViews({ sessionIds: [SESSION], threadIds: [THREAD] }),
  )
  const [row] = read.views
  if (row === undefined) throw new Error('no digest view')
  return row.state
}

const digestOf = async (plane: ControlPlane) => {
  const digests = await plane.listSessionDigests({ userId: USER, limit: 10, withView: true })
  return digests.find((row) => row.sessionId === SESSION)?.view
}

const stampsAgree = async (): Promise<boolean> => {
  const { rows } = await testDb().pool.query<{ agrees: boolean }>(
    `SELECT "digestAt" = "updatedAt" AS agrees FROM "SessionView" WHERE "sessionId" = $1`,
    [SESSION],
  )
  return rows[0]?.agrees === true
}

const parsed = (text: string): Record<string, unknown> => JSON.parse(text)

describe('digest view copy (postgres)', () => {
  it('serves a digest state without plugin views and keeps them in the full state', async () => {
    const { plane, epoch } = await seed()
    await append({ plane, epoch, text: 'hello' })
    await append({ plane, epoch, text: 'again' })

    const full = await fullStateOf()
    const small = await digestStateOf()

    expect(full.length).toBeGreaterThan(200_000)
    expect(small.length).toBeLessThan(4_096)
    expect(parsed(small)).toEqual({ ...parsed(full), pluginViews: {} })
    expect(decodeViewState(full)?.pluginViews.crew).toEqual({ prose: PROSE })
    expect(small).not.toContain(PROSE.slice(0, 64))
  }, 30_000)

  it('keeps the full state on open and on a following append', async () => {
    const { plane, epoch } = await seed()
    await append({ plane, epoch, text: 'hello' })
    const before = await store().transact((tx) => tx.openAppend(THREAD))
    expect(before?.view?.state).toBe(await fullStateOf())

    await append({ plane, epoch, text: 'next' })

    const after = await store().transact((tx) => tx.openAppend(THREAD))
    expect(decodeViewState(after?.view?.state ?? '')?.pluginViews.crew).toEqual({ prose: PROSE })
  }, 30_000)

  it('stamps digestAt with updatedAt on both write paths', async () => {
    const { plane, epoch } = await seed()
    await append({ plane, epoch, text: 'hello' })
    expect(await stampsAgree()).toBe(true)

    const stored = await store().transact((tx) => tx.readSessionView(SESSION))
    if (stored === undefined) throw new Error('no stored view')
    await store().transact((tx) => tx.writeSessionView(stored))

    expect(await stampsAgree()).toBe(true)
    expect(parsed(await digestStateOf())).toEqual({
      ...parsed(await fullStateOf()),
      pluginViews: {},
    })
  }, 30_000)

  it('serves the full state when an old-style writer moves updatedAt alone', async () => {
    const { plane, epoch } = await seed()
    await append({ plane, epoch, text: 'hello' })
    const replaced = JSON.stringify({ ...parsed(await fullStateOf()), marker: 'old-writer' })
    await testDb().pool.query(
      `UPDATE "SessionView"
         SET "state" = $2, "updatedAt" = "updatedAt" + interval '1 second'
         WHERE "sessionId" = $1`,
      [SESSION, replaced],
    )

    expect(await digestStateOf()).toBe(replaced)
  }, 30_000)

  it('serves the full state when the digest columns are null', async () => {
    const { plane, epoch } = await seed()
    await append({ plane, epoch, text: 'hello' })
    await testDb().pool.query(
      `UPDATE "SessionView" SET "digestState" = NULL, "digestAt" = NULL WHERE "sessionId" = $1`,
      [SESSION],
    )

    expect(await digestStateOf()).toBe(await fullStateOf())
  }, 30_000)

  it('computes the same digest from the small copy and from the full state', async () => {
    const { plane, epoch } = await seed()
    await append({ plane, epoch, text: 'hello' })
    const small = await digestOf(plane)

    await testDb().pool.query(
      `UPDATE "SessionView" SET "digestState" = NULL, "digestAt" = NULL WHERE "sessionId" = $1`,
      [SESSION],
    )
    const full = await digestOf(plane)

    expect(small).not.toBeNull()
    expect(full).toEqual(small)
  }, 30_000)
})
