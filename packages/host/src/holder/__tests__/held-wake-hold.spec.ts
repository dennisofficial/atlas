import { describe, expect, it } from 'bun:test'

import {
  chainEvents,
  EInputConsumed,
  ESandboxWakeOutcome,
  INBOX_KIND_WAKE_RETRY,
  toRunId,
  toThreadId,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { ELastWake, type PrepareResult } from '../ports'
import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID, type HolderRig } from './holder-rig'

const WAKE_FAILED = 'agent37 never answered'
const FAILED: PrepareResult = { ok: false, reason: WAKE_FAILED }
const WATCH = {
  provider: 'agent37',
  instanceId: async () => 'inst-1',
  sleptForMs: async () => undefined,
  lastWake: () => ELastWake.Failed,
  wakeStartedAtMs: () => undefined,
}

const seedHistory = async (args: {
  rig: HolderRig
  bodies: readonly RecordEventBody[]
  wantsHolder: boolean
}): Promise<void> => {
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
  await rig.plane.revoke({ sessionId: SESSION, wantsHolder: args.wantsHolder })
}

const eventsOf = async (rig: HolderRig): Promise<RecordEvent[]> => {
  const page = await rig.plane.readEvents({
    threadId: THREAD_ID,
    afterSeq: 0,
    limit: 1000,
    visible: false,
  })
  return [...page.events]
}

const countOf = async (args: { rig: HolderRig; type: string }): Promise<number> =>
  (await args.rig.events()).filter((event) => event.type === args.type).length

const failedWakesOf = async (rig: HolderRig): Promise<number> =>
  (await eventsOf(rig)).filter(
    (event) => event.type === 'sandbox-wake-ended' && event.outcome === ESandboxWakeOutcome.Failed,
  ).length

const heldRig = async (args: { wake: () => Promise<PrepareResult> }) => {
  const calls = { prepares: 0, runtimes: 0 }
  const rig = await makeRig({
    sandboxWake: WATCH,
    sweepMs: 1_000,
    prepare: async (): Promise<PrepareResult> => {
      calls.prepares += 1
      return args.wake()
    },
    beforeRuntime: async () => {
      calls.runtimes += 1
    },
  })
  await seedSession(rig)
  await seedHistory({ rig, bodies: [{ type: 'workspace-prepared' }], wantsHolder: false })
  await rig.post('hello')
  await rig.holder.start()
  await rig.wake()
  return { rig, calls }
}

const holdAtFailedWake = async (args: { rig: HolderRig; failed: number }): Promise<void> => {
  await flushUntil({
    check: async () => (await failedWakesOf(args.rig)) >= args.failed,
    attempts: 200,
  })
  await args.rig.flush()
  await args.rig.flush()
}

describe('a retry of an exhausted provider wake', () => {
  it('starts exactly one new provider attempt while a panel holds the session', async () => {
    let up = false
    const { rig, calls } = await heldRig({ wake: async () => (up ? { ok: true } : FAILED) })
    rig.bus.deliverPanelHold({ sessionId: SESSION, ttlMs: 600_000 })
    await holdAtFailedWake({ rig, failed: 1 })
    const held = calls.prepares

    up = true
    const retry = await rig.plane.post({
      sessionId: SESSION,
      kind: INBOX_KIND_WAKE_RETRY,
      payload: '{}',
    })
    await rig.wake()

    expect(await flushUntil({ check: () => calls.prepares > held, attempts: 200 })).toBe(true)
    const consumed = await flushUntil({
      check: async () =>
        (await eventsOf(rig)).some(
          (event) => event.type === 'input-consumed' && event.inboxId === retry.inboxId,
        ),
      attempts: 200,
    })

    expect(consumed).toBe(true)
    expect(calls.prepares).toBe(held + 1)
    expect(calls.runtimes).toBe(1)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(1)
    expect(await countOf({ rig, type: 'user-said' })).toBe(1)
    expect(await failedWakesOf(rig)).toBe(1)

    for (let pass = 0; pass < 2; pass += 1) {
      rig.clock.advance(1_000)
      await rig.flush()
    }

    expect(calls.prepares).toBe(held + 1)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(1)
    rig.holder.discard()
  }, 15_000)

  it('re-prepares once for a fresh holder that finds the retry in the inbox', async () => {
    const calls = { prepares: 0 }
    const rig = await makeRig({
      sandboxWake: WATCH,
      sweepMs: 1_000,
      prepare: async (): Promise<PrepareResult> => {
        calls.prepares += 1
        return { ok: true }
      },
    })
    await seedSession(rig)
    await seedHistory({ rig, bodies: [{ type: 'workspace-prepared' }], wantsHolder: true })
    const retry = await rig.plane.post({
      sessionId: SESSION,
      kind: INBOX_KIND_WAKE_RETRY,
      payload: '{}',
    })
    await rig.holder.start()
    await rig.wake()

    expect(await flushUntil({ check: () => calls.prepares === 1, attempts: 200 })).toBe(true)
    const consumed = await flushUntil({
      check: async () =>
        (await eventsOf(rig)).some(
          (event) => event.type === 'input-consumed' && event.inboxId === retry.inboxId,
        ),
      attempts: 200,
    })

    for (let pass = 0; pass < 2; pass += 1) {
      rig.clock.advance(1_000)
      await rig.flush()
    }

    expect(consumed).toBe(true)
    expect(calls.prepares).toBe(1)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(0)
    rig.holder.discard()
  }, 15_000)
})

describe('an exhausted wake on a prepared session', () => {
  it('arms the sandbox once for the same input and never again on reconcile or sweep', async () => {
    const { rig, calls } = await heldRig({ wake: async () => FAILED })
    await holdAtFailedWake({ rig, failed: 1 })

    expect(await failedWakesOf(rig)).toBe(1)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(1)
    expect(calls.prepares).toBe(1)
    expect(calls.runtimes).toBe(1)

    for (let pass = 0; pass < 3; pass += 1) {
      await rig.wake()
      await rig.flush()
      rig.clock.advance(1_000)
      await rig.flush()
    }

    expect(await failedWakesOf(rig)).toBe(1)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(1)
    expect(calls.prepares).toBe(1)
    expect(calls.runtimes).toBe(1)
    rig.holder.discard()
  }, 15_000)

  it('wakes once for a message newer than the failed head', async () => {
    let up = false
    const { rig, calls } = await heldRig({ wake: async () => (up ? { ok: true } : FAILED) })
    await holdAtFailedWake({ rig, failed: 1 })
    const held = calls.prepares

    up = true
    await rig.post('are you there')
    await rig.wake()
    const answered = await flushUntil({
      check: async () => (await countOf({ rig, type: 'assistant-said' })) >= 1,
      attempts: 300,
    })

    expect(answered).toBe(true)
    expect(await failedWakesOf(rig)).toBe(1)
    expect(calls.prepares).toBe(held + 1)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(2)
    rig.holder.discard()
  }, 15_000)

  it('gives a newer input that also fails one prepare and no hidden second attempt', async () => {
    const { rig, calls } = await heldRig({ wake: async () => FAILED })
    await holdAtFailedWake({ rig, failed: 1 })

    await rig.post('are you there')
    await rig.wake()
    await holdAtFailedWake({ rig, failed: 2 })

    expect(calls.prepares).toBe(2)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(2)
    expect(await countOf({ rig, type: 'assistant-said' })).toBe(0)

    for (let pass = 0; pass < 2; pass += 1) {
      await rig.wake()
      await rig.flush()
      rig.clock.advance(1_000)
      await rig.flush()
    }

    expect(await failedWakesOf(rig)).toBe(2)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(2)
    rig.holder.discard()
  }, 15_000)

  it('settles a stop without waiting on the attempt the new claim starts', async () => {
    let seen = 0
    let settle: (result: PrepareResult) => void = () => undefined
    const { rig } = await heldRig({
      wake: async () => {
        seen += 1
        if (seen === 1) return FAILED
        return await new Promise<PrepareResult>((resolve) => {
          settle = resolve
        })
      },
    })
    await holdAtFailedWake({ rig, failed: 1 })

    await rig.postStop()
    await rig.wake()
    const consumed = await flushUntil({
      check: async () =>
        (await eventsOf(rig)).some(
          (event) => event.type === 'input-consumed' && event.consumed === EInputConsumed.Stop,
        ),
      attempts: 200,
    })

    expect(consumed).toBe(true)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(1)
    expect(await failedWakesOf(rig)).toBe(1)
    expect(await countOf({ rig, type: 'assistant-said' })).toBe(0)
    settle(FAILED)
    rig.holder.discard()
  }, 15_000)
})
