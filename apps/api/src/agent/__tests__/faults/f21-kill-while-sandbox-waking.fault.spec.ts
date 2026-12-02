import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { ESandboxWakeState, sandboxWakesOf, type RecordEvent } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { startRig, type FaultRig } from '../../testing/fault-rig'
import { waitUntil } from '../../testing/handoff-suite'
import {
  callIdOf,
  expectEpochsOrdered,
  expectOneResultPerDispatch,
  isDoneResult,
} from './fault-support'
import { modelRequestsOf, requestsFileOf, WAKE_GATE, wakeKnobsOf } from './sandbox-wake-support'

const REDIS_URL = process.env.ATLAS_TEST_REDIS_URL

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

describe.skipIf(REDIS_URL === undefined)(
  'F21 holder killed while the sandbox is still waking',
  () => {
    const testDb = useTestDatabase()
    let rig: FaultRig

    beforeAll(async () => {
      rig = await startRig({ databaseUrl: testDb().url, redisUrl: REDIS_URL ?? '' })
    }, 60_000)

    afterAll(async () => {
      await rig.stop()
    })

    it('the new holder records its own wake and runs the call exactly once on the same boot', async () => {
      const root = mkdtempSync(join(tmpdir(), 'atlas-f21-'))
      const requests = requestsFileOf('f21')
      writeFileSync(requests, '')
      const knobs = wakeKnobsOf(requests)
      const sessionId = `fault-f21-1-${RUN}`
      const threadId = await rig.newSession({ sessionId, text: 'run one command' })
      const daemon = await rig.spawnDaemonFor({ sessionId })
      const bootId = daemon.bootId
      const runsFile = join(daemon.home, `runs-${sessionId}`)
      const bash = `echo run >> ${runsFile}; echo done`
      const script = (finished: string) => ({
        [sessionId]: [
          {
            calls: [{ callId: 'c1', name: 'bash', input: { description: 'quick', command: bash } }],
          },
          { text: finished },
        ],
      })
      const recordOf = async (): Promise<RecordEvent[]> => {
        const page = await rig.plane.readEvents({
          threadId,
          afterSeq: 0,
          limit: 1_000,
          visible: false,
        })
        return page.events.map((row) => row as RecordEvent)
      }
      const wakeStates = async (): Promise<ESandboxWakeState[]> =>
        sandboxWakesOf(await recordOf()).map((wake) => wake.state)
      const modelCalls = (): number => modelRequestsOf({ file: requests, sessionId })

      try {
        const hostA = await rig.spawnHost({
          label: 'host-a',
          daemonUrl: daemon.url,
          workspace: root,
          knobs,
          scripts: script('host a finished'),
        })
        await rig.claim({ sessionId, label: 'host-a', timeoutMs: 30_000 })
        await waitUntil({
          what: 'host A to announce the wake it is waiting on',
          check: async () => (await wakeStates()).join() === ESandboxWakeState.Waking,
        })
        expect(modelCalls()).toBe(1)
        expect(daemon.proxy.connections()).toBe(0)

        const waiting = await recordOf()
        expect(waiting.filter((event) => event.type === 'tool-called')).toHaveLength(1)
        expect(waiting.some((event) => event.type === 'tool-dispatched')).toBe(false)
        expect(waiting.some((event) => event.type === 'tool-result')).toBe(false)
        expect(waiting.some((event) => event.type === 'turn-ended')).toBe(false)

        const preKill = await rig.plane.currentLease({ sessionId })
        expect(await rig.labelOf(preKill.lease.holderHostId)).toBe('host-a')

        hostA.kill('SIGKILL')
        await hostA.exited

        const hostB = await rig.spawnHost({
          label: 'host-b',
          daemonUrl: daemon.url,
          workspace: root,
          knobs,
          scripts: { [sessionId]: [{ text: 'host b finished' }] },
        })
        await rig.claim({ sessionId, label: 'host-b', timeoutMs: 30_000 })
        await waitUntil({
          what: 'host B to record its own wake after the earlier wake folds as interrupted',
          check: async () =>
            (await wakeStates()).join() ===
            [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking].join(),
          timeoutMs: 60_000,
        })
        expect(modelCalls()).toBe(1)
        const takenOver = await recordOf()
        expect(takenOver.some((event) => event.type === 'tool-dispatched')).toBe(false)
        expect(takenOver.some((event) => event.type === 'tool-result')).toBe(false)

        writeFileSync(join(root, WAKE_GATE), 'go')
        const events = await rig
          .waitForSeq({
            threadId,
            want: (rows) =>
              rows.some((row) => callIdOf(row) === 'c1' && isDoneResult(row)) &&
              rows.some(
                (row) =>
                  row.type === 'assistant-said' &&
                  JSON.stringify(row.event).includes('host b finished'),
              ),
            timeoutMs: 30_000,
          })
          .catch((error: unknown) => {
            throw new Error(
              `${error instanceof Error ? error.message : String(error)}\nhostB logs:\n${hostB.logs().join('\n')}`,
            )
          })

        expect(daemon.bootId).toBe(bootId)
        expect(await wakeStates()).toEqual([ESandboxWakeState.Interrupted, ESandboxWakeState.Ready])
        expect(
          events.filter((row) => row.type === 'tool-result' && callIdOf(row) === 'c1'),
        ).toHaveLength(1)
        expect(events.filter((row) => callIdOf(row) === 'c1' && isDoneResult(row))).toHaveLength(1)
        expect(modelCalls()).toBe(2)
        const final = await recordOf()
        expect(final.filter((event) => event.type === 'tool-called')).toHaveLength(1)
        expect(final.filter((event) => event.type === 'tool-dispatched')).toHaveLength(1)
        expect(final.filter((event) => event.type === 'tool-result')).toHaveLength(1)
        expect(
          events.filter(
            (row) =>
              row.type === 'assistant-said' &&
              JSON.stringify(row.event).includes('host a finished'),
          ),
        ).toHaveLength(0)

        const runs = readFileSync(runsFile, 'utf8').trim().split('\n')
        expect(runs).toEqual(['run'])

        expectOneResultPerDispatch(events)

        const lease = await rig.plane.currentLease({ sessionId })
        expect(await rig.labelOf(lease.lease.holderHostId)).not.toBe('host-a')
        expect(lease.lease.epoch).toBeGreaterThan(preKill.lease.epoch)
        expectEpochsOrdered({ events, finalEpoch: lease.lease.epoch })
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    }, 90_000)
  },
)
