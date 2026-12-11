import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import { EInputConsumed, EMessageOrigin, ETurnOutcome, type InboxEntry } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { INBOX_KIND_STOP } from '@dltech/atlas-host'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'

import { startRig, type FaultRig, type HostProcess, type RigDaemon } from '../../testing/fault-rig'
import { callIdOf, makeFifo, readEvents, waitForFile } from './fault-support'

const REDIS_URL = process.env.ATLAS_TEST_REDIS_URL
const CALL_ID = 'c1'
const sleep = async (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const bashAlive = (marker: string): boolean => spawnSync('pgrep', ['-f', marker]).status === 0

const waitFor = async (args: {
  check: () => Promise<boolean> | boolean
  what: string
  timeoutMs?: number
}): Promise<void> => {
  const deadline = Date.now() + (args.timeoutMs ?? 20_000)
  while (Date.now() < deadline) {
    if (await args.check()) return
    await sleep(100)
  }
  throw new Error(`timed out waiting for ${args.what}`)
}

type ArchiveCase = {
  sessionId: string
  threadId: string
  daemon: RigDaemon
  gate: string
  runs: string
  hostA: HostProcess
}

const randomSuffix = (): string => Math.random().toString(36).slice(2, 8)

type EventRows = Awaited<ReturnType<typeof readEvents>>

const interruptedResult = (rows: EventRows): boolean =>
  rows.some(
    (row) =>
      row.type === 'tool-result' &&
      callIdOf(row) === CALL_ID &&
      (row.event as { interrupted?: boolean }).interrupted === true,
  )

const consumedStopsOf = (rows: EventRows): EventRows =>
  rows.filter(
    (row) =>
      row.type === 'input-consumed' &&
      (row.event as { consumed?: string }).consumed === EInputConsumed.Stop,
  )

describe.skipIf(REDIS_URL === undefined)('archive ends a turn that is mid-bash', () => {
  const testDb = useTestDatabase()
  let rig: FaultRig
  const hosts: HostProcess[] = []

  const spawnHost = async (args: Parameters<FaultRig['spawnHost']>[0]): Promise<HostProcess> => {
    const host = await rig.spawnHost(args)
    hosts.push(host)
    return host
  }

  beforeAll(async () => {
    rig = await startRig({ databaseUrl: testDb().url, redisUrl: REDIS_URL ?? '' })
  }, 60_000)

  afterEach(async () => {
    for (const host of hosts.splice(0)) {
      host.kill('SIGKILL')
      await host.exited.catch(() => undefined)
    }
  })

  afterAll(async () => {
    await rig.stop()
  })

  const beginCase = async (label: string): Promise<ArchiveCase> => {
    const sessionId = `fault-archive-${label}-${randomSuffix()}`
    const threadId = await rig.newSession({ sessionId, text: 'sleep then archive' })
    const daemon = await rig.spawnDaemonFor({ sessionId })
    const started = join(daemon.home, `started-${sessionId}`)
    const gate = join(daemon.home, `gate-${sessionId}`)
    const runs = join(daemon.home, `runs-${sessionId}`)
    makeFifo({ path: gate })
    const input = {
      description: 'gated',
      command: `touch ${started}; echo run >> ${runs}; cat ${gate}; echo done`,
    }
    const hostA = await spawnHost({
      label: `${label}-a`,
      daemonUrl: daemon.url,
      scripts: {
        [sessionId]: [
          { calls: [{ callId: CALL_ID, name: 'bash', input }] },
          { text: 'a finished' },
          { text: 'never reached' },
        ],
      },
    })
    await rig.claim({ sessionId, label: `${label}-a`, timeoutMs: 30_000 })
    await rig.waitForSeq({
      threadId,
      want: (rows) =>
        rows.some((row) => row.type === 'tool-dispatched' && callIdOf(row) === CALL_ID),
      timeoutMs: 20_000,
    })
    await waitForFile({ path: started })
    expect(bashAlive(gate)).toBe(true)
    return { sessionId, threadId, daemon, gate, runs, hostA }
  }

  const archive = async (sessionId: string): Promise<void> => {
    await rig.plane.setSessionArchived({
      sessionId,
      archivedAt: new Date().toISOString(),
    })
  }

  const expectStoppedOnce = async (args: {
    threadId: string
    sessionId: string
  }): Promise<void> => {
    await waitFor({
      check: async () => {
        const rows = await readEvents({ plane: rig.plane, threadId: args.threadId })
        return rows.some((row) => row.type === 'turn-ended') && consumedStopsOf(rows).length > 0
      },
      what: 'the stopped turn-ended row and the consumed stop',
      timeoutMs: 30_000,
    })
    await waitFor({
      check: async () =>
        (await readEvents({ plane: rig.plane, threadId: args.threadId })).some(
          (row) =>
            row.type === 'input-consumed' &&
            (row.event as { consumed?: string }).consumed === EInputConsumed.Stop,
        ),
      what: 'the consumed archive stop',
      timeoutMs: 30_000,
    })
    const rows = await readEvents({ plane: rig.plane, threadId: args.threadId })
    const outcomes = rows
      .filter((row) => row.type === 'turn-ended')
      .map((row) => (row.event as { outcome?: string }).outcome)
    expect(outcomes).toEqual([ETurnOutcome.Stopped])
    expect(rows.filter((row) => row.type === 'turn-started')).toHaveLength(1)
    expect(rows.some((row) => row.type === 'assistant-said')).toBe(false)
    expect(consumedStopsOf(rows)).toHaveLength(1)
    const inbox = await rig.plane.readInbox({ sessionId: args.sessionId, afterId: 0, limit: 20 })
    expect(
      inbox.some((entry) => entry.kind === INBOX_KIND_STOP && entry.consumedSeq === null),
    ).toBe(false)
    await waitFor({
      check: async () => {
        const { lease } = await rig.plane.currentLease({ sessionId: args.sessionId })
        return lease.holderHostId === null && lease.wantsHolder === false
      },
      what: 'the freed lease',
    })
  }

  const expectBashCancelled = async (args: ArchiveCase): Promise<void> => {
    await waitFor({ check: () => !bashAlive(args.gate), what: 'the cancelled bash' })
    expect(readFileSync(args.runs, 'utf8').trim().split('\n')).toEqual(['run'])
  }

  const postedAfterArchiveStays = async (args: ArchiveCase): Promise<void> => {
    const posted = await rig.plane.post({
      sessionId: args.sessionId,
      kind: INBOX_KIND_MESSAGE,
      payload: JSON.stringify({ text: 'after the archive', via: EMessageOrigin.Operator }),
    })
    await rig.wake(args.sessionId)
    await sleep(1_500)
    const inbox: InboxEntry[] = await rig.plane.readInbox({
      sessionId: args.sessionId,
      afterId: 0,
      limit: 20,
    })
    const found = inbox.find((entry) => entry.inboxId === posted.inboxId)
    expect(found?.consumedSeq ?? null).toBeNull()
    const rows = await readEvents({ plane: rig.plane, threadId: args.threadId })
    expect(rows.filter((row) => row.type === 'turn-started')).toHaveLength(1)
    expect(rows.some((row) => row.type === 'assistant-said')).toBe(false)
  }

  it('archives a live holder mid-bash: the turn stops once and the bash is cancelled', async () => {
    const found = await beginCase('live')
    await archive(found.sessionId)
    await expectStoppedOnce({ threadId: found.threadId, sessionId: found.sessionId })
    await expectBashCancelled(found)
    const rows = await readEvents({ plane: rig.plane, threadId: found.threadId })
    expect(interruptedResult(rows)).toBe(true)
    expect(
      rows.filter((row) => row.type === 'tool-result' && callIdOf(row) === CALL_ID),
    ).toHaveLength(1)
    await postedAfterArchiveStays(found)
  }, 60_000)

  it('archives after the holder drained mid-bash: the successor stops the turn and cancels the bash', async () => {
    const found = await beginCase('drained')
    found.hostA.kill('SIGTERM')
    await found.hostA.exited
    await archive(found.sessionId)
    await spawnHost({
      label: 'drained-b',
      daemonUrl: found.daemon.url,
      scripts: { [found.sessionId]: [{ text: 'b finished' }] },
    })
    await rig.claim({ sessionId: found.sessionId, label: 'drained-b', timeoutMs: 30_000 })
    await expectStoppedOnce({ threadId: found.threadId, sessionId: found.sessionId })
    expect(
      interruptedResult(await readEvents({ plane: rig.plane, threadId: found.threadId })),
    ).toBe(true)
    await expectBashCancelled(found)
    await postedAfterArchiveStays(found)
  }, 60_000)

  it('archives after the holder was SIGKILLed mid-bash: the successor stops the turn and cancels the bash', async () => {
    const found = await beginCase('killed')
    found.hostA.kill('SIGKILL')
    await found.hostA.exited
    await archive(found.sessionId)
    await spawnHost({
      label: 'killed-b',
      daemonUrl: found.daemon.url,
      scripts: { [found.sessionId]: [{ text: 'b finished' }] },
    })
    await rig.claim({ sessionId: found.sessionId, label: 'killed-b', timeoutMs: 30_000 })
    await expectStoppedOnce({ threadId: found.threadId, sessionId: found.sessionId })
    expect(
      interruptedResult(await readEvents({ plane: rig.plane, threadId: found.threadId })),
    ).toBe(true)
    await expectBashCancelled(found)
    await postedAfterArchiveStays(found)
  }, 60_000)

  it('archives after the pod restarted mid-work: the turn stops once', async () => {
    const found = await beginCase('restart')
    found.hostA.kill('SIGKILL')
    await found.hostA.exited
    await found.daemon.restart({ keepHome: true })
    await archive(found.sessionId)
    await spawnHost({
      label: 'restart-b',
      daemonUrl: found.daemon.url,
      scripts: { [found.sessionId]: [{ text: 'b finished' }] },
    })
    await rig.claim({ sessionId: found.sessionId, label: 'restart-b', timeoutMs: 30_000 })
    await expectStoppedOnce({ threadId: found.threadId, sessionId: found.sessionId })
    expect(readFileSync(found.runs, 'utf8').trim().split('\n')).toEqual(['run'])
    await postedAfterArchiveStays(found)
  }, 60_000)
})
