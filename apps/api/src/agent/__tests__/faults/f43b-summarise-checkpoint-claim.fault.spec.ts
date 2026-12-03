import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { chainEvents, toRunId, toThreadId, type RecordEventBody } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { hostFoldVersionOf } from '../../host-fold-version'
import { startRig, type FaultRig, type HostProcess, type ReadEvent } from '../../testing/fault-rig'
import { POD_EFFECT_WAIT_MS } from '../../testing/handoff-suite'
import { EHostFault } from '../../testing/host-faults'
import { productionHostViews } from '../../testing/production-host-views'
import { postMessage, REDIS_URL } from './settle-fault-support'
import { sleep, waitForLog, waitUntil } from './lease-fault-support'

const HISTORY_EVENTS = 300
const SEED_HOST_ID = 2_000_000_100
const SUMMARISE_KIND = 'command:summarise'

const historyBodiesOf = (): RecordEventBody[] =>
  Array.from({ length: HISTORY_EVENTS }, (_, index) =>
    index % 2 === 0
      ? { type: 'user-said', text: `earlier ask ${index}` }
      : { type: 'assistant-said', parts: [{ type: 'text', text: `earlier reply ${index}` }] },
  )

const rawEvents = async (args: { rig: FaultRig; threadId: string }) =>
  (
    await args.rig.plane.readEvents({
      threadId: args.threadId,
      afterSeq: 0,
      limit: 1_000,
      visible: false,
    })
  ).events

const countOf = (rows: readonly ReadEvent[], type: string): number =>
  rows.filter((row) => row.type === type).length

const typedInboxIdOf = async (args: {
  rig: FaultRig
  threadId: string
  text: string
}): Promise<number> => {
  const row = (await rawEvents(args)).find(
    (event) => event.type === 'input-posted' && event.message?.text === args.text,
  )
  if (row?.type !== 'input-posted') throw new Error('the typed line was never posted')
  return row.inboxId
}

const seedHistory = async (args: {
  rig: FaultRig
  sessionId: string
  threadId: string
}): Promise<void> => {
  const { epoch } = await args.rig.plane.grant({ sessionId: args.sessionId, hostId: SEED_HOST_ID })
  const from = await args.rig.plane.head({ threadId: args.threadId })
  const outcome = await args.rig.plane.append({
    threadId: args.threadId,
    epoch,
    events: chainEvents({
      threadId: toThreadId(args.threadId),
      runId: toRunId('seed-history'),
      epoch,
      at: new Date().toISOString(),
      bodies: historyBodiesOf(),
      from,
    }),
  })
  if (!outcome.ok) throw new Error(`seeding the history was refused: ${JSON.stringify(outcome)}`)
  await args.rig.plane.revoke({ sessionId: args.sessionId, wantsHolder: true })
}

const checkpointRowsOf = async (args: { rig: FaultRig; threadId: string }) =>
  (
    await args.rig.plane.readCheckpoints({
      threadId: args.threadId,
      foldVersion: hostFoldVersionOf(productionHostViews),
    })
  ).rows

const claimedFromCheckpoint = (host: HostProcess): boolean =>
  host
    .logs()
    .some((line) => line.includes('claimed the record') && line.includes('"path":"checkpoint"'))

const refusedFor = async (args: {
  rig: FaultRig
  threadId: string
  inboxId: number
}): Promise<number> =>
  (await rawEvents(args)).filter(
    (event) => event.type === 'input-refused' && event.inboxId === args.inboxId,
  ).length

const summarisedFor = async (args: {
  rig: FaultRig
  threadId: string
  inboxId: number
}): Promise<number> =>
  (await rawEvents(args)).filter(
    (event) => event.type === 'history-summarised' && event.inboxId === args.inboxId,
  ).length

const throughSeqOf = async (args: { rig: FaultRig; threadId: string }): Promise<number> => {
  const rows = await rawEvents(args)
  const last = rows.findLast((event) => event.type === 'user-said')
  if (last === undefined) throw new Error('no user message to summarise before')
  return last.seq - 1
}

describe.skipIf(REDIS_URL === undefined)(
  'F43b SIGKILL after summarise is consumed, claimed from a checkpoint',
  () => {
    const testDb = useTestDatabase()
    let rig: FaultRig

    beforeAll(async () => {
      rig = await startRig({ databaseUrl: testDb().url, redisUrl: REDIS_URL ?? '' })
    }, 60_000)

    afterAll(async () => {
      await rig.stop()
    })

    const runCase = async (args: {
      slug: string
      sessionId: string
      typed: boolean
    }): Promise<void> => {
      const { sessionId, slug } = args
      const labelA = `${slug}-a`
      const labelB = `${slug}-b`
      const threadId = await rig.newSession({ sessionId, text: 'summarise my history' })
      await seedHistory({ rig, sessionId, threadId })
      const daemon = await rig.spawnDaemonFor({ sessionId })
      const scripts = {
        [sessionId]: [{ text: 'answer one' }, { text: 'the summary' }, { text: 'answer two' }],
      }
      const hostA = await rig.spawnHost({
        label: labelA,
        daemonUrl: daemon.url,
        knobs: { fault: EHostFault.CommandOutcomeHangs },
        scripts,
      })
      await rig.claim({ sessionId, label: labelA, timeoutMs: 30_000 })
      await rig.waitForSeq({
        threadId,
        want: (rows) => countOf(rows, 'assistant-said') >= HISTORY_EVENTS / 2 + 1,
        timeoutMs: 30_000,
      })
      await waitUntil({
        what: 'host A to write a checkpoint of the long thread',
        timeoutMs: 30_000,
        check: async () => (await checkpointRowsOf({ rig, threadId })).length > 0,
      })

      const throughSeq = await throughSeqOf({ rig, threadId })
      const typed = `/summarise ${throughSeq}`
      const posted = args.typed
        ? undefined
        : await rig.plane.post({
            sessionId,
            kind: SUMMARISE_KIND,
            payload: JSON.stringify({ throughSeq }),
          })
      if (args.typed) await postMessage({ rig, sessionId, text: typed })
      await rig.wake(sessionId)
      await waitForLog({ host: hostA, text: 'fault: command outcome hangs', timeoutMs: 30_000 })
      const inboxId = posted?.inboxId ?? (await typedInboxIdOf({ rig, threadId, text: typed }))
      expect(await summarisedFor({ rig, threadId, inboxId })).toBe(0)

      hostA.kill('SIGKILL')
      await hostA.exited
      const hostB = await rig.spawnHost({
        label: labelB,
        daemonUrl: daemon.url,
        scripts: { [sessionId]: [{ text: 'the summary' }, { text: 'host b answered' }] },
      })
      await rig.claim({ sessionId, label: labelB, timeoutMs: POD_EFFECT_WAIT_MS })
      await waitUntil({
        what: `host B to claim from the checkpoint\n${hostB.logs().join('\n')}`,
        timeoutMs: POD_EFFECT_WAIT_MS,
        check: async () => claimedFromCheckpoint(hostB),
      })
      await waitUntil({
        what: `one history-summarised for inbox ${inboxId}\n${hostB.logs().join('\n')}`,
        timeoutMs: POD_EFFECT_WAIT_MS,
        check: async () => (await summarisedFor({ rig, threadId, inboxId })) === 1,
      })
      await sleep(2_000)
      expect(await summarisedFor({ rig, threadId, inboxId })).toBe(1)
      expect(await refusedFor({ rig, threadId, inboxId })).toBe(0)
      hostB.kill('SIGKILL')
      await daemon.stop()
    }

    it('the next holder summarises the consumed command exactly once', async () => {
      await runCase({ slug: 'summarise-pod', sessionId: 'fault-f43b-1', typed: false })
    }, 300_000)

    it('the next holder summarises a typed /summarise exactly once', async () => {
      await runCase({ slug: 'summarise-typed', sessionId: 'fault-f43b-2', typed: true })
    }, 300_000)
  },
)
