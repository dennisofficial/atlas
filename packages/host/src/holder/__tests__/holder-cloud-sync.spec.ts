import { describe, expect, it } from 'bun:test'

import { ECloudSyncKey, cloudSyncedOf, type CloudSynced } from '@dltech/atlas-core'

import { flushUntil, makeRig, seedSession } from './holder-rig'

type Rig = Awaited<ReturnType<typeof makeRig>>

const syncedOf = async (rig: Rig): Promise<CloudSynced> =>
  cloudSyncedOf(
    (await rig.events()).flatMap((event) =>
      event.type === 'fact-recorded' && event.key !== undefined && event.kind !== undefined
        ? [{ key: event.key, kind: event.kind, value: event.value }]
        : [],
    ),
  )

const answered = (rig: Rig): Promise<boolean> =>
  flushUntil({
    check: async () => (await rig.events()).some((event) => event.type === 'assistant-said'),
  })

const FILES_V2 = { [ECloudSyncKey.Files]: { version: '2:20', detail: [] } }

describe('cloud sync at turn start', () => {
  it('records what the runtime pushed, and hands it what the record holds next turn', async () => {
    const seen: CloudSynced[] = []
    const rig = await makeRig({
      prepare: async () => ({
        ok: true,
        cloud: { [ECloudSyncKey.Files]: { version: '1:10', detail: [] } },
      }),
      syncCloud: async ({ recorded, podReady }) => {
        expect(podReady).toBe(true)
        seen.push(recorded)
        return seen.length === 1 ? FILES_V2 : undefined
      },
    })
    await seedSession(rig)
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    expect(await answered(rig)).toBe(true)
    expect(seen[0]).toEqual({ [ECloudSyncKey.Files]: { version: '1:10', detail: [] } })
    await flushUntil({
      check: async () => (await syncedOf(rig))[ECloudSyncKey.Files]?.version === '2:20',
    })
    expect(await syncedOf(rig)).toEqual(FILES_V2)
  })

  it('records nothing when the runtime pushed nothing', async () => {
    let calls = 0
    const rig = await makeRig({
      prepare: async () => ({
        ok: true,
        cloud: { [ECloudSyncKey.Signing]: { version: '1:1' } },
      }),
      syncCloud: async () => {
        calls += 1
        return undefined
      },
    })
    await seedSession(rig)
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    expect(await answered(rig)).toBe(true)
    expect(calls).toBe(1)
    expect(await syncedOf(rig)).toEqual({ [ECloudSyncKey.Signing]: { version: '1:1' } })
  })

  it('keeps the turn running when the push fails, and records nothing', async () => {
    const rig = await makeRig({
      syncCloud: async () => {
        throw new Error('the sandbox did not answer')
      },
    })
    await seedSession(rig)
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    expect(await answered(rig)).toBe(true)
    expect(await syncedOf(rig)).toEqual({})
  })
})
