import { describe, expect, it } from 'bun:test'

import {
  EPodPowerPhase,
  EPublisher,
  ESessionStatus,
  ETurnCause,
  type Hash,
  initialSessionViewState,
  initialStatusFacts,
  type RecordEvent,
  type SessionViewState,
  stepStatusFacts,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
} from '@dltech/atlas-core'

import type { ControlTx, SessionDigestRow } from '../src/port'
import { digestPowerOf, digestStatusOf, withDigestViews } from '../src/session-digest-view'

const AT = '2026-12-04T12:00:00.000Z'
const THREAD = toThreadId('t-1')
const HASH = 'a'.repeat(64) as Hash

let seq = 0

const envelope = (): Pick<
  RecordEvent,
  'id' | 'seq' | 'threadId' | 'runId' | 'depth' | 'at' | 'epoch' | 'prevHash'
> => {
  seq += 1
  return {
    id: toEventId(`t:${seq}`),
    seq,
    threadId: THREAD,
    runId: toRunId('run-1'),
    depth: 0,
    at: AT,
    epoch: 1,
    prevHash: HASH,
  }
}

const TURN_STARTED: RecordEvent = {
  ...envelope(),
  type: 'turn-started',
  turnId: 'turn-1',
  cause: ETurnCause.Input,
}

const USER_SAID: RecordEvent = { ...envelope(), type: 'user-said', text: 'hi' }

const TOOL_DISPATCHED: RecordEvent = {
  ...envelope(),
  type: 'tool-dispatched',
  callId: toCallId('c1'),
  name: 'bash',
}

const stateOf = (events: readonly RecordEvent[]): SessionViewState => ({
  ...initialSessionViewState,
  facts: events.reduce(stepStatusFacts, initialStatusFacts),
})

const ROW: SessionDigestRow = {
  sessionId: 's-1',
  userId: 'u-1',
  projectId: 'p-1',
  title: null,
  mainThreadId: 't-1',
  createdAt: AT,
  archivedAt: null,
  deletedAt: null,
  modelRef: 'anthropic/claude-haiku-4-5',
  modelEffort: 'medium',
  modelFast: false,
  credentialSource: 'platform',
  sandboxInstanceId: null,
  sandboxStatus: 'sleeping',
  sandboxStatusAt: AT,
  sandboxStatusReason: 'The operation timed out before the instance was ready.',
  spawnedBySessionId: null,
  nested: true,
  podSessionId: null,
  podDesiredVcpus: null,
  podDesiredMemoryGb: null,
  podDesiredDiskGb: null,
  podSizeGeneration: 0,
  podActualVcpus: null,
  podActualMemoryGb: null,
  podAppliedGeneration: null,
  podResizeError: null,
  podWaitingSince: null,
  podParkedAt: null,
  podParkError: null,
  routineId: null,
  publisher: EPublisher.Operator,
  lastEventAt: null,
  lastAssistantSeq: 0,
  lastTurn: null,
  headSeq: 0,
  readSeq: null,
  firstMessageText: null,
  firstMessageAt: null,
}

const txOf = (): ControlTx =>
  ({
    readDigestViews: async () => ({
      threads: [
        { threadId: 't-1', sessionId: 's-1', headSeq: 0, headHash: HASH, visibility: 'visible' },
      ],
      views: [],
      leases: [],
      liveSessionIds: new Set<string>(),
      openLinkSessionIds: new Set<string>(),
      queuedSince: new Map<string, string>(),
      pullRequests: [],
    }),
  }) as unknown as ControlTx

describe('the status the session list derives', () => {
  it('reads a dispatched tool as waiting for the pod the server says is starting', () => {
    const state = stateOf([TURN_STARTED, USER_SAID, TOOL_DISPATCHED])
    const starting = digestStatusOf({
      state,
      live: true,
      openLink: false,
      queuedSince: null,
      podStarting: true,
      now: AT,
    })
    const settledPod = digestStatusOf({
      state,
      live: true,
      openLink: false,
      queuedSince: null,
      now: AT,
    })

    expect(starting.state).toBe(ESessionStatus.WaitingForSandbox)
    expect(settledPod.state).toBe(ESessionStatus.RunningTool)
  })
})

describe('the pod facts the session list carries', () => {
  it('reads the phase the truth rule gives the row', () => {
    expect(digestPowerOf(ROW)).toEqual({ phase: EPodPowerPhase.Failed, since: AT })
    expect(digestPowerOf({ ...ROW, sandboxStatusReason: null })).toEqual({
      phase: EPodPowerPhase.Asleep,
      since: AT,
    })
    expect(digestPowerOf({ ...ROW, sandboxStatus: null, sandboxStatusAt: null })).toEqual({
      phase: EPodPowerPhase.Unknown,
    })
  })

  it('carries the reason a start failed beside the sandbox status', async () => {
    const read = await withDigestViews({ tx: txOf(), rows: [ROW], now: AT, withView: true })

    expect(read.digests[0]?.view?.sandbox?.reason).toBe(ROW.sandboxStatusReason ?? undefined)
  })
})
