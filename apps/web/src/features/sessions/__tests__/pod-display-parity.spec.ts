import { describe, expect, it } from 'bun:test'

import {
  EPodPowerPhase,
  ESandboxWakeStage,
  ESandboxWakeState,
  ESessionStatus,
  type PodPower,
  podPowerOf,
} from '@dltech/atlas-core'
import { ESessionDisplay, sessionDisplayOf } from '@dltech/atlas-client/stream'
import {
  EAuthor,
  EEntryKind,
  type SandboxWakeEntry,
  podStartFactsOf,
  wakeRowViewOf,
} from '@dltech/atlas-client/transcript'
import { EPodState, podSectionViewOf } from '@dltech/atlas-session-details'
import {
  ESandboxStatus,
  type SessionSandboxStatus,
  type SessionStatusOutput,
} from '@dltech/atlas-protocol'

import { EHeaderState } from '@/features/threads/data/header-model'

import { headerStateOfSession } from '../data/session-state'

const AT = '2026-12-04T14:48:50.000Z'
const LEASE = { epoch: 1, holderHostId: 1, live: true }

const DISPLAY_OF_PHASE: Record<EPodPowerPhase, ESessionDisplay> = {
  [EPodPowerPhase.Unknown]: ESessionDisplay.Idle,
  [EPodPowerPhase.Starting]: ESessionDisplay.Starting,
  [EPodPowerPhase.Running]: ESessionDisplay.Idle,
  [EPodPowerPhase.Stopping]: ESessionDisplay.Parked,
  [EPodPowerPhase.Asleep]: ESessionDisplay.Parked,
  [EPodPowerPhase.Failed]: ESessionDisplay.PodFailed,
}

const HEADER_OF_PHASE: Record<EPodPowerPhase, EHeaderState> = {
  [EPodPowerPhase.Unknown]: EHeaderState.Idle,
  [EPodPowerPhase.Starting]: EHeaderState.PodStarting,
  [EPodPowerPhase.Running]: EHeaderState.Idle,
  [EPodPowerPhase.Stopping]: EHeaderState.Idle,
  [EPodPowerPhase.Asleep]: EHeaderState.Idle,
  [EPodPowerPhase.Failed]: EHeaderState.PodFailed,
}

const PANEL_OF_PHASE: Record<EPodPowerPhase, EPodState> = {
  [EPodPowerPhase.Unknown]: EPodState.Unknown,
  [EPodPowerPhase.Starting]: EPodState.Starting,
  [EPodPowerPhase.Running]: EPodState.Running,
  [EPodPowerPhase.Stopping]: EPodState.Stopped,
  [EPodPowerPhase.Asleep]: EPodState.Parked,
  [EPodPowerPhase.Failed]: EPodState.Failed,
}

type PodCase = {
  name: string
  sandboxStatus?: ESandboxStatus | undefined
  reason?: string | undefined
}

const powerOf = (args: PodCase): PodPower | undefined =>
  args.sandboxStatus === undefined
    ? undefined
    : podPowerOf({
        sandboxStatus: args.sandboxStatus,
        sandboxStatusAt: AT,
        sandboxStatusReason: args.reason ?? null,
        parkError: null,
      })

const sandboxOf = (args: PodCase): SessionSandboxStatus | undefined =>
  args.sandboxStatus === undefined
    ? undefined
    : {
        status: args.sandboxStatus,
        at: AT,
        ...(args.reason === undefined ? {} : { reason: args.reason }),
      }

const statusOf = (power: PodPower | undefined): SessionStatusOutput =>
  ({
    state: ESessionStatus.Idle,
    lease: LEASE,
    ...(power === undefined ? {} : { pod: { phase: 'steady' as const, power } }),
  }) as SessionStatusOutput

const wakeEntry = (): SandboxWakeEntry => ({
  kind: EEntryKind.SandboxWake,
  author: EAuthor.Model,
  key: 'evt_wake',
  text: 'Waking sandbox…',
  state: ESandboxWakeState.Waking,
  provider: 'agent37',
  startedAt: AT,
  stage: ESandboxWakeStage.Wake,
  sleptForMs: undefined,
  durationMs: undefined,
  reason: undefined,
  report: undefined,
  failure: undefined,
  sandboxReason: undefined,
})

const CASES: readonly PodCase[] = [
  { name: 'waking with no reason', sandboxStatus: ESandboxStatus.Waking },
  { name: 'waking with a stale reason', sandboxStatus: ESandboxStatus.Waking, reason: 'timed out' },
  {
    name: 'asleep with a stale reason',
    sandboxStatus: ESandboxStatus.Sleeping,
    reason: 'timed out',
  },
  { name: 'asleep', sandboxStatus: ESandboxStatus.Sleeping },
  { name: 'running', sandboxStatus: ESandboxStatus.Running },
  { name: 'failed', sandboxStatus: ESandboxStatus.Failed, reason: 'no capacity in us' },
  { name: 'failed with no reason', sandboxStatus: ESandboxStatus.Failed },
  { name: 'stopping', sandboxStatus: ESandboxStatus.Stopping },
  { name: 'no status at all' },
]

describe('the pod phase every surface shows', () => {
  for (const podCase of CASES) {
    it(`agrees on ${podCase.name}`, () => {
      const power = powerOf(podCase)
      const phase = power?.phase

      const display = sessionDisplayOf({ state: ESessionStatus.Idle, power })
      const header = headerStateOfSession(statusOf(power))
      const panel = podSectionViewOf({
        pod: power === undefined ? { phase: 'steady' } : { phase: 'steady', power },
        live: true,
        sandbox: sandboxOf(podCase),
      })

      if (phase === undefined) {
        expect(display).toBe(ESessionDisplay.Idle)
        expect(header).toBe(EHeaderState.Idle)
        expect(panel.state).toBe(EPodState.Running)
        return
      }

      expect(display).toBe(DISPLAY_OF_PHASE[phase])
      expect(header).toBe(HEADER_OF_PHASE[phase])
      expect(panel.state).toBe(PANEL_OF_PHASE[phase])
    })
  }

  it('names a running pod idle on the row and in the header, and running in the panel', () => {
    const power = powerOf({ sandboxStatus: ESandboxStatus.Running })
    expect(sessionDisplayOf({ state: ESessionStatus.Idle, power })).toBe(ESessionDisplay.Idle)
    expect(headerStateOfSession(statusOf(power))).toBe(EHeaderState.Idle)
    expect(
      podSectionViewOf({
        pod: { phase: 'steady', power },
        live: true,
        sandbox: sandboxOf({ sandboxStatus: ESandboxStatus.Running }),
      }).state,
    ).toBe(EPodState.Running)
  })

  it('names a sleeping pod parked on the row and in the panel', () => {
    const power = powerOf({ sandboxStatus: ESandboxStatus.Sleeping })
    expect(sessionDisplayOf({ state: ESessionStatus.Idle, power })).toBe(ESessionDisplay.Parked)
    expect(headerStateOfSession(statusOf(power))).toBe(EHeaderState.Idle)
    expect(
      podSectionViewOf({
        pod: { phase: 'steady', power },
        live: true,
        sandbox: sandboxOf({ sandboxStatus: ESandboxStatus.Sleeping }),
      }).state,
    ).toBe(EPodState.Parked)
  })

  it('names a failed pod that gave no reason on the row and in the panel', () => {
    const power = powerOf({ sandboxStatus: ESandboxStatus.Failed })
    if (power === undefined) throw new Error('fixture drift')
    const row = wakeRowViewOf({
      entry: wakeEntry(),
      latest: true,
      pod: podStartFactsOf(statusOf(power)),
      now: Date.parse(AT),
    })
    const panel = podSectionViewOf({
      pod: { phase: 'steady', power },
      live: true,
      sandbox: sandboxOf({ name: 'failed with no reason', sandboxStatus: ESandboxStatus.Failed }),
    })

    expect(panel.powerFailure).toBe(row.body)
    expect(row.body).toBe('Agent37 reports the pod failed. Your files are safe.')
  })
})
