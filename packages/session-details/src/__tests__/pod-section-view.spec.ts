import { describe, expect, it } from 'bun:test'

import { EPodPowerPhase, ESessionStatus, podPowerOf } from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'

import { podBusyOfView, podSectionViewOf } from '../pod-section-view'
import { EPodState } from '../pod-state'
import { sessionViewModelOf } from '../session-view-model'

const idleView = sessionViewModelOf(undefined)
const busyView = {
  ...idleView,
  shells: { running: 1, awaitingInput: false, labels: ['dev server'], rows: [] },
}

describe('podSectionViewOf', () => {
  it('keeps the section with the default shape before the pod state is pushed', () => {
    const view = podSectionViewOf({ pod: undefined, live: false })
    expect(view.state).toBe(EPodState.Parked)
    expect(view.shape).toEqual({ vcpus: 2, memoryGb: 4 })
  })

  it('reads the shape, the sizes and the resize phase off the pushed pod', () => {
    const view = podSectionViewOf({
      pod: {
        shape: { vcpus: 4, memoryGb: 16 },
        desiredShape: { vcpus: 8, memoryGb: 64 },
        phase: 'resizing',
        sizing: {
          cap: 8,
          offered: [
            { vcpus: 4, memoryGb: 16 },
            { vcpus: 8, memoryGb: 64 },
          ],
          unavailable: [{ shape: { vcpus: 8, memoryGb: 64 }, reason: 'Needs Pro plan' }],
        },
      },
      live: true,
      sandbox: { status: ESandboxStatus.Running, at: '2026-11-21T10:00:00.000Z' },
    })
    expect(view).toEqual({
      state: EPodState.Running,
      shape: { vcpus: 4, memoryGb: 16 },
      shapes: [
        { vcpus: 4, memoryGb: 16 },
        { vcpus: 8, memoryGb: 64 },
      ],
      unavailable: [{ shape: { vcpus: 8, memoryGb: 64 }, reason: 'Needs Pro plan' }],
      pendingShape: { vcpus: 8, memoryGb: 64 },
    })
  })

  it('carries the disk limit off the pushed pod, for a section with no live sample', () => {
    const pod = {
      phase: 'steady' as const,
      diskGb: 40,
      sizing: { cap: 8, offered: [], unavailable: [] },
    }
    expect(podSectionViewOf({ pod, live: true })?.diskGb).toBe(40)
    expect(podSectionViewOf({ pod, live: true })?.pendingDiskGb).toBeUndefined()
    expect(podSectionViewOf({ pod: undefined, live: false })?.diskGb).toBeUndefined()
  })

  it('carries the disk a resize in flight grows to', () => {
    const pod = {
      phase: 'resizing' as const,
      diskGb: 40,
      sizing: { cap: 8, offered: [], unavailable: [] },
    }
    expect(podSectionViewOf({ pod, live: true })?.pendingDiskGb).toBe(40)
  })

  it('takes the phase the server records over the lease', () => {
    const view = podSectionViewOf({
      pod: {
        phase: 'steady',
        sizing: { cap: 8, offered: [], unavailable: [] },
        power: { phase: EPodPowerPhase.Asleep },
      },
      live: true,
      sandbox: { status: ESandboxStatus.Sleeping, at: '2026-11-21T10:00:00.000Z' },
    })
    expect(view?.state).toBe(EPodState.Parked)
  })

  it('falls back to the lease for a sandbox that declares nothing', () => {
    const live = podSectionViewOf({
      pod: { phase: 'steady', sizing: { cap: 8, offered: [], unavailable: [] } },
      live: true,
    })
    const parked = podSectionViewOf({
      pod: { phase: 'steady', sizing: { cap: 8, offered: [], unavailable: [] } },
      live: false,
    })
    expect(live?.state).toBe(EPodState.Running)
    expect(parked?.state).toBe(EPodState.Parked)
  })

  it('marks the resize that waits for the pod to go idle', () => {
    const waiting = podSectionViewOf({
      pod: {
        shape: { vcpus: 4, memoryGb: 16 },
        desiredShape: { vcpus: 8, memoryGb: 64 },
        phase: 'waiting',
        sizing: { cap: 8, offered: [], unavailable: [] },
      },
      live: true,
    })
    expect(waiting.resizeWaiting).toBe(true)
    expect(waiting.pendingShape).toEqual({ vcpus: 8, memoryGb: 64 })
    const steady = podSectionViewOf({
      pod: {
        desiredShape: { vcpus: 8, memoryGb: 64 },
        phase: 'steady',
        sizing: { cap: 8, offered: [], unavailable: [] },
      },
      live: true,
    })
    expect(steady.resizeWaiting).toBeUndefined()
  })

  it('names a failed resize and offers a shape when the pod has not reported one', () => {
    const view = podSectionViewOf({
      pod: {
        phase: 'failed',
        error: 'vCPUs above 8 need an Enterprise plan',
        sizing: { cap: 8, offered: [], unavailable: [] },
      },
      live: true,
    })
    expect(view?.resizeError).toBe('vCPUs above 8 need an Enterprise plan')
    expect(view?.shape).toEqual({ vcpus: 2, memoryGb: 4 })
  })

  it('keeps the cpu of a pod whose memory was never recorded, instead of the default shape', () => {
    const view = podSectionViewOf({
      pod: {
        shape: { vcpus: 4, memoryGb: null },
        actualVcpus: 4,
        phase: 'steady',
        sizing: {
          cap: 8,
          offered: [
            { vcpus: 2, memoryGb: 4 },
            { vcpus: 4, memoryGb: 8 },
            { vcpus: 4, memoryGb: 32 },
            { vcpus: 8, memoryGb: 64 },
          ],
          unavailable: [],
        },
      },
      live: false,
      sandbox: { status: ESandboxStatus.Sleeping, at: '2026-11-21T10:00:00.000Z' },
    })

    expect(view?.shape).toEqual({ vcpus: 4, memoryGb: 8 })
  })

  it('shows unknown rather than a lease state when Agent37 has reported nothing', () => {
    const pod = { phase: 'steady' as const, power: { phase: EPodPowerPhase.Unknown } }
    expect(podSectionViewOf({ pod, live: true }).state).toBe(EPodState.Unknown)
    expect(podSectionViewOf({ pod, live: false }).state).toBe(EPodState.Unknown)
  })

  it('carries the power phase the server records', () => {
    const stopping = podSectionViewOf({
      pod: { phase: 'steady', power: { phase: EPodPowerPhase.Stopping } },
      live: true,
      sandbox: { status: ESandboxStatus.Running, at: '2026-11-21T10:00:00.000Z' },
    })
    expect(stopping.powerPhase).toBe(EPodPowerPhase.Stopping)
    expect(stopping.state).toBe(EPodState.Stopped)
    const starting = podSectionViewOf({
      pod: { phase: 'steady', power: { phase: EPodPowerPhase.Starting } },
      live: false,
      sandbox: { status: ESandboxStatus.Sleeping, at: '2026-11-21T10:00:00.000Z' },
    })
    expect(starting.powerPhase).toBe(EPodPowerPhase.Starting)
    expect(starting.state).toBe(EPodState.Starting)
  })

  it('parks a pod the server reports asleep and carries the error of a failed stop', () => {
    const asleep = podSectionViewOf({
      pod: { phase: 'steady', power: { phase: EPodPowerPhase.Asleep } },
      live: true,
      sandbox: { status: ESandboxStatus.Stopped, at: '2026-11-21T10:00:00.000Z' },
    })
    expect(asleep.state).toBe(EPodState.Parked)
    const failed = podSectionViewOf({
      pod: {
        phase: 'steady',
        power: { phase: EPodPowerPhase.Failed, error: 'Another host kept the session.' },
      },
      live: true,
    })
    expect(failed.powerError).toBe('Another host kept the session.')
  })
})

describe('podBusyOfView', () => {
  it('is idle with no shells and no services', () => {
    expect(podBusyOfView({ view: idleView, status: undefined })).toEqual({
      busy: false,
      running: [],
    })
  })

  it('is busy with a running shell or a running service', () => {
    expect(podBusyOfView({ view: busyView, status: undefined }).busy).toBe(true)
  })

  it('resizes under a thinking turn and holds for a bash command or a setup script', () => {
    expect(podBusyOfView({ view: idleView, status: { state: ESessionStatus.Thinking } })).toEqual({
      busy: false,
      running: [],
    })
    expect(
      podBusyOfView({
        view: idleView,
        status: { state: ESessionStatus.RunningTool, reason: 'bash' },
      }).running,
    ).toEqual(['Bash command'])
    expect(
      podBusyOfView({
        view: idleView,
        status: { state: ESessionStatus.RunningTool, reason: 'read' },
      }),
    ).toEqual({ busy: false, running: [] })
    expect(
      podBusyOfView({ view: idleView, status: { state: ESessionStatus.Preparing } }).running,
    ).toEqual(['Setup script'])
  })

  it('resizes in the background while only sub-agents run', () => {
    const view = { ...idleView, crew: { running: 3, total: 3 } }
    expect(podBusyOfView({ view, status: { state: ESessionStatus.Thinking } })).toEqual({
      busy: false,
      running: [],
    })
  })

  it('counts a background setup script whose session is idle', () => {
    expect(
      podBusyOfView({
        view: idleView,
        status: { state: ESessionStatus.Idle, setupRunning: true },
      }),
    ).toEqual({ busy: true, running: ['Setup script'] })
  })
})

describe('podSectionViewOf on a failed start', () => {
  const REASON = 'The operation timed out before the instance was ready.'

  const failedPod = {
    phase: 'steady' as const,
    sizing: { cap: 8, offered: [], unavailable: [] },
    power: { phase: EPodPowerPhase.Failed, since: '2026-12-02T18:44:00.000Z' },
  }

  it('shows the failed start over Starting while the sandbox carries a reason', () => {
    const view = podSectionViewOf({
      pod: failedPod,
      live: true,
      sandbox: {
        status: ESandboxStatus.Waking,
        at: '2026-12-02T18:44:00.000Z',
        reason: REASON,
      },
    })

    expect(view.state).toBe(EPodState.Failed)
    expect(view.powerPhase).toBe(EPodPowerPhase.Failed)
    expect(view.powerFailure).toBe(`${REASON} Your files are safe.`)
  })

  it('follows the pod rule for a waking sandbox that still carries a reason', () => {
    const power = podPowerOf({
      sandboxStatus: 'waking',
      sandboxStatusAt: '2026-12-02T18:44:00.000Z',
      sandboxStatusReason: REASON,
      parkError: null,
    })
    const view = podSectionViewOf({
      pod: { phase: 'steady', sizing: { cap: 8, offered: [], unavailable: [] }, power },
      live: true,
      sandbox: {
        status: ESandboxStatus.Waking,
        at: '2026-12-02T18:44:00.000Z',
        reason: REASON,
      },
    })

    const failed = power.phase === EPodPowerPhase.Failed
    expect(view.state).toBe(failed ? EPodState.Failed : EPodState.Starting)
    expect(view.powerFailure).toBe(failed ? `${REASON} Your files are safe.` : undefined)
  })

  it('names the failure for a pod Agent37 reported as failed with no reason', () => {
    const view = podSectionViewOf({
      pod: { ...failedPod, power: { phase: EPodPowerPhase.Failed } },
      live: true,
      sandbox: { status: ESandboxStatus.Failed, at: '2026-12-02T18:44:00.000Z' },
    })

    expect(view.state).toBe(EPodState.Failed)
    expect(view.powerFailure).toBe('Agent37 reports the pod failed. Your files are safe.')
  })

  it('starts again once the retry clears the reason', () => {
    const view = podSectionViewOf({
      pod: { ...failedPod, power: { phase: EPodPowerPhase.Starting } },
      live: true,
      sandbox: { status: ESandboxStatus.Waking, at: '2026-12-02T18:44:00.000Z' },
    })

    expect(view.state).toBe(EPodState.Starting)
    expect(view.powerFailure).toBeUndefined()
  })
})
