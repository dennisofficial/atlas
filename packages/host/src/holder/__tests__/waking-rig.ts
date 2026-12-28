import {
  composeCommands,
  defineCommand,
  ECommandGroup,
  ECommandRunsIn,
  type CommandHandler,
} from '@dltech/atlas-commands'
import type { ModelPort } from '@dltech/atlas-core'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { createInMemoryDaemon } from '@dltech/atlas-protocol/testing'
import { z } from 'zod'

import { ELastWake, type PrepareResult } from '../ports'
import {
  flushUntil,
  makeRig,
  postAndRun,
  SANDBOX,
  SECRET,
  seedSession,
  type HolderRig,
} from './holder-rig'

const WATCH = {
  provider: 'agent37',
  instanceId: async () => 'inst-1',
  sleptForMs: async () => undefined,
  lastWake: () => ELastWake.Ok,
  wakeStartedAtMs: () => undefined,
}

export const PING_KEY = 'ping'

const ping = defineCommand({
  spec: {
    name: 'ping',
    summary: 'records a fact',
    group: ECommandGroup.Session,
    args: z.strictObject({ word: z.string() }),
    runsIn: ECommandRunsIn.Host,
    fromText: (argumentText) => ({ ok: true, args: { word: argumentText } }),
  },
})

const recordPing: CommandHandler<unknown> = async ({ args, append }) => {
  const { word } = args as { word: string }
  await append([{ type: 'fact-recorded', key: PING_KEY, kind: 'test', value: word }])
  return { kind: 'done' }
}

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

export const countOf = async (rig: HolderRig, type: string): Promise<number> =>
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

export const wakingRig = async (script: readonly ScriptedModelStep[]) => {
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
    commands: composeCommands([ping]),
    commandHandlers: new Map([[ping.inboxKind, recordPing]]),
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
