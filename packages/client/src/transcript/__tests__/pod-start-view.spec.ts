import { describe, expect, it } from 'bun:test'
import {
  EPodPowerPhase,
  ESandboxWakeFailure,
  ESandboxWakeStage,
  ESandboxWakeState,
} from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'

import {
  EWakeRowAction,
  EWakeRowTone,
  POD_START_FAILED_TITLE,
  POD_START_SLOW_AFTER_MS,
  POD_START_SLOW_HINT,
  podStartFactsOf,
  podStartFailedBodyOf,
  podStartHintOf,
  wakeRowViewOf,
} from '../pod-start-view'
import type { SandboxWakeEntry } from '../transcript-model'
import { EAuthor, EEntryKind } from '../transcript-model'

const STARTED_AT = '2026-12-04T14:48:47.901Z'
const START_MS = Date.parse(STARTED_AT)

const AGENT37_REASON =
  'The operation timed out before the instance was ready. Try again, and contact support if it persists.'

const entry = (overrides: Partial<SandboxWakeEntry> = {}): SandboxWakeEntry => ({
  kind: EEntryKind.SandboxWake,
  author: EAuthor.Model,
  key: 'evt_wake',
  text: 'Waking sandbox…',
  state: ESandboxWakeState.Waking,
  provider: 'agent37',
  startedAt: STARTED_AT,
  stage: ESandboxWakeStage.Wake,
  sleptForMs: undefined,
  durationMs: undefined,
  reason: undefined,
  report: undefined,
  failure: undefined,
  sandboxReason: undefined,
  ...overrides,
})

const noPod = { phase: undefined, sandboxReason: undefined }

const failedPod = { phase: EPodPowerPhase.Failed, sandboxReason: AGENT37_REASON }

describe('podStartFactsOf', () => {
  it('reads the power phase and the sandbox reason the panel reads', () => {
    expect(
      podStartFactsOf({
        pod: { phase: 'steady', power: { phase: EPodPowerPhase.Failed } },
        sandbox: {
          status: ESandboxStatus.Waking,
          at: '2026-12-04T14:48:50.000Z',
          reason: AGENT37_REASON,
        },
      }),
    ).toEqual({ phase: EPodPowerPhase.Failed, sandboxReason: AGENT37_REASON })
  })

  it('carries no reason the provider did not give', () => {
    expect(podStartFactsOf(undefined)).toEqual({ phase: undefined, sandboxReason: undefined })
    expect(
      podStartFactsOf({
        pod: { phase: 'steady' },
        sandbox: { status: ESandboxStatus.Waking, at: '2026-12-04T14:48:50.000Z', reason: '  ' },
      }),
    ).toEqual({ phase: undefined, sandboxReason: undefined })
  })
})

describe('wakeRowViewOf on an open wake', () => {
  it('says what the panel says when Agent37 reported the pod failed', () => {
    const row = wakeRowViewOf({
      entry: entry(),
      latest: true,
      pod: failedPod,
      now: START_MS + 10_000,
    })
    expect(row).toMatchObject({
      state: ESandboxWakeState.Failed,
      title: POD_START_FAILED_TITLE,
      body: podStartFailedBodyOf(AGENT37_REASON),
      working: false,
      action: EWakeRowAction.Retry,
      tone: EWakeRowTone.Failed,
    })
  })

  it('counts the wait and stays quiet until the slow threshold', () => {
    const early = wakeRowViewOf({
      entry: entry(),
      latest: true,
      pod: noPod,
      now: START_MS + 12_000,
    })
    expect(early).toMatchObject({
      state: ESandboxWakeState.Waking,
      title: 'Waking sandbox… 12 s',
      body: '',
      working: true,
      startedAt: STARTED_AT,
      tone: EWakeRowTone.Quiet,
    })
    const late = wakeRowViewOf({
      entry: entry(),
      latest: true,
      pod: noPod,
      now: START_MS + POD_START_SLOW_AFTER_MS,
    })
    expect(late.body).toBe(POD_START_SLOW_HINT)
  })

  it('keeps the long-sleep label with the elapsed count', () => {
    const slept = entry({
      sleptForMs: 7 * 3_600_000 + 26 * 60_000,
      text: 'Waking sandbox after 7 h 26 min asleep, this can take a few minutes…',
    })
    const row = wakeRowViewOf({ entry: slept, latest: true, pod: noPod, now: START_MS + 5_000 })
    expect(row.title).toBe(
      'Waking sandbox after 7 h 26 min asleep, this can take a few minutes… 5 s',
    )
  })

  it('stays open on a status that names no failure', () => {
    const row = wakeRowViewOf({
      entry: entry(),
      latest: true,
      pod: { phase: EPodPowerPhase.Starting, sandboxReason: undefined },
      now: START_MS + 1_000,
    })
    expect(row.state).toBe(ESandboxWakeState.Waking)
    expect(row.action).toBeUndefined()
  })

  it('takes the live verdict only for the latest row', () => {
    const row = wakeRowViewOf({
      entry: entry(),
      latest: false,
      pod: failedPod,
      now: START_MS + 1_000,
    })
    expect(row.state).toBe(ESandboxWakeState.Waking)
  })
})

describe('wakeRowViewOf on a closed wake', () => {
  it('names Agent37 and repeats its reason for a provider failure', () => {
    const row = wakeRowViewOf({
      entry: entry({
        state: ESandboxWakeState.Failed,
        failure: ESandboxWakeFailure.Provider,
        durationMs: 9_000,
        reason: 'the model-facing blob',
        sandboxReason: AGENT37_REASON,
      }),
      latest: true,
      pod: failedPod,
      now: START_MS + 300_000,
    })
    expect(row).toMatchObject({
      state: ESandboxWakeState.Failed,
      title: POD_START_FAILED_TITLE,
      body: podStartFailedBodyOf(AGENT37_REASON),
      action: EWakeRowAction.Retry,
      report: undefined,
    })
  })

  it('reads a deadline as attention and says the host stopped waiting', () => {
    const row = wakeRowViewOf({
      entry: entry({
        state: ESandboxWakeState.Failed,
        failure: ESandboxWakeFailure.Deadline,
        durationMs: 300_005,
        reason: 'the model-facing blob',
      }),
      latest: true,
      pod: { phase: EPodPowerPhase.Unknown, sandboxReason: undefined },
      now: START_MS + 300_000,
    })
    expect(row).toMatchObject({
      state: ESandboxWakeState.Failed,
      title: 'Stopped waiting for the pod after 5 min 0 s',
      body: 'Agent37 was still starting it. Send a message or press Start pod to check again.',
      tone: EWakeRowTone.Attention,
    })
    expect(row.body).not.toContain('the model-facing blob')
  })

  it('keeps the setup failure copy the row has always used', () => {
    const row = wakeRowViewOf({
      entry: entry({
        state: ESandboxWakeState.Failed,
        stage: ESandboxWakeStage.Setup,
        durationMs: 9_000,
        reason: 'prepare script exited 1',
      }),
      latest: false,
      pod: noPod,
      now: START_MS,
    })
    expect(row).toMatchObject({
      title: 'Sandbox setup failed',
      body: 'prepare script exited 1',
      tone: EWakeRowTone.Failed,
    })
  })

  it('keeps the old copy for a failure recorded before the structured fields', () => {
    const row = wakeRowViewOf({
      entry: entry({
        state: ESandboxWakeState.Failed,
        durationMs: 9_000,
        reason: 'wake timed out',
      }),
      latest: false,
      pod: noPod,
      now: START_MS,
    })
    expect(row).toMatchObject({
      state: ESandboxWakeState.Failed,
      title: 'Sandbox wake failed',
      body: 'wake timed out',
    })
  })

  it('offers Retry only for the latest row and only while the pod is not running or starting', () => {
    const deadline = entry({
      state: ESandboxWakeState.Failed,
      failure: ESandboxWakeFailure.Deadline,
      durationMs: 300_005,
    })
    const retryWhen = (args: {
      latest: boolean
      phase: EPodPowerPhase | undefined
    }): EWakeRowAction | undefined =>
      wakeRowViewOf({
        entry: deadline,
        latest: args.latest,
        pod: { phase: args.phase, sandboxReason: undefined },
        now: START_MS,
      }).action
    expect(retryWhen({ latest: true, phase: EPodPowerPhase.Unknown })).toBe(EWakeRowAction.Retry)
    expect(retryWhen({ latest: true, phase: EPodPowerPhase.Asleep })).toBe(EWakeRowAction.Retry)
    expect(retryWhen({ latest: true, phase: EPodPowerPhase.Running })).toBeUndefined()
    expect(retryWhen({ latest: true, phase: EPodPowerPhase.Starting })).toBeUndefined()
    expect(retryWhen({ latest: false, phase: EPodPowerPhase.Unknown })).toBeUndefined()
  })

  it('keeps the report for the copy action', () => {
    const row = wakeRowViewOf({
      entry: entry({
        state: ESandboxWakeState.Failed,
        failure: ESandboxWakeFailure.Deadline,
        durationMs: 300_005,
        report: 'session s1',
      }),
      latest: false,
      pod: noPod,
      now: START_MS,
    })
    expect(row.report).toBe('session s1')
  })

  it('keeps a ready and an interrupted row as they were', () => {
    const ready = wakeRowViewOf({
      entry: entry({
        state: ESandboxWakeState.Ready,
        text: 'Woke sandbox in 89 s',
        durationMs: 89_000,
      }),
      latest: true,
      pod: failedPod,
      now: START_MS,
    })
    expect(ready).toMatchObject({ title: 'Woke sandbox in 89 s', body: '', tone: EWakeRowTone.Ok })
    const interrupted = wakeRowViewOf({
      entry: entry({ state: ESandboxWakeState.Interrupted, text: 'Sandbox wake interrupted' }),
      latest: true,
      pod: noPod,
      now: START_MS,
    })
    expect(interrupted).toMatchObject({
      title: 'Sandbox wake interrupted',
      tone: EWakeRowTone.Attention,
    })
  })
})

describe('podStartHintOf', () => {
  const openWake = { startedAt: STARTED_AT }

  it('hints once Agent37 has been starting the pod past the slow threshold', () => {
    expect(
      podStartHintOf({
        pod: { phase: EPodPowerPhase.Starting, sandboxReason: undefined },
        openWake,
        now: START_MS + POD_START_SLOW_AFTER_MS - 1,
      }),
    ).toBeUndefined()
    expect(
      podStartHintOf({
        pod: { phase: EPodPowerPhase.Starting, sandboxReason: undefined },
        openWake,
        now: START_MS + POD_START_SLOW_AFTER_MS,
      }),
    ).toBe(POD_START_SLOW_HINT)
  })

  it('says nothing without an open wake or before the provider starts', () => {
    expect(
      podStartHintOf({
        pod: { phase: EPodPowerPhase.Starting, sandboxReason: undefined },
        openWake: undefined,
        now: START_MS + 300_000,
      }),
    ).toBeUndefined()
    expect(
      podStartHintOf({
        pod: { phase: EPodPowerPhase.Asleep, sandboxReason: undefined },
        openWake,
        now: START_MS + 300_000,
      }),
    ).toBeUndefined()
  })
})
