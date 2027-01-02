import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { useTestDatabase } from '@dltech/atlas-db/testing'

import { startRig, type FaultRig, type HostProcess } from '../../testing/fault-rig'
import {
  EHandoffFault,
  describeHandoff,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'
import {
  callIdOf,
  expectOneResultPerDispatch,
  isDoneResult,
  makeFifo,
  releaseFifo,
  waitForFile,
} from './fault-support'

const REDIS_URL = process.env.ATLAS_TEST_REDIS_URL
const CALL_ID = 'c1'

const rowsOf = async (ctx: HandoffContext, type: string) =>
  (await ctx.events()).filter((row) => row.type === type && callIdOf(row) === CALL_ID)

describeHandoff({
  name: 'a bash call whose daemon is replaced while no host holds the session',
  prompt: 'sleep then echo',

  async start(ctx): Promise<HostProcess> {
    const started = ctx.path('started')
    const runs = ctx.path('runs')
    const gate = ctx.gate('gate')
    const bash = `touch ${started}; echo run >> ${runs}; cat ${gate}; echo done`
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              { callId: CALL_ID, name: 'bash', input: { description: 'sleep', command: bash } },
            ],
          },
          { text: 'host a finished' },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the bash call to be dispatched',
      check: async () => (await rowsOf(ctx, 'tool-dispatched')).length === 1,
    })
    await ctx.waitFor('started', 30_000)
    return hostA
  },

  async hostGone({ ctx, fault }) {
    if (fault === EHandoffFault.PodRestart) return
    const bootId = ctx.daemon.bootId
    await ctx.daemon.replace()
    expect(ctx.daemon.bootId).toBe(bootId)
  },

  async inFlight(ctx) {
    expect(await rowsOf(ctx, 'tool-dispatched')).toHaveLength(1)
    expect(await rowsOf(ctx, 'tool-result')).toHaveLength(0)
  },

  async release(ctx) {
    await ctx.release('gate')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the bash call to report its end',
      check: async () => (await rowsOf(ctx, 'tool-result')).filter(isDoneResult).length === 1,
    })
    expect(await rowsOf(ctx, 'tool-dispatched')).toHaveLength(1)
    expect(await rowsOf(ctx, 'tool-result')).toHaveLength(1)
  },

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    await waitUntil({
      what: 'the restarted pod to report the bash call interrupted',
      check: async () => (await rowsOf(ctx, 'tool-result')).length === 1,
      timeoutMs: 60_000,
    })
    const [result] = await rowsOf(ctx, 'tool-result')
    expect(JSON.stringify(result?.event)).toContain('interrupted')
    expect((await rowsOf(ctx, 'tool-result')).filter(isDoneResult)).toHaveLength(0)
    expect(await rowsOf(ctx, 'tool-dispatched')).toHaveLength(1)
  },
})

describe.skipIf(REDIS_URL === undefined)('a daemon replacement under a running bash call', () => {
  const testDb = useTestDatabase()
  let rig: FaultRig

  beforeAll(async () => {
    rig = await startRig({ databaseUrl: testDb().url, redisUrl: REDIS_URL ?? '' })
  }, 60_000)

  afterAll(async () => {
    await rig.stop()
  })

  it('is collected once by the same host, with all of its output', async () => {
    const sessionId = 'fault-daemon-replace-1'
    const threadId = await rig.newSession({ sessionId, text: 'run across a replacement' })
    const daemon = await rig.spawnDaemonFor({ sessionId })
    const bootId = daemon.bootId
    const startedFile = join(daemon.home, 'started')
    const gateFifo = join(daemon.home, 'gate')
    const runsFile = join(daemon.home, 'runs')
    makeFifo({ path: gateFifo })
    const bash = `echo before; touch ${startedFile}; echo run >> ${runsFile}; cat ${gateFifo}; echo done`

    const host = await rig.spawnHost({
      label: 'host-a',
      daemonUrl: daemon.url,
      scripts: {
        [sessionId]: [
          {
            calls: [
              { callId: CALL_ID, name: 'bash', input: { description: 'gated', command: bash } },
            ],
          },
          { text: 'host a finished' },
        ],
      },
    })
    await rig.claim({ sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitForFile({ path: startedFile })

    await daemon.replace()

    expect(daemon.bootId).toBe(bootId)
    await releaseFifo({ path: gateFifo })
    const events = await rig
      .waitForSeq({
        threadId,
        want: (rows) => rows.some((row) => callIdOf(row) === CALL_ID && isDoneResult(row)),
        timeoutMs: 60_000,
      })
      .catch((error: unknown) => {
        throw new Error(
          `${error instanceof Error ? error.message : String(error)}\nhost logs:\n${host.logs().join('\n')}`,
        )
      })

    const results = events.filter((row) => row.type === 'tool-result' && callIdOf(row) === CALL_ID)
    expect(results).toHaveLength(1)
    expect(
      (results[0]?.event as { output?: { stdout?: string } } | undefined)?.output?.stdout,
    ).toBe('before\ngo\ndone\n')
    expectOneResultPerDispatch(events)
    expect(readFileSync(runsFile, 'utf8')).toBe('run\n')
  }, 120_000)
})
