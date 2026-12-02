import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ESandboxWakeState, ETurnOutcome } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { contextFor, freshWorkspaceOf } from '../../testing/handoff-context'
import { waitUntil } from '../../testing/handoff-suite'
import { startRig, type FaultRig } from '../../testing/fault-rig'
import {
  modelRequestsOf,
  ofType,
  recordOf,
  releaseWake,
  requestsFileOf,
  wakeKnobsOf,
  wakesOf,
  waitForWakeStates,
} from './sandbox-wake-support'

const REDIS_URL = process.env.ATLAS_TEST_REDIS_URL
const REPLY = 'woke and answered'

describe.skipIf(REDIS_URL === undefined)(
  'a turn that starts while the sandbox wakes records the wake and answers once',
  () => {
    const testDb = useTestDatabase()
    let rig: FaultRig

    beforeAll(async () => {
      rig = await startRig({ databaseUrl: testDb().url, redisUrl: REDIS_URL ?? '' })
    }, 60_000)

    afterAll(async () => {
      await rig.stop()
    })

    it('calls the model before the wake ends, then finishes once the pod is up', async () => {
      const root = mkdtempSync(join(tmpdir(), 'atlas-wake-turn-'))
      const requests = requestsFileOf('sandbox-wake-turn')
      writeFileSync(requests, '')
      const sessionId = `sandbox-wake-${Date.now().toString(36)}`
      const workspace = freshWorkspaceOf({ root, slug: 'wake' })
      try {
        const threadId = await rig.newSession({ sessionId, text: 'answer once the sandbox is up' })
        const daemon = await rig.spawnDaemonFor({ sessionId })
        const ctx = contextFor({ rig, sessionId, threadId, daemon, workspace })
        ctx.path('wake-gate')
        await rig.spawnHost({
          label: 'host-a',
          daemonUrl: daemon.url,
          workspace,
          knobs: wakeKnobsOf(requests),
          scripts: { [sessionId]: [{ text: REPLY }] },
        })
        await rig.claim({ sessionId, label: 'host-a', timeoutMs: 30_000 })
        await waitForWakeStates({
          ctx,
          what: 'the wake to be announced while the turn runs',
          states: [ESandboxWakeState.Waking],
        })

        expect(modelRequestsOf({ file: requests, sessionId })).toBe(1)
        expect(ofType(await recordOf(ctx), 'turn-ended')).toHaveLength(0)

        releaseWake({ ctx })
        await waitUntil({
          what: 'the turn to end',
          check: async () => ofType(await recordOf(ctx), 'turn-ended').length >= 1,
          timeoutMs: 60_000,
        })

        const events = await recordOf(ctx)
        expect(ofType(events, 'turn-ended')).toHaveLength(1)
        expect(ofType(events, 'turn-ended')[0]).toMatchObject({ outcome: ETurnOutcome.Completed })
        expect(ofType(events, 'turn-started')).toHaveLength(1)
        expect(
          ofType(events, 'assistant-said').filter((event) => JSON.stringify(event).includes(REPLY)),
        ).toHaveLength(1)
        const wakes = await wakesOf(ctx)
        expect(wakes).toHaveLength(1)
        expect(wakes.at(-1)?.state).toBe(ESandboxWakeState.Ready)
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    }, 120_000)
  },
)
