import { describe, expect, it } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { composeCommands } from '@dltech/atlas-commands'
import {
  nativeCommandHandlers,
  nativeCommands,
  REFUSAL_REPLACE_POD_TEXT,
  replacePod,
} from '@dltech/atlas-native-commands'

import { flushUntil, makeRig, seedSession, THREAD_ID } from './holder-rig'

const eventsOf = async (rig: Awaited<ReturnType<typeof makeRig>>) =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 100, visible: false }))
    .events

describe('SessionHolder typed /replace-pod', () => {
  it('refuses the text without running the replace handler', async () => {
    const ran: unknown[] = []
    const rig = await makeRig({
      model: () => new ScriptedModel([{ text: 'unused' }]),
      commands: composeCommands(nativeCommands),
      commandHandlers: nativeCommandHandlers,
      controlHandlers: new Map([
        [
          replacePod.spec.name,
          async ({ args }: { args: unknown }) => {
            ran.push(args)
          },
        ],
      ]),
    })
    await seedSession(rig)
    await rig.holder.start()
    await rig.post('hello')
    await rig.wake()
    await flushUntil({
      check: async () => (await eventsOf(rig)).some((e) => e.type === 'assistant-said'),
    })

    const entry = await rig.post('/replace-pod confirmed')
    await rig.wake()

    const readEvents = () => eventsOf(rig)
    expect(
      await flushUntil({
        check: async () => (await readEvents()).some((event) => event.type === 'input-refused'),
      }),
    ).toBe(true)
    expect((await readEvents()).find((event) => event.type === 'input-refused')).toMatchObject({
      inboxId: entry.inboxId,
      reason: REFUSAL_REPLACE_POD_TEXT,
    })
    expect(ran).toEqual([])
  })
})
