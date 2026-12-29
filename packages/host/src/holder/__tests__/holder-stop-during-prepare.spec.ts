import { describe, expect, it } from 'bun:test'

import { EInputConsumed, type RecordEvent } from '@dltech/atlas-core'

import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID, type HolderRig } from './holder-rig'

const logOf = async (rig: HolderRig): Promise<readonly RecordEvent[]> =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 1000, visible: false }))
    .events

describe('a stop while the sandbox is still starting', () => {
  it('logs the message with its client id before it discards it, so its sender can restore it', async () => {
    const rig = await makeRig({
      script: [{ text: 'never reached' }],
      prepare: () => new Promise(() => undefined),
    })
    await seedSession(rig)
    await rig.holder.start()
    const { inboxId } = await rig.plane.post({
      sessionId: SESSION,
      kind: 'message',
      payload: JSON.stringify({ text: 'hello', via: 'operator', clientId: 'client-a' }),
    })
    await rig.wake()
    await rig.flush()

    await rig.postStop()
    await rig.wake()
    const discarded = await flushUntil({
      check: async () =>
        (await logOf(rig)).some(
          (event) => event.type === 'input-consumed' && event.inboxId === inboxId,
        ),
      attempts: 200,
      clock: rig.clock,
    })
    expect(discarded).toBe(true)

    const log = await logOf(rig)
    const posted = log.find((event) => event.type === 'input-posted' && event.inboxId === inboxId)
    const consumed = log.find(
      (event) => event.type === 'input-consumed' && event.inboxId === inboxId,
    )
    expect(posted).toMatchObject({ message: { text: 'hello', clientId: 'client-a' } })
    expect(consumed).toMatchObject({ consumed: EInputConsumed.Discarded })
    expect(posted?.seq ?? Infinity).toBeLessThan(consumed?.seq ?? 0)
    expect(log.some((event) => event.type === 'user-said')).toBe(false)
  }, 15_000)
})
