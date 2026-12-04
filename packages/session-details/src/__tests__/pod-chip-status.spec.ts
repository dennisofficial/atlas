import { describe, expect, it } from 'bun:test'

import { EPodPowerPhase } from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'

import { podChipStatusOf } from '../pod-chip-status'
import { EPodState } from '../pod-state'

const podOf = (power: EPodPowerPhase | undefined) => ({
  desiredVcpus: 4,
  actualVcpus: 4,
  phase: 'steady' as const,
  ...(power === undefined ? {} : { power: { phase: power } }),
})

const stateOf = (args: { power?: EPodPowerPhase; live?: boolean }) =>
  podChipStatusOf({ pod: podOf(args.power), live: args.live ?? true })?.state

describe('podChipStatusOf', () => {
  it('renders nothing when the server pushes no pod state', () => {
    expect(podChipStatusOf({ pod: undefined, live: true })).toBeNull()
  })

  it('shows the applied size of a steady pod', () => {
    expect(podChipStatusOf({ pod: podOf(EPodPowerPhase.Running), live: true })).toEqual({
      state: EPodState.Running,
      vcpus: 4,
      phase: 'steady',
    })
  })

  it('keeps the applied size and names the target while resizing', () => {
    expect(
      podChipStatusOf({
        pod: {
          desiredVcpus: 8,
          actualVcpus: 4,
          phase: 'resizing',
          power: { phase: EPodPowerPhase.Running },
        },
        live: true,
      }),
    ).toEqual({ state: EPodState.Running, vcpus: 4, pendingVcpus: 8, phase: 'resizing' })
  })

  it('keeps the applied size and names the target while the resize waits for idle', () => {
    expect(
      podChipStatusOf({
        pod: {
          desiredVcpus: 8,
          actualVcpus: 4,
          phase: 'waiting',
          power: { phase: EPodPowerPhase.Running },
        },
        live: true,
      }),
    ).toEqual({ state: EPodState.Running, vcpus: 4, pendingVcpus: 8, phase: 'waiting' })
  })

  it('carries the error of a failed resize', () => {
    expect(
      podChipStatusOf({
        pod: {
          desiredVcpus: 8,
          actualVcpus: 4,
          phase: 'failed',
          power: { phase: EPodPowerPhase.Failed },
        },
        live: true,
      }),
    ).toEqual({
      state: EPodState.Failed,
      vcpus: 4,
      pendingVcpus: 8,
      phase: 'failed',
    })
  })

  it('starts a pod the phase says is coming up', () => {
    expect(stateOf({ power: EPodPowerPhase.Starting })).toBe(EPodState.Starting)
  })

  it('runs a pod the phase says is up', () => {
    expect(stateOf({ power: EPodPowerPhase.Running, live: false })).toBe(EPodState.Running)
  })

  it('names a pod the phase says is stopping', () => {
    expect(podChipStatusOf({ pod: podOf(EPodPowerPhase.Stopping), live: true })).toEqual({
      state: EPodState.Stopped,
      label: 'Stopping',
      vcpus: 4,
      phase: 'steady',
    })
  })

  it('parks a pod the phase says is asleep and says it sleeps', () => {
    expect(
      podChipStatusOf({
        pod: podOf(EPodPowerPhase.Asleep),
        live: true,
        sandbox: { status: ESandboxStatus.Sleeping, at: '2026-11-21T09:30:00.000Z' },
      }),
    ).toEqual({ state: EPodState.Parked, label: 'Sleeping', vcpus: 4, phase: 'steady' })
  })

  it('fails a pod the phase says failed and carries the reason it declared', () => {
    expect(
      podChipStatusOf({
        pod: podOf(EPodPowerPhase.Failed),
        live: true,
        sandbox: {
          status: ESandboxStatus.Failed,
          at: '2026-11-21T09:30:00.000Z',
          reason: 'no capacity in us',
        },
      }),
    ).toEqual({
      state: EPodState.Failed,
      reason: 'no capacity in us',
      vcpus: 4,
      phase: 'steady',
    })
  })

  it('keeps the failure text off a start that is still going', () => {
    expect(
      podChipStatusOf({
        pod: podOf(EPodPowerPhase.Starting),
        live: true,
        sandbox: {
          status: ESandboxStatus.Waking,
          at: '2026-11-21T09:30:00.000Z',
          reason: 'the last attempt timed out',
        },
      })?.reason,
    ).toBeUndefined()
  })

  it('shows unknown rather than reading the lease when Agent37 has reported nothing', () => {
    expect(stateOf({ power: EPodPowerPhase.Unknown, live: true })).toBe(EPodState.Unknown)
    expect(stateOf({ power: EPodPowerPhase.Unknown, live: false })).toBe(EPodState.Unknown)
  })

  it('falls back to the lease when the server ships no phase', () => {
    expect(stateOf({ live: true })).toBe(EPodState.Running)
    expect(stateOf({ live: false })).toBe(EPodState.Parked)
  })
})
