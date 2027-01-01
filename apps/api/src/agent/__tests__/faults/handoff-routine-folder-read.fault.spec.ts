import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { routineCreateOf } from '@dltech/atlas-control'
import { FakeS3 } from '@dltech/atlas-daemon/testing'
import { ROUTINE_COPIES_DIRECTORY } from '@dltech/atlas-protocol'
import { afterAll, expect } from 'bun:test'

import { callIdOf } from './fault-support'
import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import {
  describeHandoff,
  POD_EFFECT_WAIT_MS,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'

const CALL_ID = 'c1'
const NOTES = 'what the other routine left behind'

const s3 = new FakeS3()

afterAll(() => s3.stop())

const KNOBS: HostKnobs = { plugins: true, prodPorts: true, routineFolderEndpoint: s3.endpoint }

type Target = { routineId: string; key: string; release: () => void }

const targets = new Map<string, Target>()

const targetOf = (ctx: HandoffContext): Target => {
  const target = targets.get(ctx.sessionId)
  if (target === undefined) throw new Error('the scenario never created its routine')
  return target
}

const holdDownloadOf = (key: string): { arrived: () => boolean; release: () => void } => {
  let release: () => void = () => undefined
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  let arrived = false
  s3.before = async (call) => {
    if (call.method !== 'GET' || call.key !== key) return
    arrived = true
    await released
  }
  return { arrived: () => arrived, release: () => release() }
}

type ResultBody = { error?: unknown; interrupted?: boolean }

const resultsOf = async (ctx: HandoffContext): Promise<readonly ResultBody[]> =>
  (await ctx.events())
    .filter((row) => row.type === 'tool-result' && callIdOf(row) === CALL_ID)
    .map((row) => row.event as ResultBody)

const downloadsOf = (ctx: HandoffContext): number =>
  s3.calls.filter((call) => call.method === 'GET' && call.key === targetOf(ctx).key).length

const copyPathOf = (ctx: HandoffContext): string =>
  join(
    ctx.rig.sandboxHomeOf(ctx.sessionId),
    ROUTINE_COPIES_DIRECTORY,
    targetOf(ctx).routineId,
    'NOTES.md',
  )

describeHandoff({
  name: 'a copy of a routine folder that is still downloading',
  prompt: 'read the notes of the other routine',
  knobs: KNOBS,

  async start(ctx): Promise<HostProcess> {
    const { routineId } = await routineCreateOf({
      plane: ctx.rig.plane,
      userId: 'user-1',
      input: {
        projectId: 'proj-1',
        name: 'the other routine',
        prompt: 'work',
        cron: '0 9 * * *',
        timezone: 'UTC',
      },
    })
    const key = `routine-folders/${routineId}/live/NOTES.md`
    s3.put({ key, text: NOTES })
    const hold = holdDownloadOf(key)
    targets.set(ctx.sessionId, { routineId, key, release: hold.release })

    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              { callId: CALL_ID, name: 'routine', input: { action: 'read_folder', routineId } },
            ],
          },
          { text: 'host a finished' },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the download of the notes to start',
      check: async () => hold.arrived(),
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    return hostA
  },

  async inFlight(ctx) {
    expect(existsSync(copyPathOf(ctx))).toBe(false)
  },

  async release(ctx) {
    targetOf(ctx).release()
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the turn to end',
      check: async () => (await ctx.record()).some((row) => row.type === 'turn-ended'),
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    const results = await resultsOf(ctx)
    expect(results).toHaveLength(1)
    expect(results[0]?.error).toBeUndefined()
    expect(readFileSync(copyPathOf(ctx), 'utf8')).toBe(NOTES)
  },

  async runs(ctx) {
    return downloadsOf(ctx)
  },

  async interrupted(ctx) {
    targetOf(ctx).release()
    await waitUntil({
      what: 'the read to report its end',
      check: async () => (await resultsOf(ctx)).length === 1 && downloadsOf(ctx) === 1,
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    const results = await resultsOf(ctx)
    expect(results).toHaveLength(1)
    expect(results[0]?.error).toBeDefined()
    expect(existsSync(copyPathOf(ctx))).toBe(false)
  },
})
