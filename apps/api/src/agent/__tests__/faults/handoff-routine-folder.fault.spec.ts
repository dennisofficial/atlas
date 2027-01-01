import { FakeS3 } from '@dltech/atlas-daemon/testing'
import { afterAll, expect } from 'bun:test'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import {
  describeHandoff,
  POD_EFFECT_WAIT_MS,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'
import { rigRoutineKeyOf } from '../../testing/rig-routine-folder'

const NOTES = 'what the next run must know'

const s3 = new FakeS3()

afterAll(() => s3.stop())

const KNOBS: HostKnobs = { routineFolderEndpoint: s3.endpoint }

const held = new Map<string, { arrived: boolean; release: () => void }>()

const notesKeyOf = (ctx: HandoffContext): string =>
  rigRoutineKeyOf({ sessionId: ctx.sessionId, path: 'NOTES.md' })

const holdUploadOf = (key: string): void => {
  let release: () => void = () => undefined
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  const hold = { arrived: false, release: () => release() }
  held.set(key, hold)
  s3.before = async (call) => {
    if (call.method !== 'PUT' || call.key !== key) return
    hold.arrived = true
    await released
  }
}

describeHandoff({
  name: 'a change in the routine folder that is on its way out',
  prompt: 'write your notes',
  knobs: KNOBS,

  async start(ctx): Promise<HostProcess> {
    const key = notesKeyOf(ctx)
    holdUploadOf(key)
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              {
                callId: 'c1',
                name: 'bash',
                input: {
                  description: 'write the notes',
                  command: `printf '${NOTES}' > "$ATLAS_ROUTINE_DIR/NOTES.md"`,
                },
              },
            ],
          },
          { text: 'host a finished' },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the upload of the notes to start',
      check: async () => held.get(key)?.arrived === true,
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    return hostA
  },

  async inFlight(ctx) {
    expect(s3.text(notesKeyOf(ctx))).toBeUndefined()
  },

  async release(ctx) {
    held.get(notesKeyOf(ctx))?.release()
  },

  async settled(ctx) {
    const key = notesKeyOf(ctx)
    await waitUntil({
      what: 'the notes to arrive in the saved folder',
      check: async () => s3.text(key) === NOTES,
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    await waitUntil({
      what: 'the turn to end',
      check: async () => (await ctx.record()).some((row) => row.type === 'turn-ended'),
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    expect(s3.keys(key.replace('NOTES.md', ''))).toEqual([key])
  },

  async runs(ctx) {
    return s3.written(notesKeyOf(ctx))
  },

  podRestart: 'survives',
})
