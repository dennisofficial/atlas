import { describe, expect, it } from 'bun:test'

import {
  composeCommands,
  defineCommand,
  ECommandGroup,
  ECommandRunsIn,
  type CommandHandler,
} from '@dltech/atlas-commands'
import { z } from 'zod'

import { flushUntil, makeRig, seedSession, SESSION, type HolderRig } from './holder-rig'

const note = defineCommand({
  spec: {
    name: 'note',
    summary: 'records a fact',
    group: ECommandGroup.Context,
    args: z.strictObject({ word: z.string() }),
    runsIn: ECommandRunsIn.Host,
  },
})

const handler: CommandHandler<unknown> = async ({ args, append }) => {
  const { word } = args as { word: string }
  await append([{ type: 'fact-recorded', key: 'note', kind: 'test', value: word }])
  return { kind: 'done' }
}

const answers = async (rig: HolderRig): Promise<number> =>
  (await rig.events()).filter((event) => event.type === 'assistant-said').length

const noted = async (rig: HolderRig): Promise<boolean> =>
  (await rig.events()).some((event) => event.type === 'fact-recorded' && event.value === 'late')

const postDuringFirstRelease = (rig: HolderRig): { posted(): boolean } => {
  const revoke = rig.plane.revoke.bind(rig.plane)
  let posted = false
  rig.plane.revoke = (async (params: Parameters<typeof rig.plane.revoke>[0]) => {
    if (!posted && !params.wantsHolder) {
      posted = true
      await rig.plane.post({
        sessionId: SESSION,
        kind: note.inboxKind,
        payload: JSON.stringify({ word: 'late' }),
      })
    }
    return revoke(params)
  }) as typeof rig.plane.revoke
  return { posted: () => posted }
}

describe('a command posted as the idle release revokes', () => {
  it('is run by the next holder instead of waiting for another input', async () => {
    const rig = await makeRig({
      commands: composeCommands([note]),
      commandHandlers: new Map([[note.inboxKind, handler]]),
    })
    await seedSession(rig)
    const spy = postDuringFirstRelease(rig)
    await rig.holder.start()
    await rig.post('hello')
    await rig.wake()

    expect(await flushUntil({ check: async () => (await answers(rig)) === 1 })).toBe(true)
    expect(await flushUntil({ check: spy.posted })).toBe(true)
    const ran = await flushUntil({
      check: async () => {
        await rig.wake()
        return await noted(rig)
      },
      attempts: 400,
    })
    expect(ran).toBe(true)
  }, 20_000)
})
