import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  EMessageOrigin,
  ESandboxWakeOutcome,
  ESandboxWakeState,
  ETurnEndedBy,
  ETurnOutcome,
  sandboxWakesOf,
  WAKE_FAILURES_BEFORE_HOLD,
  type RecordEvent,
} from '@dltech/atlas-core'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { startRig, type FaultRig } from '../../testing/fault-rig'
import { WAKE_GATE_FAIL_PREFIX } from '../../testing/fixed-endpoint-sandbox-provider'
import { waitUntil } from '../../testing/handoff-suite'
import { recordedRequestsOf } from '../../testing/model-requests'
import { readEvents } from './fault-support'
import { requestsFileOf, WAKE_GATE } from './sandbox-wake-support'

const REDIS_URL = process.env.ATLAS_TEST_REDIS_URL

const REASON = 'agent37 never finished waking the pod'
const RETRY_REPLY = 'the retried wake answered'
const SECOND_MESSAGE = 'second message after the failed wake'
const QUIET_AFTER_FAILURE_MS = 3_000

describe.skipIf(REDIS_URL === undefined)('F49 a sandbox wake that fails ends the turn', () => {
  const testDb = useTestDatabase()
  let rig: FaultRig

  beforeAll(async () => {
    rig = await startRig({ databaseUrl: testDb().url, redisUrl: REDIS_URL ?? '' })
  }, 60_000)

  afterAll(async () => {
    await rig.stop()
  })

  it('records the failed wake, holds the message without retrying, and wakes again on the next message', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-f49-'))
    const requests = requestsFileOf('f49')
    writeFileSync(requests, '')
    const sessionId = `fault-f49-1-${Date.now().toString(36)}`
    const threadId = await rig.newSession({ sessionId, text: 'answer once the sandbox is up' })
    const daemon = await rig.spawnDaemonFor({ sessionId })
    const gate = join(root, WAKE_GATE)
    try {
      await rig.spawnHost({
        label: 'host-a',
        daemonUrl: daemon.url,
        workspace: root,
        knobs: { wakeGateFile: WAKE_GATE, modelRequestsFile: requests },
        scripts: { [sessionId]: [{ text: RETRY_REPLY }] },
      })
      await rig.claim({ sessionId, label: 'host-a', timeoutMs: 30_000 })
      const recordOf = async (): Promise<RecordEvent[]> => {
        const rows = await readEvents({ plane: rig.plane, threadId })
        return rows.map((row) => row.event as RecordEvent)
      }
      await waitUntil({
        what: 'the wake to be announced',
        check: async () => sandboxWakesOf(await recordOf()).length === 1,
      })
      expect(recordedRequestsOf(requests)).toHaveLength(1)

      writeFileSync(gate, `${WAKE_GATE_FAIL_PREFIX} ${REASON}`)
      await waitUntil({
        what: 'the failed turn to end',
        check: async () =>
          (await recordOf()).filter((event) => event.type === 'turn-ended').length ===
          WAKE_FAILURES_BEFORE_HOLD,
        timeoutMs: 60_000,
      })

      const events = await recordOf()
      const [wake] = sandboxWakesOf(events)
      expect(wake?.state).toBe(ESandboxWakeState.Failed)
      expect(wake?.reason).toContain(REASON)
      expect(wake?.report).toContain('Sandbox wake failed')
      expect(wake?.report).toContain(`Session: ${sessionId}`)
      expect(wake?.report).toContain(REASON)
      const ended = events.filter((event) => event.type === 'sandbox-wake-ended')
      expect(ended).toHaveLength(WAKE_FAILURES_BEFORE_HOLD)
      expect(ended[0]).toMatchObject({ outcome: ESandboxWakeOutcome.Failed })
      const firstEnd = events.findIndex((event) => event.type === 'turn-ended')
      expect(events[firstEnd]).toMatchObject({
        outcome: ETurnOutcome.Failed,
        by: ETurnEndedBy.Host,
      })
      const failedTurn = events.slice(0, firstEnd)
      expect(failedTurn.filter((event) => event.type === 'assistant-said')).toHaveLength(1)
      expect(failedTurn.filter((event) => event.type === 'sandbox-wake-ended')).toHaveLength(1)
      expect(ended[0]).toMatchObject({ inboxHead: expect.any(Number) })

      await new Promise((resolve) => setTimeout(resolve, QUIET_AFTER_FAILURE_MS))
      const quiet = await recordOf()
      expect(quiet.filter((event) => event.type === 'turn-started')).toHaveLength(
        WAKE_FAILURES_BEFORE_HOLD,
      )
      expect(quiet.filter((event) => event.type === 'turn-ended')).toHaveLength(
        WAKE_FAILURES_BEFORE_HOLD,
      )
      expect(recordedRequestsOf(requests)).toHaveLength(1)

      rmSync(gate)
      await rig.plane.post({
        sessionId,
        kind: INBOX_KIND_MESSAGE,
        payload: JSON.stringify({ text: SECOND_MESSAGE, via: EMessageOrigin.Operator }),
      })
      await rig.wake(sessionId)
      await waitUntil({
        what: 'the retried wake to be announced',
        check: async () =>
          sandboxWakesOf(await recordOf()).length === WAKE_FAILURES_BEFORE_HOLD + 1,
        timeoutMs: 60_000,
      })
      expect(recordedRequestsOf(requests)).toHaveLength(2)

      writeFileSync(gate, 'go')
      await waitUntil({
        what: 'the turn of the next message to end',
        check: async () =>
          (await recordOf()).filter((event) => event.type === 'turn-ended').length ===
          WAKE_FAILURES_BEFORE_HOLD + 1,
        timeoutMs: 60_000,
      })
      const after = await recordOf()
      expect(sandboxWakesOf(after).map((wake) => wake.state)).toEqual([
        ESandboxWakeState.Failed,
        ESandboxWakeState.Ready,
      ])
      expect(after.filter((event) => event.type === 'turn-started')).toHaveLength(
        WAKE_FAILURES_BEFORE_HOLD + 1,
      )
      expect(after.filter((event) => event.type === 'turn-ended').at(-1)).toMatchObject({
        outcome: ETurnOutcome.Completed,
      })
      expect(
        after.filter(
          (event) => event.type === 'turn-ended' && event.outcome === ETurnOutcome.Completed,
        ),
      ).toHaveLength(1)
      const modelRequests = recordedRequestsOf(requests)
      expect(modelRequests).toHaveLength(2)
      const prompt = JSON.stringify(modelRequests.at(-1)?.assembled.messages)
      expect(prompt).toContain('answer once the sandbox is up')
      expect(prompt).toContain(SECOND_MESSAGE)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 120_000)
})
