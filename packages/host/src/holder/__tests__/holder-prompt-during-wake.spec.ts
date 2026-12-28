import { afterEach, describe, expect, it } from 'bun:test'

import { EAgentStatus, inboxEventPayloadOf, toThreadId, type ModelPort } from '@dltech/atlas-core'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { createInMemoryDaemon } from '@dltech/atlas-protocol/testing'

import { ELastWake, type PrepareResult } from '../ports'
import {
  flushUntil,
  makeRig,
  postAndRun,
  SANDBOX,
  SECRET,
  seedSession,
  SESSION,
  type HolderRig,
} from './holder-rig'

const WATCH = {
  provider: 'agent37',
  instanceId: async () => 'inst-1',
  sleptForMs: async () => undefined,
  lastWake: () => ELastWake.Ok,
  wakeStartedAtMs: () => undefined,
}

const REFUSED = 'agent37 never answered'

class CountedModel implements ModelPort {
  calls = 0
  gate: Promise<void> | undefined

  constructor(private readonly inner: ModelPort) {}

  get identity(): ModelPort['identity'] {
    return this.inner.identity
  }

  step: ModelPort['step'] = async (step) => {
    this.calls += 1
    await this.gate
    return await this.inner.step(step)
  }
}

const countOf = async (rig: HolderRig, type: string): Promise<number> =>
  (await rig.events()).filter((event) => event.type === type).length

const preparedRig = async (): Promise<HolderRig> => {
  const rig = await makeRig({ script: [{ text: 'prepared' }] })
  await seedSession(rig)
  await rig.holder.start()
  await postAndRun(rig, 'prepare it')
  if (!(await flushUntil({ check: async () => (await countOf(rig, 'turn-ended')) === 1 })))
    throw new Error('the first turn never ended')
  await rig.holder.drain()
  return rig
}

const wakingRig = async (script: readonly ScriptedModelStep[]) => {
  const first = await preparedRig()
  const wake = Promise.withResolvers<PrepareResult>()
  const linked = Promise.withResolvers<void>()
  const model = new CountedModel(new ScriptedModel(script))
  const rig = await makeRig({
    plane: first.plane,
    store: first.store,
    bus: first.bus,
    clock: first.clock,
    daemon: await createInMemoryDaemon({ version: 'test', sandboxName: SANDBOX, secret: SECRET }),
    model: () => model,
    sandboxWake: WATCH,
    connectGate: linked.promise,
    prepare: async () => {
      const result = await wake.promise
      linked.resolve()
      return result
    },
  })
  await rig.holder.start()
  const settle = async (result: PrepareResult): Promise<void> => {
    wake.resolve(result)
    await rig.flush()
  }
  const answers = (count: number): Promise<boolean> =>
    flushUntil({ check: async () => (await countOf(rig, 'assistant-said')) === count })
  return { rig, model, settle, answers }
}

const holdNextInboxRead = (rig: HolderRig) => {
  const { plane } = rig
  const read = plane.readInbox.bind(plane)
  const answer = Promise.withResolvers<void>()
  const held = { entries: 0 }
  plane.readInbox = async (params) => {
    const entries = await read(params)
    if (held.entries > 0 || entries.length === 0) return entries
    held.entries = entries.length
    await answer.promise
    return entries
  }
  return { held, answer: answer.resolve }
}

const postEnding = (rig: HolderRig): Promise<{ inboxId: number }> =>
  rig.plane.post({
    sessionId: SESSION,
    kind: 'event',
    payload: inboxEventPayloadOf({
      event: {
        type: 'agent-ended',
        agentId: toThreadId('child-1'),
        agentType: 'general-purpose',
        intent: 'ended while waking',
        status: EAgentStatus.Finished,
        prose: 'done',
        turns: 1,
        toolCalls: 0,
      },
      clientId: 'ending:1',
    }),
  })

let open: HolderRig | undefined

afterEach(() => {
  open?.holder.discard()
  open = undefined
})

const answeredWhileWaking = async (script: readonly ScriptedModelStep[]) => {
  const waking = await wakingRig(script)
  open = waking.rig
  await postAndRun(waking.rig, 'first')
  expect(await waking.answers(2)).toBe(true)
  expect(await countOf(waking.rig, 'turn-ended')).toBe(1)
  return waking
}

describe('a prompt posted after the answer while the sandbox still wakes', () => {
  it('reaches the model before the wake ends', async () => {
    const { rig, model, settle, answers } = await answeredWhileWaking([
      { text: 'one' },
      { text: 'two' },
    ])

    await postAndRun(rig, 'second')
    expect(await answers(3)).toBe(true)
    expect(model.calls).toBe(2)

    await settle({ ok: true })
    expect(await flushUntil({ check: async () => (await countOf(rig, 'turn-ended')) === 2 })).toBe(
      true,
    )
    expect(await countOf(rig, 'turn-started')).toBe(2)
    expect(await countOf(rig, 'user-said')).toBe(3)
    expect(model.calls).toBe(2)
  }, 15_000)

  it('takes each later prompt of the same wake once', async () => {
    const { rig, model, settle, answers } = await answeredWhileWaking([
      { text: 'one' },
      { text: 'two' },
      { text: 'three' },
    ])

    rig.clock.advance(100)
    await postAndRun(rig, 'second')
    expect(await answers(3)).toBe(true)
    rig.clock.advance(100)
    await postAndRun(rig, 'third')
    expect(await answers(4)).toBe(true)
    await rig.wake()
    await rig.wake()
    await rig.flush()
    expect(model.calls).toBe(3)

    await settle({ ok: true })
    expect(await countOf(rig, 'user-said')).toBe(4)
    expect(model.calls).toBe(3)
  }, 15_000)

  it('runs no further model call when nothing was posted', async () => {
    const { rig, model, settle } = await answeredWhileWaking([{ text: 'one' }])

    await rig.wake()
    await rig.flush()
    expect(model.calls).toBe(1)

    await settle({ ok: true })
    expect(await flushUntil({ check: async () => (await countOf(rig, 'turn-ended')) === 2 })).toBe(
      true,
    )
    expect(model.calls).toBe(1)
  }, 15_000)

  it('takes no sub-agent ending on an inbox read that began before the loop took the prompt', async () => {
    const waking = await wakingRig([{ text: 'one' }, { text: 'two' }, { text: 'three' }])
    const { rig, model, settle, answers } = waking
    open = rig
    const step = Promise.withResolvers<void>()
    model.gate = step.promise
    await postAndRun(rig, 'first')
    expect(await flushUntil({ check: async () => model.calls === 1 })).toBe(true)

    const stale = holdNextInboxRead(rig)
    await postAndRun(rig, 'second')
    expect(stale.held.entries).toBe(1)
    step.resolve()
    expect(await answers(3)).toBe(true)
    await rig.flush()

    await postEnding(rig)
    stale.answer()
    await rig.flush()
    expect(model.calls).toBe(2)
    expect(await countOf(rig, 'agent-ended')).toBe(0)
    expect(await countOf(rig, 'turn-ended')).toBe(1)

    await settle({ ok: true })
    expect(await answers(4)).toBe(true)
    expect(await flushUntil({ check: async () => (await countOf(rig, 'turn-ended')) === 3 })).toBe(
      true,
    )
    expect(await countOf(rig, 'agent-ended')).toBe(1)
    expect(model.calls).toBe(3)
  }, 15_000)

  it('still ends the turn when the wake fails after the second answer', async () => {
    const { rig, model, settle, answers } = await answeredWhileWaking([
      { text: 'one' },
      { text: 'two' },
    ])

    await postAndRun(rig, 'second')
    expect(await answers(3)).toBe(true)

    await settle({ ok: false, reason: REFUSED })
    expect(await flushUntil({ check: async () => (await countOf(rig, 'turn-ended')) === 2 })).toBe(
      true,
    )
    expect(await countOf(rig, 'sandbox-wake-ended')).toBe(1)
    expect(model.calls).toBe(2)
  }, 15_000)

  it('hands the session back on a drain with one answer per prompt', async () => {
    const { rig, model, answers } = await answeredWhileWaking([{ text: 'one' }, { text: 'two' }])

    await postAndRun(rig, 'second')
    expect(await answers(3)).toBe(true)
    await rig.holder.drain()

    expect(await countOf(rig, 'user-said')).toBe(3)
    expect(await countOf(rig, 'assistant-said')).toBe(3)
    expect(model.calls).toBe(2)
    expect((await rig.plane.currentLease({ sessionId: SESSION })).lease.holderHostId).toBeNull()
  }, 15_000)
})
