import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { useTestDatabase } from '@dltech/atlas-db/testing'

import { startRig, type FaultRig, type ReadEvent } from '../../testing/fault-rig'
import { callIdOf, makeFifo, releaseFifo, waitForFile } from './fault-support'

const REDIS_URL = process.env.ATLAS_TEST_REDIS_URL

const WINDOW_MS = 3_000
const HOST_GRACE_MS = 15_000
const SLACK_MS = 12_000

const atOf = (row: ReadEvent | undefined): number =>
  Date.parse((row?.event as { at: string } | undefined)?.at ?? '')

describe.skipIf(REDIS_URL === undefined)(
  'F50 daemon link lost for longer than a foreground bash may hold the turn',
  () => {
    const testDb = useTestDatabase()
    let rig: FaultRig

    beforeAll(async () => {
      rig = await startRig({ databaseUrl: testDb().url, redisUrl: REDIS_URL ?? '' })
    }, 60_000)

    afterAll(async () => {
      await rig.stop()
    })

    it('hands the turn back, runs the command once and reports its real ending', async () => {
      const suffix = Math.random().toString(36).slice(2, 8)
      const sessionId = `fault-f50-${suffix}`
      const threadId = await rig.newSession({ sessionId, text: 'run the suite' })
      const daemon = await rig.spawnDaemonFor({ sessionId })
      const startedFile = join(daemon.home, `started-${suffix}`)
      const gateFifo = join(daemon.home, `gate-${suffix}`)
      const runsFile = join(daemon.home, `runs-${suffix}`)
      makeFifo({ path: gateFifo })

      await rig.spawnHost({
        label: 'host-a',
        daemonUrl: daemon.url,
        knobs: { pingMs: 500, plugins: true },
        scripts: {
          [sessionId]: [
            {
              calls: [
                {
                  callId: 'c1',
                  name: 'bash',
                  input: {
                    description: 'wait for the gate',
                    command: `echo run >> ${runsFile}; touch ${startedFile}; cat ${gateFifo}; echo finished; exit 7`,
                    timeoutMs: WINDOW_MS,
                  },
                },
              ],
            },
            { text: 'handed back' },
            { text: 'heard the ending' },
          ],
        },
      })
      await rig.claim({ sessionId, label: 'host-a', timeoutMs: 30_000 })
      await waitForFile({ path: startedFile })
      daemon.proxy.set({ blackhole: true })

      const handedBack = await rig.waitForSeq({
        threadId,
        want: (rows) => rows.some((row) => row.type === 'tool-result' && callIdOf(row) === 'c1'),
        timeoutMs: WINDOW_MS + HOST_GRACE_MS + SLACK_MS,
      })
      const dispatched = handedBack.find((row) => row.type === 'tool-dispatched')
      const result = handedBack.find((row) => row.type === 'tool-result')
      expect(result?.event).toMatchObject({ output: { backgrounded: true, lostContact: true } })
      expect(atOf(result) - atOf(dispatched)).toBeLessThan(WINDOW_MS + HOST_GRACE_MS + SLACK_MS)

      daemon.proxy.drop()
      daemon.proxy.clear()
      await releaseFifo({ path: gateFifo })
      const events = await rig.waitForSeq({
        threadId,
        want: (rows) => rows.some((row) => row.type === 'background-shell-ended'),
        timeoutMs: 60_000,
      })

      const endings = events.filter((row) => row.type === 'background-shell-ended')
      expect(endings).toHaveLength(1)
      expect(endings[0]?.event).toMatchObject({ status: 'exited', exitCode: 7 })
      expect(events.filter((row) => row.type === 'tool-result')).toHaveLength(1)
      expect(readFileSync(runsFile, 'utf8').trim().split('\n')).toEqual(['run'])
    }, 150_000)
  },
)
