import { describe, expect, it } from 'bun:test'

import { ECompactionAnchor, toThreadId } from '@dltech/atlas-core'

import { SessionRecord } from '../record-adapter'
import { makeRig, seedSession, SESSION, THREAD } from '../../__tests__/holder-rig'

const openRecord = async (): Promise<{
  record: SessionRecord
  rig: Awaited<ReturnType<typeof makeRig>>
}> => {
  const rig = await makeRig({ runningShells: async () => 1 })
  await seedSession(rig)
  await rig.holder.start()
  await rig.post('start the runtime')
  await rig.wake()
  await rig.flush()
  const runtime = rig.runtimes[0]
  if (runtime === undefined) throw new Error('no runtime')
  const held = await rig.plane.currentLease({ sessionId: SESSION })
  const record = await SessionRecord.open({
    plane: rig.plane,
    threadId: toThreadId(THREAD),
    epoch: held.lease.epoch,
    timers: rig.clock,
    remoteCalls: runtime.remoteCalls,
    daemonTools: new Set(),
    nowIso: () => new Date(rig.clock.now()).toISOString(),
  })
  return { record, rig }
}

describe('SessionRecord.appendChecked', () => {
  it('runs the check inside the queued write, so a queued rewind wins', async () => {
    const { record, rig } = await openRecord()
    const threadId = toThreadId(THREAD)
    const rewind = record.append({
      threadId,
      runId: rig.ids.nextRunId(),
      drafts: [{ type: 'history-rewound', toSeq: 0 }],
    })
    let checks = 0
    const checked = record.appendChecked({
      threadId,
      runId: rig.ids.nextRunId(),
      drafts: [
        {
          type: 'history-summarised',
          fromSeq: 1,
          throughSeq: 1,
          anchor: ECompactionAnchor.Prefix,
          summary: 'the summary',
          auto: true,
        },
      ],
      stillValid: () => {
        checks += 1
        return !record
          .eventCache()
          .windowEvents()
          .some((event) => event.type === 'history-rewound')
      },
    })

    expect(await checked).toEqual([])
    await rewind
    expect(checks).toBe(1)
    const summarised = (await rig.events()).filter((event) => event.type === 'history-summarised')
    expect(summarised).toEqual([])
  }, 15_000)

  it('writes when the check still passes', async () => {
    const { record, rig } = await openRecord()
    const threadId = toThreadId(THREAD)
    const appended = await record.appendChecked({
      threadId,
      runId: rig.ids.nextRunId(),
      drafts: [
        {
          type: 'history-summarised',
          fromSeq: 1,
          throughSeq: 1,
          anchor: ECompactionAnchor.Prefix,
          summary: 'the summary',
          auto: true,
        },
      ],
      stillValid: () => true,
    })

    expect(appended).toHaveLength(1)
  }, 15_000)
})
