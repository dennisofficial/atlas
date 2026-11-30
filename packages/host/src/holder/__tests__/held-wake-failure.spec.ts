import { describe, expect, it } from 'bun:test'
import { chainEvents, toRunId, toThreadId, type RecordEventBody } from '@dltech/atlas-core'

import { LogPort, type LogEntry } from '@dltech/atlas-observability'

import { ELastWake } from '../ports'
import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID, type HolderRig } from './holder-rig'

const MAX_WAKE_REPORTS = 20
const MAX_RUNTIMES = 20
const WAKE_FAILED = 'agent37 never answered'
const WATCH = {
  provider: 'agent37',
  instanceId: async () => 'inst-1',
  lastWake: () => ELastWake.Failed,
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

const countOf = async (args: { rig: HolderRig; type: string }): Promise<number> =>
  (await args.rig.events()).filter((event) => event.type === args.type).length

const interruptedTurn: readonly RecordEventBody[] = [
  { type: 'workspace-prepared' },
  { type: 'user-said', text: 'run the migration' },
]

class WakeBreaker extends LogPort {
  tripped: (() => void) | undefined
  private reports = 0

  record(entry: LogEntry): void {
    if (entry.source !== 'sandbox.wake-report') return
    this.reports += 1
    if (this.reports === MAX_WAKE_REPORTS) this.tripped?.()
  }
}

const failingRig = async () => {
  const breaker = new WakeBreaker()
  let runtimes = 0
  const rig = await makeRig({
    sandboxWake: WATCH,
    log: breaker,
    beforeRuntime: async () => {
      runtimes += 1
      if (runtimes === MAX_RUNTIMES) breaker.tripped?.()
    },
    prepare: async () => ({ ok: false, reason: WAKE_FAILED }),
  })
  breaker.tripped = () => rig.holder.discard()
  return { rig, runtimesBuilt: () => runtimes }
}

describe('a sandbox wake that fails on a session prepared before', () => {
  it('does not start another turn on its own when an interrupted turn is waiting to resume', async () => {
    const { rig, runtimesBuilt } = await failingRig()
    await seedSession(rig)
    await seedHistory({ rig, bodies: interruptedTurn, wantsHolder: true })
    await rig.holder.start()
    await rig.wake()

    await flushUntil({
      check: async () => (await countOf({ rig, type: 'sandbox-wake-ended' })) >= 1,
      attempts: 200,
    })
    await rig.flush()
    await rig.flush()

    expect(await countOf({ rig, type: 'sandbox-wake-ended' })).toBe(1)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(1)
    expect(runtimesBuilt()).toBe(1)
    rig.holder.discard()
  }, 15_000)

  it('does not start another turn on its own when a message was waiting', async () => {
    const { rig, runtimesBuilt } = await failingRig()
    await seedSession(rig)
    await seedHistory({ rig, bodies: [{ type: 'workspace-prepared' }], wantsHolder: false })
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()

    await flushUntil({
      check: async () => (await countOf({ rig, type: 'sandbox-wake-ended' })) >= 1,
      attempts: 200,
    })
    await rig.flush()
    await rig.flush()

    expect(await countOf({ rig, type: 'sandbox-wake-ended' })).toBe(1)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(1)
    expect(runtimesBuilt()).toBe(1)
    rig.holder.discard()
  }, 15_000)

  it('runs a real new wake for the next message and answers it once the sandbox is up', async () => {
    let wakes = 0
    let failFirstWake: () => void = () => undefined
    const firstWake = new Promise<void>((resolve) => (failFirstWake = resolve))
    const rig = await makeRig({
      sandboxWake: WATCH,
      prepare: async () => {
        wakes += 1
        if (wakes > 1) return { ok: true }
        await firstWake
        return { ok: false, reason: WAKE_FAILED }
      },
    })
    await seedSession(rig)
    await seedHistory({ rig, bodies: [{ type: 'workspace-prepared' }], wantsHolder: false })
    await rig.post('hello')
    await rig.holder.start()
    await rig.wake()
    await flushUntil({
      check: async () => (await countOf({ rig, type: 'sandbox-wake-started' })) >= 1,
      attempts: 200,
    })
    failFirstWake()
    await flushUntil({
      check: async () => (await countOf({ rig, type: 'sandbox-wake-ended' })) >= 1,
      attempts: 200,
    })
    await rig.flush()
    expect(wakes).toBe(1)

    await rig.post('are you there')
    await rig.wake()
    const answered = await flushUntil({
      check: async () => (await countOf({ rig, type: 'assistant-said' })) >= 1,
      attempts: 300,
    })
    expect(answered).toBe(true)
    expect(wakes).toBe(2)
    expect(await countOf({ rig, type: 'turn-started' })).toBe(2)
    expect(await countOf({ rig, type: 'sandbox-wake-ended' })).toBe(1)
    rig.holder.discard()
  }, 15_000)
})
