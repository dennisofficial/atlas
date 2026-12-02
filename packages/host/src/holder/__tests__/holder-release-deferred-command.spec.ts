import { describe, expect, it } from 'bun:test'

import {
  composeCommands,
  defineCommand,
  ECommandGroup,
  ECommandRunsIn,
  type CommandHandler,
} from '@dltech/atlas-commands'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'
import { z } from 'zod'

import { flushUntil, makeRig, seedSession } from './holder-rig'

const READS_BEFORE_RUNAWAY = 12

const mutate = defineCommand({
  spec: {
    name: 'mutate',
    summary: 'changes the world a release observes',
    group: ECommandGroup.Context,
    args: z.strictObject({}),
    runsIn: ECommandRunsIn.Host,
  },
})

type Gate = { promise: Promise<void>; open(): void }

const gateOf = (): Gate => {
  let open!: () => void
  const promise = new Promise<void>((resolve) => (open = resolve))
  return { promise, open }
}

const saidBy =
  (type: string) =>
  (event: unknown): boolean =>
    typeof event === 'object' && event !== null && (event as { type?: unknown }).type === type

const assistantSaidCount = async (rig: Awaited<ReturnType<typeof makeRig>>): Promise<number> =>
  (await rig.events()).filter((event) => event.type === 'assistant-said').length

const armedAppender = (args: {
  rig: Awaited<ReturnType<typeof makeRig>>
  arm(): void
}): (() => void) => {
  const { rig, arm } = args
  const originalAppend = rig.plane.append.bind(rig.plane)
  rig.plane.append = (async (params: Parameters<typeof originalAppend>[0]) => {
    if (params.events.some(saidBy('assistant-said'))) arm()
    return originalAppend(params)
  }) as typeof rig.plane.append
  return () => {
    rig.plane.append = originalAppend as typeof rig.plane.append
  }
}

const exerciseDeferredCommand = async (args: {
  rejectAfterMutation: boolean
}): Promise<{
  released: boolean
  releasedRuntime: boolean
  runaway: boolean
  reads: number[]
}> => {
  let worldVersion = 1
  let armed = false
  let gateUsed = false
  let gated = false
  let commandStarted = false
  let runaway = false
  let holderRef: { discard(): void } | undefined
  const reads: number[] = []
  const oldGate = gateOf()
  const commandGate = gateOf()
  const trace = new RecordingTracer()
  const handler: CommandHandler<unknown> = async () => {
    commandStarted = true
    await commandGate.promise
    worldVersion = 2
    if (args.rejectAfterMutation) throw new Error('the command failed after changing the world')
    return { kind: 'done' }
  }
  const rig = await makeRig({
    script: [{ text: 'one' }],
    trace,
    commands: composeCommands([mutate]),
    commandHandlers: new Map([[mutate.inboxKind, handler]]),
    watchedRepos: async () => {
      const version = worldVersion
      if (!armed) return []
      reads.push(version)
      if (reads.length > READS_BEFORE_RUNAWAY) {
        runaway = true
        holderRef?.discard()
        return []
      }
      if (!gateUsed) {
        gateUsed = true
        gated = true
        await oldGate.promise
      }
      return []
    },
  })
  holderRef = rig.holder
  const unarm = armedAppender({
    rig,
    arm: () => {
      armed = true
    },
  })
  try {
    await seedSession(rig)
    await rig.holder.start()
    await rig.post('hello')
    await rig.wake()
    expect(
      await flushUntil({
        check: async () => (await assistantSaidCount(rig)) === 1,
        clock: rig.clock,
        advanceMs: 2_000,
        attempts: 200,
      }),
    ).toBe(true)
    expect(
      await flushUntil({ check: () => gated, clock: rig.clock, advanceMs: 2_000, attempts: 50 }),
    ).toBe(true)
    expect(reads[0]).toBe(1)

    await rig.post('/mutate')
    await rig.wake()
    expect(
      await flushUntil({
        check: () => commandStarted,
        clock: rig.clock,
        advanceMs: 2_000,
        attempts: 50,
      }),
    ).toBe(true)

    oldGate.open()
    await rig.flush()
    expect(rig.holder.heldIds().length).toBe(1)
    expect(rig.runtimes[0]?.released).toBe(false)
    expect(reads.filter((version) => version === 2)).toEqual([])

    commandGate.open()
    const released = await flushUntil({
      check: () => rig.holder.heldIds().length === 0,
      clock: rig.clock,
      advanceMs: 2_000,
      attempts: 200,
    })
    return {
      released,
      releasedRuntime: rig.runtimes[0]?.released === true,
      runaway,
      reads,
    }
  } finally {
    oldGate.open()
    commandGate.open()
    unarm()
    rig.holder.discard()
    await rig.flush()
  }
}

describe('an idle release whose observation waits on other work', () => {
  it('keeps the lease while a deferred command changes the world, then reads it again', async () => {
    const exercised = await exerciseDeferredCommand({ rejectAfterMutation: false })

    expect(exercised.released).toBe(true)
    expect(exercised.releasedRuntime).toBe(true)
    expect(exercised.runaway).toBe(false)
    expect(exercised.reads.at(-1)).toBe(2)
    const fresh = exercised.reads.indexOf(2)
    expect(fresh).toBeGreaterThan(0)
    expect(exercised.reads.slice(fresh).every((version) => version === 2)).toBe(true)
  }, 15_000)

  it('reads the world again after a deferred command changes it and then rejects', async () => {
    const exercised = await exerciseDeferredCommand({ rejectAfterMutation: true })

    expect(exercised.released).toBe(true)
    expect(exercised.releasedRuntime).toBe(true)
    expect(exercised.runaway).toBe(false)
    expect(exercised.reads.at(-1)).toBe(2)
    const fresh = exercised.reads.indexOf(2)
    expect(fresh).toBeGreaterThan(0)
    expect(exercised.reads.slice(fresh).every((version) => version === 2)).toBe(true)
  }, 15_000)

  it('prepares the final observation once and releases, without a re-request loop', async () => {
    let armed = false
    let runaway = false
    let holderRef: { discard(): void } | undefined
    const reads: number[] = []
    const trace = new RecordingTracer()
    const rig = await makeRig({
      script: [{ text: 'one' }],
      trace,
      watchedRepos: async () => {
        if (!armed) return []
        reads.push(reads.length + 1)
        if (reads.length > READS_BEFORE_RUNAWAY) {
          runaway = true
          holderRef?.discard()
        }
        return []
      },
    })
    holderRef = rig.holder
    const unarm = armedAppender({
      rig,
      arm: () => {
        armed = true
      },
    })
    try {
      await seedSession(rig)
      await rig.holder.start()
      await rig.post('hello')
      await rig.wake()
      expect(
        await flushUntil({
          check: async () => (await assistantSaidCount(rig)) === 1,
          clock: rig.clock,
          advanceMs: 2_000,
          attempts: 200,
        }),
      ).toBe(true)

      const released = await flushUntil({
        check: () => rig.holder.heldIds().length === 0,
        clock: rig.clock,
        advanceMs: 2_000,
        attempts: 200,
      })

      expect(released).toBe(true)
      expect(runaway).toBe(false)
      expect(reads.length).toBeLessThanOrEqual(3)
      expect(trace.named(ESpan.ReleasePrepare)).toHaveLength(1)
      expect(trace.named(ESpan.Release)).toHaveLength(1)
    } finally {
      unarm()
      rig.holder.discard()
      await rig.flush()
    }
  }, 15_000)
})
