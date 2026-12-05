import { describe, expect, it } from 'bun:test'

import { ELastWake, type PrepareResult } from '../ports'
import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID } from './holder-rig'

const WATCH = {
  provider: 'agent37',
  instanceId: async () => 'inst-1',
  sleptForMs: async () => undefined,
  lastWake: () => ELastWake.Ok,
  wakeStartedAtMs: () => undefined,
}

class PermanentError extends Error {}

const failOnce = () => {
  let failed = false
  return async () => {
    if (failed) return
    failed = true
    throw new PermanentError('no sandbox')
  }
}

const recordedEvents = async (rig: Awaited<ReturnType<typeof makeRig>>) =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 200, visible: false }))
    .events

describe('a retry inbox entry after a start failure', () => {
  it('records the readable reason the host gives for the error', async () => {
    const rig = await makeRig({
      beforeRuntime: failOnce(),
      isPermanentStartError: (error) => error instanceof PermanentError,
      reasonOfStartError: () => 'Add a credential in Settings, then retry.',
    })
    await seedSession(rig)
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    const recorded = await flushUntil({
      check: async () =>
        (await recordedEvents(rig)).some((event) => event.type === 'session-start-failed'),
    })
    expect(recorded).toBe(true)
    expect(
      (await recordedEvents(rig)).find((e) => e.type === 'session-start-failed'),
    ).toMatchObject({ reason: 'Add a credential in Settings, then retry.', permanent: true })
  })

  it('is claimed, consumed as discarded and never becomes a user message', async () => {
    const rig = await makeRig({
      beforeRuntime: failOnce(),
      isPermanentStartError: (error) => error instanceof PermanentError,
    })
    await seedSession(rig)
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    await flushUntil({
      check: async () =>
        (await recordedEvents(rig)).some((event) => event.type === 'session-start-failed'),
    })
    await rig.flush()

    const retry = await rig.plane.post({ sessionId: SESSION, kind: 'retry', payload: '{}' })
    await rig.wake()
    const consumed = await flushUntil({
      check: async () =>
        (await recordedEvents(rig)).some(
          (event) =>
            event.type === 'input-consumed' &&
            (event as { inboxId?: number }).inboxId === retry.inboxId,
        ),
    })
    expect(consumed).toBe(true)
    const events = await recordedEvents(rig)
    expect(
      events.find(
        (event) =>
          event.type === 'input-consumed' &&
          (event as { inboxId?: number }).inboxId === retry.inboxId,
      ),
    ).toMatchObject({ consumed: 'discarded' })
    expect(
      events.filter(
        (event) =>
          event.type === 'user-said' && (event as { inboxId?: number }).inboxId === retry.inboxId,
      ),
    ).toEqual([])
  })

  it('records the retry before the sandbox wake ends, in the commit that consumes it', async () => {
    const first = await makeRig({})
    await seedSession(first)
    await first.post('hello')
    await first.holder.start()
    await first.wake()
    const answered = await flushUntil({
      check: async () => (await first.events()).some((event) => event.type === 'assistant-said'),
    })
    expect(answered).toBe(true)
    await first.holder.drain()

    const wake = Promise.withResolvers<void>()
    const rig = await makeRig({
      plane: first.plane,
      store: first.store,
      bus: first.bus,
      clock: first.clock,
      beforeRuntime: failOnce(),
      isPermanentStartError: (error) => error instanceof PermanentError,
      sandboxWake: WATCH,
      connectGate: wake.promise,
      prepare: async (): Promise<PrepareResult> => {
        await wake.promise
        return { ok: true }
      },
    })
    await rig.holder.start()
    await rig.post('again')
    await rig.bus.wake(SESSION)
    await flushUntil({
      check: async () =>
        (await recordedEvents(rig)).some((event) => event.type === 'session-start-failed'),
    })
    await rig.flush()
    const preparedBefore = (await recordedEvents(rig)).filter(
      (event) => event.type === 'workspace-prepared',
    ).length

    const retry = await rig.plane.post({ sessionId: SESSION, kind: 'retry', payload: '{}' })
    await rig.bus.wake(SESSION)
    const retried = await flushUntil({
      check: async () =>
        (await recordedEvents(rig)).some((event) => event.type === 'session-start-retried'),
    })
    expect(retried).toBe(true)
    const events = await recordedEvents(rig)
    expect(events.filter((event) => event.type === 'workspace-prepared')).toHaveLength(
      preparedBefore,
    )
    const marker = events.findIndex((event) => event.type === 'session-start-retried')
    expect(events[marker]).toMatchObject({ inboxId: retry.inboxId })
    expect(events[marker + 1]).toMatchObject({ type: 'input-consumed', inboxId: retry.inboxId })
    expect(events.filter((event) => event.type === 'session-start-retried')).toHaveLength(1)
    wake.resolve()
  })

  it('records no retry marker when no start failure is active', async () => {
    const rig = await makeRig({})
    await seedSession(rig)
    await rig.holder.start()
    const retry = await rig.plane.post({ sessionId: SESSION, kind: 'retry', payload: '{}' })
    await rig.wake()
    const consumed = await flushUntil({
      check: async () =>
        (await recordedEvents(rig)).some(
          (event) =>
            event.type === 'input-consumed' &&
            (event as { inboxId?: number }).inboxId === retry.inboxId,
        ),
    })
    expect(consumed).toBe(true)
    expect((await recordedEvents(rig)).map((event) => event.type)).not.toContain(
      'session-start-retried',
    )
  })
})
