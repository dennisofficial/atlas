import { beforeEach, describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { createRecordEventSchema, type PluginViewFold } from '@dltech/atlas-core'

import { InMemoryControlStore } from '../src/testing/memory'
import {
  createSessionParams,
  HOLDER_HOST,
  makeHarness,
  mint,
  SESSION,
  type Harness,
} from '../src/testing/conformance/support'

declare module '@dltech/atlas-core' {
  interface PluginEventBodies {
    'catalogue-changed': { type: 'catalogue-changed'; names: readonly string[] }
  }
}

const catalogueChangedSchema = z.object({
  type: z.literal('catalogue-changed'),
  names: z.array(z.string()),
})

const catalogueView: PluginViewFold<readonly string[]> = {
  name: 'catalogue',
  initial: [],
  fold: (state, event) => (event.type === 'catalogue-changed' ? event.names : state),
}

const PEER = 'peer-1'
const PEER_THREAD = 't-peer-1'

describe('archiving a spawned session whose log holds a plugin event', () => {
  let harness: Harness

  beforeEach(async () => {
    harness = makeHarness(
      new InMemoryControlStore(),
      createRecordEventSchema({ pluginBodies: [catalogueChangedSchema] }),
      { pluginViews: [catalogueView as PluginViewFold] },
    )
    await harness.plane.createSession(
      createSessionParams({ sessionId: SESSION, mainThreadId: 't-root', title: 'root session' }),
    )
    const spawned = await harness.plane.spawnPeer({
      spawnerSessionId: SESSION,
      sessionId: PEER,
      mainThreadId: PEER_THREAD,
      title: 'Peer session',
    })
    if ('refused' in spawned) throw new Error(spawned.refused)
    const { epoch } = await harness.plane.grant({ sessionId: PEER, hostId: HOLDER_HOST })
    const head = await harness.plane.head({ threadId: PEER_THREAD })
    const appended = await harness.plane.append({
      threadId: PEER_THREAD,
      epoch,
      events: mint({
        bodies: [{ type: 'workspace-prepared' }, { type: 'catalogue-changed', names: ['a'] }],
        epoch,
        from: head,
        threadId: PEER_THREAD,
      }),
    })
    if (!appended.ok) throw new Error(JSON.stringify(appended.refusal))
    await harness.plane.revoke({ sessionId: PEER, wantsHolder: false })
  })

  it('archives it with the plane composed schema and plugin views', async () => {
    await harness.plane.readSessionView({ sessionId: PEER, threadId: PEER_THREAD })

    const archived = await harness.plane.archiveSpawned({ fromSessionId: SESSION, sessionId: PEER })

    expect(archived).toMatchObject({ archived: true, already: false })
  })
})
