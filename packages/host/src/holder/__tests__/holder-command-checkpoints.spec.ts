import {
  composeCommands,
  defineCommand,
  ECommandGroup,
  ECommandRunsIn,
  type CommandHandler,
} from '@dltech/atlas-commands'
import { z } from 'zod'
import { describe, expect, it } from 'bun:test'

import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID } from './holder-rig'

const probe = defineCommand({
  spec: {
    name: 'probe',
    summary: 'reads the code checkpoints',
    group: ECommandGroup.Session,
    args: z.strictObject({}),
    runsIn: ECommandRunsIn.Host,
    fromText: () => ({ ok: true, args: {} }),
  },
})

type Seen = { hasPort: boolean; threadId: string | undefined; refs: readonly string[] }

describe('the checkpoints a command reaches on the main thread', () => {
  it('hands the main-thread command a port that lists the refs', async () => {
    const seen: Seen[] = []
    const handler: CommandHandler<unknown> = async (context) => {
      seen.push({
        hasPort: context.checkpoints !== undefined,
        threadId: context.mainThreadId,
        refs: context.checkpoints === undefined ? [] : await context.checkpoints.list(),
      })
      return { kind: 'done' }
    }
    const rig = await makeRig({
      commands: composeCommands([probe]),
      commandHandlers: new Map([[probe.inboxKind, handler]]),
    })
    await seedSession(rig)
    await rig.holder.start()
    await rig.plane.post({ sessionId: SESSION, kind: probe.inboxKind, payload: '{}' })
    await rig.wake()

    expect(await flushUntil({ check: async () => seen.length > 0 })).toBe(true)
    expect(seen[0]?.hasPort).toBe(true)
    expect(seen[0]?.threadId).toBe(THREAD_ID)
    expect(seen[0]?.refs).toEqual([])
  })
})
