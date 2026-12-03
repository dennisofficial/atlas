import { describe, expect, it } from 'bun:test'

import { EMessageOrigin, spawnFileOfText, type ModelPort, type SpawnFile } from '@dltech/atlas-core'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { createInMemoryDaemon } from '@dltech/atlas-protocol/testing'

import { DaemonFileSystemPort } from '../../calls/ports/filesystem'
import { ELastWake, type PrepareResult } from '../ports'
import {
  CONTEXT_DIRECTORY,
  flushUntil,
  makeRig,
  SANDBOX,
  SECRET,
  seedSession,
  SESSION,
  type HolderRig,
} from './holder-rig'

const FILES: readonly SpawnFile[] = [spawnFileOfText({ path: 'plan.md', text: 'the plan' })]
const WATCH = {
  provider: 'agent37',
  instanceId: async () => 'inst-1',
  sleptForMs: async () => undefined,
  lastWake: () => ELastWake.Ok,
  wakeStartedAtMs: () => undefined,
}

class WakeProbe implements ModelPort {
  readonly awakeAtTheStep: boolean[] = []

  constructor(private readonly args: { inner: ModelPort; awake: () => boolean }) {}

  get identity(): ModelPort['identity'] {
    return this.args.inner.identity
  }

  step: ModelPort['step'] = async (step) => {
    this.awakeAtTheStep.push(this.args.awake())
    return await this.args.inner.step(step)
  }
}

const preparedRig = async (): Promise<HolderRig> => {
  const rig = await makeRig({})
  await seedSession(rig)
  await rig.plane.post({
    sessionId: SESSION,
    kind: 'message',
    payload: JSON.stringify({ text: 'read the plan', via: EMessageOrigin.PeerAgent, files: FILES }),
  })
  await rig.holder.start()
  await rig.wake()
  const answered = await flushUntil({
    check: async () => (await rig.events()).some((event) => event.type === 'assistant-said'),
  })
  if (!answered) throw new Error('the first turn never answered')
  await rig.holder.drain()
  return rig
}

const answers = async (rig: HolderRig): Promise<number> =>
  (await rig.events()).filter((event) => event.type === 'assistant-said').length

describe('SessionHolder context files on a sleeping sandbox', () => {
  it('reaches the model before the wake ends, and places the files before any pod call', async () => {
    const first = await preparedRig()
    const pod = await createInMemoryDaemon({
      version: 'test',
      sandboxName: SANDBOX,
      secret: SECRET,
    })
    const wake = Promise.withResolvers<void>()
    let awake = false
    const probe = new WakeProbe({
      inner: new ScriptedModel([{ text: 'the files are back' }]),
      awake: () => awake,
    })
    const second = await makeRig({
      plane: first.plane,
      store: first.store,
      bus: first.bus,
      clock: first.clock,
      daemon: pod,
      model: () => probe,
      sandboxWake: WATCH,
      connectGate: wake.promise,
      prepare: async (): Promise<PrepareResult> => {
        await wake.promise
        return { ok: true }
      },
    })
    await second.holder.start()
    await second.post('read the plan again')
    await second.bus.wake(SESSION)

    expect(await flushUntil({ check: async () => probe.awakeAtTheStep.length > 0 })).toBe(true)
    expect(probe.awakeAtTheStep).toEqual([false])

    awake = true
    second.clock.advance(61_000)
    await second.flush()
    wake.resolve()
    const gate = second.runtimes[0]?.workspaceGate
    expect(await gate?.wait()).toEqual({ state: 'prepared' })
    expect(second.runtimes[0]?.placedContextFiles).toEqual([FILES])
    const calls = second.runtimes[0]?.remoteCalls
    if (calls === undefined) throw new Error('the rig never built a runtime')
    expect(
      await new DaemonFileSystemPort({ calls }).readFile({ path: `${CONTEXT_DIRECTORY}/plan.md` }),
    ).toBe('the plan')
    expect(await flushUntil({ check: async () => (await answers(second)) === 2 })).toBe(true)
  })
})
