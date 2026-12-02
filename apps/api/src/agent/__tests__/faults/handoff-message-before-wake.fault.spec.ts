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
  waitForWakeStates,
} from './sandbox-wake-support'

const REDIS_URL = process.env.ATLAS_TEST_REDIS_URL
const PROMPT = 'say it before the sandbox is up'
const REPLY = 'answered once after the wake'

describe.skipIf(REDIS_URL === undefined)(
  'a message is recorded while the sandbox wakes and answered once after it',
  () => {
    const testDb = useTestDatabase()
    let rig: FaultRig

    beforeAll(async () => {
      rig = await startRig({ databaseUrl: testDb().url, redisUrl: REDIS_URL ?? '' })
    }, 60_000)

    afterAll(async () => {
      await rig.stop()
    })

    it('records the message and calls the model before the wake ends, then answers once', async () => {
      const root = mkdtempSync(join(tmpdir(), 'atlas-message-wake-'))
      const requests = requestsFileOf('message-wake')
      writeFileSync(requests, '')
      const sessionId = `message-wake-${Date.now().toString(36)}`
      const workspace = freshWorkspaceOf({ root, slug: 'wake' })
      try {
        const threadId = await rig.newSession({ sessionId, text: PROMPT })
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

        const waking = await recordOf(ctx)
        expect(modelRequestsOf({ file: requests, sessionId })).toBe(1)
        expect(ofType(waking, 'turn-ended')).toHaveLength(0)
        expect(ofType(waking, 'user-said')).toHaveLength(1)
        expect(ofType(waking, 'input-posted')).toHaveLength(1)
        const order = (type: string): number => waking.findIndex((row) => row.type === type)
        expect(order('turn-started')).toBeLessThan(order('input-posted'))
        expect(order('input-posted')).toBeLessThan(order('user-said'))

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
        expect(ofType(events, 'user-said')).toHaveLength(1)
        expect(ofType(events, 'input-posted')).toHaveLength(1)
        expect(
          ofType(events, 'assistant-said').filter((event) => JSON.stringify(event).includes(REPLY)),
        ).toHaveLength(1)
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    }, 120_000)
  },
)
