import { describe, expect, it } from 'bun:test'

import { EPodPowerPhase } from '@dltech/atlas-core'

import { nextPodPower, podPowerSettled } from '../pod-power'

describe('podPowerSettled', () => {
  it('clears the stop in flight once the pod reports itself asleep', () => {
    expect(podPowerSettled({ state: { phase: 'sleeping' }, declared: 'sleeping' })).toEqual({
      phase: 'awake',
    })
  })

  it('clears the wake in flight once the pod reports itself running', () => {
    expect(podPowerSettled({ state: { phase: 'waking' }, declared: 'running' })).toEqual({
      phase: 'awake',
    })
  })

  it('keeps a stop in flight while the pod still runs', () => {
    expect(podPowerSettled({ state: { phase: 'sleeping' }, declared: 'running' })).toEqual({
      phase: 'sleeping',
    })
  })

  it('keeps a wake in flight while the pod is still parked', () => {
    expect(podPowerSettled({ state: { phase: 'waking' }, declared: 'sleeping' })).toEqual({
      phase: 'waking',
    })
  })

  it('leaves a confirmed stop alone until the operator answers', () => {
    expect(podPowerSettled({ state: { phase: 'confirm' }, declared: 'sleeping' })).toEqual({
      phase: 'confirm',
    })
  })
})

describe('podPowerSettled with a server power phase', () => {
  it('hands a stop to the server once it reports stopping, asleep or failed', () => {
    for (const power of [EPodPowerPhase.Stopping, EPodPowerPhase.Asleep, EPodPowerPhase.Failed]) {
      expect(podPowerSettled({ state: { phase: 'sleeping' }, declared: undefined, power })).toEqual(
        { phase: 'awake' },
      )
    }
  })

  it('keeps the stop in flight while the server still reports a steady pod', () => {
    expect(
      podPowerSettled({
        state: { phase: 'sleeping' },
        declared: undefined,
        power: EPodPowerPhase.Steady,
      }),
    ).toEqual({ phase: 'sleeping' })
  })

  it('hands a wake to the server once it reports the pod starting', () => {
    expect(
      podPowerSettled({
        state: { phase: 'waking' },
        declared: undefined,
        power: EPodPowerPhase.Starting,
      }),
    ).toEqual({ phase: 'awake' })
    expect(
      podPowerSettled({
        state: { phase: 'waking' },
        declared: undefined,
        power: EPodPowerPhase.Asleep,
      }),
    ).toEqual({ phase: 'waking' })
  })

  it('hands a retry back to the failed state once the server reports it failed again', () => {
    expect(
      podPowerSettled({
        state: { phase: 'waking' },
        declared: undefined,
        power: EPodPowerPhase.Failed,
      }),
    ).toEqual({ phase: 'awake' })
  })
})

describe('nextPodPower', () => {
  it('asks for a confirmation when the pod refused to sleep mid-turn', () => {
    expect(nextPodPower({ state: { phase: 'awake' }, event: { type: 'turn-running' } })).toEqual({
      phase: 'confirm',
    })
  })

  it('shows the pod sleeping once it agreed', () => {
    expect(nextPodPower({ state: { phase: 'confirm' }, event: { type: 'sleeping' } })).toEqual({
      phase: 'sleeping',
    })
  })

  it('shows the pod waking when the play button is pressed', () => {
    expect(nextPodPower({ state: { phase: 'sleeping' }, event: { type: 'wake' } })).toEqual({
      phase: 'waking',
    })
  })

  it('goes back to awake when the operator cancels or the call fails', () => {
    expect(nextPodPower({ state: { phase: 'confirm' }, event: { type: 'cancel' } })).toEqual({
      phase: 'awake',
    })
    expect(nextPodPower({ state: { phase: 'waking' }, event: { type: 'cancel' } })).toEqual({
      phase: 'awake',
    })
  })
})
