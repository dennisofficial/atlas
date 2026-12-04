import { describe, expect, it } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EFinishReason,
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  ERunFailureKind,
  type RecordEvent,
} from '@dltech/atlas-core'

import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID, type HolderRig } from './holder-rig'

const CALL_ID = 'c1'

const authFailure = ({ message }: { message: string }) => ({
  kind: EProviderFailureKind.Auth,
  scope: EProviderFailureScope.Credential,
  retry: EProviderRetry.Never,
  message,
})

const brokenFailure = ({ message }: { message: string }) => ({
  kind: EProviderFailureKind.InvalidRequest,
  scope: EProviderFailureScope.Request,
  retry: EProviderRetry.Never,
  message,
})

const eventsOf = async (rig: HolderRig): Promise<RecordEvent[]> =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 400, visible: false }))
    .events

const authFailed = async (rig: HolderRig): Promise<boolean> =>
  (await eventsOf(rig)).some(
    (event) => event.type === 'run-failed' && event.failure.kind === ERunFailureKind.Auth,
  )

const finishFailed = async (rig: HolderRig): Promise<boolean> =>
  (await eventsOf(rig)).some(
    (event) => event.type === 'run-failed' && event.failure.kind === ERunFailureKind.FinishFault,
  )

const brokenFailed = async (rig: HolderRig): Promise<boolean> =>
  (await eventsOf(rig)).some((event) => event.type === 'run-failed')

const retryOf = async (rig: HolderRig, payload: string) => {
  const { inboxId } = await rig.plane.post({ sessionId: SESSION, kind: 'retry', payload })
  await rig.wake()
  return inboxId
}

describe('a retry after a turn failed on a credential', () => {
  it('restarts the turn from the log without replaying the calls it settled', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: CALL_ID, name: 'bash', input: { command: 'echo run >> runs' } }] },
      { throws: new Error('the key was revoked') },
      { text: 'after the retry' },
    ])
    const rig = await makeRig({ model: () => model, normalizeFailure: authFailure })
    await seedSession(rig)
    await rig.post('do the work')
    await rig.holder.start()
    await rig.wake()
    expect(await flushUntil({ check: async () => await authFailed(rig), clock: rig.clock })).toBe(
      true,
    )
    await rig.flush()
    rig.clock.advance(60_000)
    await rig.flush()
    const before = await eventsOf(rig)
    expect(before.filter((event) => event.type === 'assistant-said')).toEqual([])
    expect(before.filter((event) => event.type === 'turn-started')).toHaveLength(1)

    await retryOf(rig, '{}')
    expect(
      await flushUntil({
        check: async () => (await eventsOf(rig)).some((event) => event.type === 'assistant-said'),
        clock: rig.clock,
        advanceMs: 60_000,
        attempts: 200,
      }),
    ).toBe(true)

    const after = await eventsOf(rig)
    expect(
      after.filter((event) => event.type === 'tool-dispatched' && event.callId === CALL_ID),
    ).toHaveLength(1)
    expect(after.filter((event) => event.type === 'run-failed')).toHaveLength(
      before.filter((event) => event.type === 'run-failed').length,
    )
    expect(after.filter((event) => event.type === 'assistant-said')).toMatchObject([
      { parts: [{ type: 'text', text: 'after the retry' }] },
    ])
  })

  it('reopens a reply the safety filter cut short without a nudge or the cut text', async () => {
    const model = new ScriptedModel([
      { text: 'partial', finishReason: EFinishReason.ContentFilter },
      { text: 'after the retry' },
    ])
    const rig = await makeRig({ model: () => model })
    await seedSession(rig)
    await rig.post('do the work')
    await rig.holder.start()
    await rig.wake()
    expect(await flushUntil({ check: async () => await finishFailed(rig), clock: rig.clock })).toBe(
      true,
    )
    await rig.flush()
    const before = await eventsOf(rig)
    expect(before.filter((event) => event.type === 'assistant-said')).toMatchObject([
      { parts: [{ type: 'text', text: 'partial' }] },
    ])

    await retryOf(rig, '{}')
    expect(
      await flushUntil({
        check: async () =>
          (await eventsOf(rig)).filter((event) => event.type === 'assistant-said').length === 2,
        clock: rig.clock,
        advanceMs: 60_000,
        attempts: 200,
      }),
    ).toBe(true)

    const after = await eventsOf(rig)
    expect(after.filter((event) => event.type === 'assistant-said')).toMatchObject([
      { parts: [{ type: 'text', text: 'partial' }] },
      { parts: [{ type: 'text', text: 'after the retry' }] },
    ])
    expect(after.filter((event) => event.type === 'nudge')).toEqual([])
    expect(after.filter((event) => event.type === 'resume-marked')).toHaveLength(1)
    const retried = JSON.stringify(model.requests.at(-1)?.assembled.messages)
    expect(retried).toContain('do the work')
    expect(retried).not.toContain('partial')
    expect(model.requests.at(-1)?.assembled.messages.at(-1)?.message.role).toBe('user')
  })

  it('reopens once when two retries arrive together', async () => {
    const model = new ScriptedModel([
      { text: 'partial', finishReason: EFinishReason.ContentFilter },
      { text: 'after the retry' },
    ])
    const rig = await makeRig({ model: () => model })
    await seedSession(rig)
    await rig.post('do the work')
    await rig.holder.start()
    await rig.wake()
    expect(await flushUntil({ check: async () => await finishFailed(rig), clock: rig.clock })).toBe(
      true,
    )
    await rig.flush()

    await rig.plane.post({ sessionId: SESSION, kind: 'retry', payload: '{}' })
    await rig.plane.post({ sessionId: SESSION, kind: 'retry', payload: '{}' })
    await rig.wake()
    expect(
      await flushUntil({
        check: async () =>
          (await eventsOf(rig)).filter((event) => event.type === 'assistant-said').length === 2,
        clock: rig.clock,
        advanceMs: 60_000,
        attempts: 200,
      }),
    ).toBe(true)

    const events = await eventsOf(rig)
    expect(events.filter((event) => event.type === 'resume-marked')).toHaveLength(1)
  })

  it('keeps the ordinary resume for a retry when the failure has no repair', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: CALL_ID, name: 'bash', input: { command: 'echo run >> runs' } }] },
      { throws: new Error('the request was malformed') },
      { text: 'resumed after the retry' },
    ])
    const rig = await makeRig({ model: () => model, normalizeFailure: brokenFailure })
    await seedSession(rig)
    await rig.post('do the work')
    await rig.holder.start()
    await rig.wake()
    expect(await flushUntil({ check: async () => await brokenFailed(rig), clock: rig.clock })).toBe(
      true,
    )
    await rig.flush()
    rig.clock.advance(60_000)
    await rig.flush()

    const held = await eventsOf(rig)
    expect(held.filter((event) => event.type === 'assistant-said')).toEqual([])
    expect(held.filter((event) => event.type === 'turn-started')).toHaveLength(1)

    await retryOf(rig, '{}')
    expect(
      await flushUntil({
        check: async () => (await eventsOf(rig)).some((event) => event.type === 'assistant-said'),
        clock: rig.clock,
        advanceMs: 60_000,
        attempts: 200,
      }),
    ).toBe(true)

    const events = await eventsOf(rig)
    expect(events.filter((event) => event.type === 'assistant-said')).toMatchObject([
      { parts: [{ type: 'text', text: 'resumed after the retry' }] },
    ])
    expect(
      events.filter((event) => event.type === 'tool-dispatched' && event.callId === CALL_ID),
    ).toHaveLength(1)
  })

  it('never turns the retry into a user message', async () => {
    const rig = await makeRig({ normalizeFailure: authFailure, script: [{ text: 'done' }] })
    await seedSession(rig)
    await rig.post('do the work')
    await rig.holder.start()
    await rig.wake()
    await rig.flush()

    const inboxId = await retryOf(rig, '{}')
    expect(
      await flushUntil({
        check: async () =>
          (await eventsOf(rig)).some(
            (event) => event.type === 'input-consumed' && event.inboxId === inboxId,
          ),
        clock: rig.clock,
      }),
    ).toBe(true)

    const events = await eventsOf(rig)
    expect(events.filter((event) => event.type === 'user-said')).toMatchObject([
      { text: 'do the work' },
    ])
    expect(
      events.find((event) => event.type === 'input-consumed' && event.inboxId === inboxId),
    ).toMatchObject({ consumed: 'discarded' })
  })
})
