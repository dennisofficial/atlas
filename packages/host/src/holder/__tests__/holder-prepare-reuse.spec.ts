import { describe, expect, it } from 'bun:test'

import {
  chainEvents,
  toRunId,
  toThreadId,
  type PreparedOn,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID } from './holder-rig'

type Rig = Awaited<ReturnType<typeof makeRig>>

const seedLog = async (args: { rig: Rig; bodies: RecordEventBody[] }): Promise<void> => {
  const { rig } = args
  const { epoch } = await rig.plane.grant({ sessionId: SESSION, hostId: 9001 })
  const outcome = await rig.plane.append({
    threadId: THREAD_ID,
    epoch,
    events: chainEvents({
      threadId: toThreadId(THREAD_ID),
      runId: toRunId('seed-run'),
      epoch,
      at: new Date(0).toISOString(),
      bodies: args.bodies,
      from: await rig.plane.head({ threadId: THREAD_ID }),
    }),
  })
  if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
  await rig.plane.revoke({ sessionId: SESSION, wantsHolder: false })
}

const typesOf = async (rig: Rig): Promise<string[]> =>
  (await rig.events()).map((event) => event.type)

const instancesOf = async (rig: Rig): Promise<(string | undefined)[]> =>
  (await rig.events())
    .filter((event) => event.type === 'workspace-prepared')
    .map((event) => event.instanceId)

const answered = (rig: Rig): Promise<boolean> =>
  flushUntil({ check: async () => (await typesOf(rig)).includes('assistant-said') })

describe('prepare of an already prepared workspace', () => {
  it('hands the runtime the instance the record was prepared on', async () => {
    let seen: PreparedOn | undefined
    let resolved = false
    const rig = await makeRig({
      onPreparedOn: (preparedOn) => {
        seen = preparedOn
        resolved = true
      },
    })
    await seedSession(rig)
    await seedLog({ rig, bodies: [{ type: 'workspace-prepared', instanceId: 'inst-1' }] })
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    await flushUntil({ check: async () => resolved })
    expect(seen).toEqual({ instanceId: 'inst-1' })
  })

  it('hands the runtime no instance for a session that was never prepared', async () => {
    let seen: PreparedOn | undefined = { instanceId: 'unset' }
    let resolved = false
    const rig = await makeRig({
      onPreparedOn: (preparedOn) => {
        seen = preparedOn
        resolved = true
      },
    })
    await seedSession(rig)
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    await flushUntil({ check: async () => resolved })
    expect(seen).toBeUndefined()
  })

  it('records nothing when the prepared workspace was reused on the same instance', async () => {
    const rig = await makeRig({
      eagerPrepare: true,
      prepare: async () => ({ ok: true, reused: true, instanceId: 'inst-1' }),
    })
    await seedSession(rig)
    await seedLog({ rig, bodies: [{ type: 'workspace-prepared', instanceId: 'inst-1' }] })
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    expect(await answered(rig)).toBe(true)
    await rig.flush()
    const types = await typesOf(rig)
    expect(types.filter((type) => type === 'workspace-prepared')).toHaveLength(1)
    expect(types).not.toContain('workspace-attempt-started')
    expect(types).not.toContain('workspace-step')
  })

  it('tells the agent what the prepare brought in, also when the workspace was reused', async () => {
    const rig = await makeRig({
      eagerPrepare: true,
      prepare: async () => ({
        ok: true,
        reused: true,
        instanceId: 'inst-1',
        notices: [
          { slot: 'routine-notes', content: 'use bun' },
          { slot: 'routine-folder', content: '' },
        ],
      }),
    })
    await seedSession(rig)
    await seedLog({ rig, bodies: [{ type: 'workspace-prepared', instanceId: 'inst-1' }] })
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    expect(await answered(rig)).toBe(true)
    await flushUntil({ check: async () => (await typesOf(rig)).includes('context-loaded') })
    const page = await rig.plane.readEvents({
      threadId: THREAD_ID,
      afterSeq: 0,
      limit: 50,
      visible: true,
    })
    const loaded = page.events.filter(
      (event) => event.type === 'context-loaded' && event.slot.startsWith('routine-'),
    )
    expect(loaded).toMatchObject([{ slot: 'routine-notes', content: 'use bun' }])
    expect(await instancesOf(rig)).toEqual(['inst-1'])
  })

  it('records the instance of a workspace prepared before instances were recorded', async () => {
    const rig = await makeRig({
      eagerPrepare: true,
      prepare: async () => ({ ok: true, reused: true, instanceId: 'inst-1' }),
    })
    await seedSession(rig)
    await seedLog({ rig, bodies: [{ type: 'workspace-prepared' }] })
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    await flushUntil({ check: async () => (await instancesOf(rig)).length === 2 })
    expect(await instancesOf(rig)).toEqual([undefined, 'inst-1'])
  })

  it('records the new instance when a prepared workspace was set up again', async () => {
    const rig = await makeRig({
      eagerPrepare: true,
      prepare: async () => ({ ok: true, instanceId: 'inst-2' }),
    })
    await seedSession(rig)
    await seedLog({ rig, bodies: [{ type: 'workspace-prepared', instanceId: 'inst-1' }] })
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    await flushUntil({ check: async () => (await instancesOf(rig)).length === 2 })
    expect(await instancesOf(rig)).toEqual(['inst-1', 'inst-2'])
    expect(await answered(rig)).toBe(true)
  })

  it('records the instance a new session was prepared on', async () => {
    const rig = await makeRig({ prepare: async () => ({ ok: true, instanceId: 'inst-1' }) })
    await seedSession(rig)
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    expect(await answered(rig)).toBe(true)
    expect(await instancesOf(rig)).toEqual(['inst-1'])
  })
})
