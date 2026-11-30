import { afterAll, beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { createDb } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import {
  chainEvents,
  encodeHostState,
  EMessageOrigin,
  foldHostState,
  initialHostState,
  chainHash,
  toRunId,
  toThreadId,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { RecordCache } from '@dltech/atlas-host'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'

import { hostFoldVersionOf } from '../host-fold-version'
import { composedPluginsOf, controlEventSchema, hostViewsOfComposed } from '../registered-plugins'
import { LocalSandboxProvider } from '../testing/local-sandbox-provider'
import {
  CollectingLog,
  E2E_SECRET,
  makeHolder,
  makeInMemoryBus,
  makePresence,
  waitForSeq,
} from './e2e-support'

const testDb = useTestDatabase()

const pluginEnv = () => ({
  jinaApiKey: undefined,
  databaseUrl: testDb().url,
  secretsEncryptionKey: 'k'.repeat(64),
})

const bus = makeInMemoryBus()

const SESSION = 'plugin-turn-path'
const THREAD = `thread-${SESSION}`
const HISTORY = 700

const historyOf = (): RecordEventBody[] => [
  ...Array.from({ length: HISTORY }, (_, index) =>
    index % 2 === 0
      ? ({ type: 'user-said', text: `earlier ask ${index}` } as const)
      : ({
          type: 'assistant-said',
          parts: [{ type: 'text', text: `earlier reply ${index}` }],
        } as const),
  ),
  { type: 'rotated', handoff: 'carried over' },
  { type: 'user-said', text: 'a fresh ask after the rotation' },
  { type: 'assistant-said', parts: [{ type: 'text', text: 'a fresh reply' }] },
]

describe('a turn with the registered production plugins', () => {
  const sandbox = new LocalSandboxProvider({ daemonSecret: E2E_SECRET })
  let plane: ControlPlane

  beforeEach(async () => {
    bus.reset()
    plane = new ControlPlane({
      store: new PostgresControlStore(createDb(testDb().pool)),
      eventSchema: controlEventSchema,
      pluginViews: composedPluginsOf(pluginEnv()).views,
    })
  })

  afterAll(async () => {
    await sandbox.stopAll()
  })

  it('reaches its first model request on a checkpointed thread without reading the whole log', async () => {
    const plugins = composedPluginsOf(pluginEnv())
    const views = hostViewsOfComposed(plugins)
    await plane.createSession({
      sessionId: SESSION,
      userId: 'user-1',
      projectId: 'proj-1',
      mainThreadId: THREAD,
    })
    const { epoch } = await plane.grant({ sessionId: SESSION, hostId: 2_000_000_200 })
    const events = chainEvents({
      threadId: toThreadId(THREAD),
      runId: toRunId('seed-history'),
      epoch,
      at: new Date().toISOString(),
      bodies: historyOf(),
      from: await plane.head({ threadId: THREAD }),
    })
    const outcome = await plane.append({ threadId: THREAD, epoch, events })
    if (!outcome.ok) throw new Error(`seeding the history was refused: ${JSON.stringify(outcome)}`)
    await plane.revoke({ sessionId: SESSION, wantsHolder: true })
    await writeCheckpoint({ plane, events, views, epoch })
    await plane.post({
      sessionId: SESSION,
      kind: INBOX_KIND_MESSAGE,
      payload: JSON.stringify({ text: 'answer from the checkpoint', via: EMessageOrigin.Operator }),
    })

    let wholeLogReads = 0
    const fullEvents = RecordCache.prototype.fullEvents
    RecordCache.prototype.fullEvents = function (this: RecordCache) {
      wholeLogReads += 1
      return fullEvents.call(this)
    }
    const log = new CollectingLog()
    const holder = makeHolder({
      presence: makePresence({ url: testDb().url, label: 'host-views' }),
      plane,
      bus,
      sandbox,
      log,
      plugins,
      scripts: { [SESSION]: [{ text: 'answered without reading the log' }] },
    })
    try {
      await holder.start()
      await bus.wake(SESSION)
      const rows = await waitForSeq({
        plane,
        threadId: THREAD,
        want: (all) => all.some((row) => row.type === 'turn-ended'),
      })
      expect(rows.some((row) => row.type === 'turn-ended')).toBe(true)
      const claimed = log.entries.find((entry) => entry.message === 'claimed the record')
      expect(claimed?.data).toMatchObject({ path: 'checkpoint' })
      expect(wholeLogReads).toBe(0)
    } catch (error) {
      throw new Error(`${String(error)}\n${log.dump('host')}`)
    } finally {
      RecordCache.prototype.fullEvents = fullEvents
      holder.discard()
    }
  }, 90_000)
})

const writeCheckpoint = async (args: {
  plane: ControlPlane
  events: readonly RecordEvent[]
  views: ReturnType<typeof hostViewsOfComposed>
  epoch: number
}): Promise<void> => {
  const state = foldHostState({
    state: { ...initialHostState, threadId: THREAD },
    events: args.events,
    views: args.views,
  })
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error('the seeded state is oversize')
  const head = args.events[args.events.length - 1] as RecordEvent
  const result = await args.plane.writeCheckpoint({
    threadId: THREAD,
    atSeq: head.seq,
    headHash: chainHash(head),
    foldVersion: hostFoldVersionOf(args.views),
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    pendingInputs: 0,
    owesEnding: false,
    epoch: args.epoch,
  })
  if (result.refusal !== undefined) throw new Error(`checkpoint refused: ${result.refusal}`)
}
