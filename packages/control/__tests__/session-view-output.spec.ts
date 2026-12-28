import { beforeEach, describe, expect, it } from 'bun:test'

import {
  EInputConsumed,
  EInputKind,
  EPodPowerPhase,
  ESessionStatus,
  ESetupPhase,
  ETurnCause,
  podSizingOf,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { ECommandState, ECredentialSource, ESandboxStatus } from '@dltech/atlas-protocol'

import {
  appendBodies,
  HOLDER_HOST,
  makeHarness,
  said,
  seedGranted,
  SESSION,
  T0,
  THREAD,
  type Harness,
} from '../src/testing/conformance/support'
import { branches, prStateOf } from '../src/testing/conformance/conformance-views.fixture'
import { InMemoryControlStore } from '../src/testing/memory'

const LATER = '2026-11-02T12:05:00.000Z'
const PAST_SETUP_LIMIT = '2026-11-02T12:30:00.000Z'
const INSTANCE = 'instance-1'
const REASON = 'The instance could not start.'

const setupStarted: RecordEventBody = {
  type: 'sandbox-setup-reported',
  phase: ESetupPhase.Started,
  text: 'running bun install',
  failed: false,
}

const commandPosted = (inboxId: number): RecordEventBody => ({
  type: 'input-posted',
  inboxId,
  kind: 'command:rewind',
  postedAt: T0,
})

const startFailed: RecordEventBody = {
  type: 'session-start-failed',
  reason: 'the clone failed',
  inboxHead: 0,
  permanent: true,
}

describe('the output of a session view read', () => {
  let store: InMemoryControlStore
  let harness: Harness
  let epoch: number

  const readView = async () =>
    (await harness.plane.readSessionView({ sessionId: SESSION, threadId: THREAD })).value
  const readStatus = async () => (await readView()).status
  const readBusy = () => harness.plane.readSessionBusy({ sessionId: SESSION, threadId: THREAD })
  const append = (bodies: readonly RecordEventBody[]) => appendBodies({ harness, epoch, bodies })
  const reportSandbox = (params: { status: string; reason?: string }) =>
    harness.plane.setSandboxStatus({ sandboxInstanceId: INSTANCE, at: LATER, ...params })

  const postMessage = () =>
    harness.plane.post({
      sessionId: SESSION,
      kind: EInputKind.Message,
      payload: '{"text":"next","via":"operator"}',
    })

  beforeEach(async () => {
    store = new InMemoryControlStore({ clock: () => T0 })
    harness = makeHarness(store)
    epoch = await seedGranted(harness)
    store.markHostPresent(HOLDER_HOST)
    await harness.plane.setSandboxInstanceId({ sessionId: SESSION, sandboxInstanceId: INSTANCE })
  })

  it('leaves out every part a new session has nothing to say about', async () => {
    expect(await readStatus()).toStrictEqual({
      state: ESessionStatus.Preparing,
      lease: { epoch, holderHostId: HOLDER_HOST, live: true },
      credentialSource: ECredentialSource.Platform,
      pod: {
        phase: 'steady',
        sizing: podSizingOf(),
        power: { phase: EPodPowerPhase.Unknown },
      },
    })
  })

  it('carries the reason, the setup run, the sandbox, the queue and the commands together', async () => {
    await append([
      setupStarted,
      said('go'),
      commandPosted(7),
      { type: 'input-consumed', inboxId: 7, consumed: EInputConsumed.Command },
      commandPosted(8),
    ])
    await reportSandbox({ status: 'failed', reason: REASON })
    const posted = await postMessage()

    const { pod, ...status } = await readStatus()
    expect(status).toStrictEqual({
      state: ESessionStatus.RunningCommand,
      reason: 'rewind',
      since: T0,
      setupRunning: true,
      lease: { epoch, holderHostId: HOLDER_HOST, live: true },
      sandbox: { status: ESandboxStatus.Failed, at: LATER, reason: REASON },
      credentialSource: ECredentialSource.Platform,
      queued: [{ inboxId: posted.inboxId, text: 'next', postedAt: T0 }],
      commands: [
        { inboxId: 7, name: 'rewind', postedAt: T0, state: ECommandState.Running },
        { inboxId: 8, name: 'rewind', postedAt: T0, state: ECommandState.Queued },
      ],
    })
    expect(pod?.power).toEqual({ phase: EPodPowerPhase.Failed, since: LATER })
  })

  it('leaves the reason out of a sandbox report that has none, and drops a status it does not know', async () => {
    await reportSandbox({ status: 'running' })
    expect((await readStatus()).sandbox).toStrictEqual({
      status: ESandboxStatus.Running,
      at: LATER,
    })

    await harness.plane.setSandboxStatus({
      sandboxInstanceId: INSTANCE,
      status: 'melting',
      at: PAST_SETUP_LIMIT,
    })
    const status = await readStatus()
    expect(status).not.toHaveProperty('sandbox')
    expect(status.pod?.power).toEqual({ phase: EPodPowerPhase.Unknown })
  })

  it('reports a resize that failed over one that waits, and one that waits over one that runs', async () => {
    const { plane } = harness
    const phase = async () => (await readStatus()).pod?.phase
    const generation = await plane.recordPodDesired({ sessionId: SESSION, vcpus: 4, memoryGb: 8 })
    expect(await phase()).toBe('resizing')
    await plane.recordPodWaiting({ sessionId: SESSION, generation, since: T0 })
    expect(await phase()).toBe('waiting')
    await plane.recordPodFailed({ sessionId: SESSION, generation, error: 'no capacity' })
    expect((await readStatus()).pod).toMatchObject({
      phase: 'failed',
      error: 'no capacity',
      desiredShape: { vcpus: 4, memoryGb: 8 },
      desiredVcpus: 4,
    })
  })

  it('ends the setup run by the clock of the read, in the view and in the busy read', async () => {
    await append([setupStarted])
    harness.setNow(LATER)
    expect((await readStatus()).setupRunning).toBe(true)
    expect((await readBusy()).setupRunning).toBe(true)

    harness.setNow(PAST_SETUP_LIMIT)
    expect(await readStatus()).not.toHaveProperty('setupRunning')
    expect((await readBusy()).setupRunning).toBe(false)
  })

  it('reports an open turn as thinking under a live host, and as resuming once that host is gone', async () => {
    await append([{ type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input }, said('go')])
    expect(await readStatus()).toMatchObject({
      state: ESessionStatus.Thinking,
      lease: { live: true },
    })
    store.markHostAbsent(HOLDER_HOST)
    expect(await readStatus()).toMatchObject({
      state: ESessionStatus.Resuming,
      lease: { epoch, holderHostId: HOLDER_HOST, live: false },
    })
  })

  it('queues a session again once a message follows its failed start', async () => {
    await append([startFailed])
    expect(await readStatus()).toMatchObject({
      state: ESessionStatus.StartFailed,
      reason: 'the clone failed',
      since: T0,
    })
    await append([{ type: 'input-posted', inboxId: 1, kind: EInputKind.Message, postedAt: LATER }])
    expect(await readStatus()).toMatchObject({ state: ESessionStatus.Queued, since: LATER })
  })

  it('queues a prepared session from the time its oldest unread message was posted', async () => {
    await append([said('go')])
    harness.setNow(LATER)
    await postMessage()
    harness.setNow(PAST_SETUP_LIMIT)
    await postMessage()
    expect(await readStatus()).toMatchObject({ state: ESessionStatus.Queued, since: LATER })
  })

  it('lists each pull request with its whole state, without the session it belongs to', async () => {
    store.setPrState({
      ...prStateOf({ number: 7, state: 'open', updatedAt: T0 }),
      checksRunning: 1,
      checksPassed: 2,
      checksFailed: 3,
      checksExpected: 6,
      mergeable: false,
      mergeQueued: true,
    })
    store.setPrState({
      ...prStateOf({ number: 8, state: 'merged', updatedAt: LATER }),
      autoMerge: true,
      mergeable: null,
    })
    await append([branches])

    expect((await readView()).pullRequests).toStrictEqual([
      {
        repo: 'acme/app',
        number: 7,
        url: 'https://github.com/acme/app/pull/7',
        branch: 'feat',
        state: {
          title: 'PR 7',
          state: 'open',
          headSha: 'b2',
          checks: { running: 1, passed: 2, failed: 3, expected: 6 },
          mergeable: false,
          mergeQueued: true,
          autoMerge: false,
          updatedAt: T0,
        },
      },
      {
        repo: 'acme/app',
        number: 8,
        url: 'https://github.com/acme/app/pull/8',
        branch: 'feat',
        state: {
          title: 'PR 8',
          state: 'merged',
          headSha: 'b2',
          checks: { running: 0, passed: 2, failed: 0, expected: 0 },
          mergeable: null,
          mergeQueued: false,
          autoMerge: true,
          updatedAt: LATER,
        },
      },
    ])
  })
})
