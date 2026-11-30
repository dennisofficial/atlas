import { describe, expect, it } from 'bun:test'

import {
  ECloudSetting,
  ECloudSyncKey,
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  cloudSyncedOf,
  type CloudSynced,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { flushUntil, makeRig, seedSession } from './holder-rig'

type Rig = Awaited<ReturnType<typeof makeRig>>

const editSchema = z.strictObject({ change: z.enum(['files', 'signing', 'none']) })

class EditCloudTool extends SchemaTool<typeof editSchema> {
  readonly name = 'edit-cloud'
  readonly description = 'change a Cloud setting'
  readonly effect = EToolEffect.Write
  readonly inputSchema = editSchema
  override readonly pathFields = TAKES_NO_PATHS

  override cloudSettingsChangedBy(input: unknown): readonly ECloudSetting[] {
    const parsed = editSchema.safeParse(input)
    if (!parsed.success) return []
    if (parsed.data.change === 'files') return [ECloudSetting.Files]
    if (parsed.data.change === 'signing') return [ECloudSetting.Signing]
    return []
  }

  protected override async run(): Promise<ToolOutcome> {
    return { ok: true, output: null, modelText: 'changed' }
  }
}

const eventsOf = async (rig: Rig) => await rig.events()

const syncedOf = async (rig: Rig): Promise<CloudSynced> =>
  cloudSyncedOf(
    (await eventsOf(rig)).flatMap((event) =>
      event.type === 'fact-recorded' && event.key !== undefined && event.kind !== undefined
        ? [{ key: event.key, kind: event.kind, value: event.value }]
        : [],
    ),
  )

const ended = (rig: Rig): Promise<boolean> =>
  flushUntil({
    check: async () => (await eventsOf(rig)).some((event) => event.type === 'turn-ended'),
  })

const FILES_V2 = { [ECloudSyncKey.Files]: { version: '2:20', detail: [] } }
const SIGNING_V2 = { [ECloudSyncKey.Signing]: { version: '2:20' } }

const SCRIPT = (change: 'files' | 'signing' | 'none') => [
  { calls: [{ callId: 'edit', name: 'edit-cloud', input: { change } }] },
  { text: 'done' },
]

const runTurn = async (args: {
  change: 'files' | 'signing' | 'none'
  syncCloud: Parameters<typeof makeRig>[0]['syncCloud']
}): Promise<Rig> => {
  const rig = await makeRig({
    script: SCRIPT(args.change),
    hostTools: [new EditCloudTool()],
    syncCloud: args.syncCloud,
  })
  await seedSession(rig)
  await rig.post('change it')
  await rig.holder.start()
  await rig.wake()
  expect(await ended(rig)).toBe(true)
  return rig
}

describe('cloud sync after a tool that changes Cloud files', () => {
  it('pushes the files and records the facts before the tool result', async () => {
    const calls: CloudSynced[] = []
    const rig = await runTurn({
      change: 'files',
      syncCloud: async ({ recorded }) => {
        calls.push(recorded)
        return calls.length === 2 ? FILES_V2 : undefined
      },
    })

    expect(calls).toHaveLength(2)
    expect(await syncedOf(rig)).toEqual(FILES_V2)
    const events = await eventsOf(rig)
    const factAt = events.findIndex(
      (event) => event.type === 'fact-recorded' && event.key === ECloudSyncKey.Files,
    )
    const resultAt = events.findIndex((event) => event.type === 'tool-result')
    expect(factAt).toBeGreaterThan(-1)
    expect(factAt).toBeLessThan(resultAt)
  })

  it('pushes the signing key the same way', async () => {
    let calls = 0
    const rig = await runTurn({
      change: 'signing',
      syncCloud: async () => {
        calls += 1
        return calls === 2 ? SIGNING_V2 : undefined
      },
    })

    expect(await syncedOf(rig)).toEqual(SIGNING_V2)
  })

  it('hands the push what an earlier push recorded', async () => {
    const calls: CloudSynced[] = []
    await runTurn({
      change: 'files',
      syncCloud: async ({ recorded }) => {
        calls.push(recorded)
        return calls.length === 1 ? FILES_V2 : undefined
      },
    })

    expect(calls[1]).toEqual(FILES_V2)
  })

  it('does not push for a tool that changes no file or key', async () => {
    let calls = 0
    await runTurn({
      change: 'none',
      syncCloud: async () => {
        calls += 1
        return undefined
      },
    })

    expect(calls).toBe(1)
  })

  it('returns the tool result when the push fails, and records nothing', async () => {
    let calls = 0
    const rig = await runTurn({
      change: 'files',
      syncCloud: async () => {
        calls += 1
        if (calls === 2) throw new Error('the sandbox did not answer')
        return undefined
      },
    })

    expect(await syncedOf(rig)).toEqual({})
    expect((await eventsOf(rig)).some((event) => event.type === 'tool-result')).toBe(true)
  })
})
