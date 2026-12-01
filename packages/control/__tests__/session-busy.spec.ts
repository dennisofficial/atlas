import { beforeEach, describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { createRecordEventSchema, type PluginViewFold } from '@dltech/atlas-core'

import { sessionViewKeyFor } from '../src/session-view-key'
import { InMemoryControlStore } from '../src/testing/memory'
import {
  appendBodies,
  makeHarness,
  said,
  seedGranted,
  SESSION,
  THREAD,
  type Harness,
} from '../src/testing/conformance/support'

declare module '@dltech/atlas-core' {
  interface PluginEventBodies {
    'mcp-server-changed': {
      type: 'mcp-server-changed'
      row: { name: string; status: string; toolCount: number }
    }
  }
}

const mcpServerChangedSchema = z.object({
  type: z.literal('mcp-server-changed'),
  row: z.object({ name: z.string().min(1), status: z.string(), toolCount: z.number().int() }),
})

const changed = (name: string) =>
  ({
    type: 'mcp-server-changed',
    row: { name, status: 'failed', toolCount: 0 },
  }) as const

const failedRosterView: PluginViewFold<readonly string[]> = {
  name: 'roster',
  initial: [],
  fold: (state, event) =>
    event.type === 'mcp-server-changed' ? [...state, event.row.name] : state,
}

const composedHarness = (store: InMemoryControlStore): Harness =>
  makeHarness(store, createRecordEventSchema({ pluginBodies: [mcpServerChangedSchema] }), {
    pluginViews: [failedRosterView as PluginViewFold],
  })

describe('the session busy read', () => {
  let store: InMemoryControlStore

  beforeEach(() => {
    store = new InMemoryControlStore()
  })

  const seed = async (): Promise<Harness> => {
    const composed = composedHarness(store)
    const epoch = await seedGranted(composed)
    await appendBodies({
      harness: composed,
      epoch,
      bodies: [said('a'), changed('storybook')],
    })
    return composed
  }

  const storedKey = async (): Promise<string | null | undefined> =>
    store.transact(async (tx) => (await tx.readSessionView(SESSION))?.foldKey)

  const lagTheView = async (): Promise<void> => {
    await store.transact((tx) =>
      tx.writeSessionView({
        sessionId: SESSION,
        threadId: THREAD,
        atSeq: 0,
        foldKey: null,
        state: 'x',
      }),
    )
  }

  it('answers busy and view reads from a current view that a plane with the same plugin views wrote', async () => {
    const composed = await seed()
    const view = await composed.plane.readSessionView({ sessionId: SESSION, threadId: THREAD })
    const sibling = composedHarness(store)

    const busy = await sibling.plane.readSessionBusy({ sessionId: SESSION, threadId: THREAD })
    expect(busy.at).toBe(2)
    expect(busy.status.state).toBe(view.value.status.state)
    expect(busy.pluginViews['roster']).toEqual(['storybook'])
  })

  it('rewrites a view that a plane with other plugin views wrote under its own fold key', async () => {
    await seed()
    const core = makeHarness(
      store,
      createRecordEventSchema({ pluginBodies: [mcpServerChangedSchema] }),
    )

    const busy = await core.plane.readSessionBusy({ sessionId: SESSION, threadId: THREAD })
    expect(busy.at).toBe(2)
    expect(busy.pluginViews['roster']).toBeUndefined()
    expect(await storedKey()).toBe(sessionViewKeyFor([]))
  })

  it('still refuses to catch a view up over an event it cannot decode', async () => {
    await seed()
    await lagTheView()

    const core = makeHarness(store)
    await expect(
      core.plane.readSessionBusy({ sessionId: SESSION, threadId: THREAD }),
    ).rejects.toThrow('stored event thread-1:2 is invalid')
  })

  it('carries the plugin views the busy check counts shells and services from', async () => {
    const composed = await seed()
    await lagTheView()

    const busy = await composed.plane.readSessionBusy({ sessionId: SESSION, threadId: THREAD })
    expect(busy.at).toBe(2)
    expect(busy.pluginViews['roster']).toEqual(['storybook'])
  })
})
