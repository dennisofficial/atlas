import { describe, expect, it } from 'bun:test'

import { EPodPowerPhase } from '@dltech/atlas-core'

import { nextPodPower, podPowerDeadlineOf, podPowerSettled, POD_SLEEP_FAILURE } from '../pod-power'

const wakingOf = (from: EPodPowerPhase | undefined) => ({ phase: 'waking', from }) as const

describe('podPowerSettled', () => {
  it('clears the stop in flight once the pod reports itself asleep', () => {
    expect(podPowerSettled({ state: { phase: 'sleeping' }, declared: 'sleeping' })).toEqual({
      phase: 'awake',
    })
  })

  it('keeps a stop in flight while the pod still runs', () => {
    expect(podPowerSettled({ state: { phase: 'sleeping' }, declared: 'running' })).toEqual({
      phase: 'sleeping',
    })
  })

  it('keeps the wake in flight while the server still reports the phase seen at the press', () => {
    expect(
      podPowerSettled({
        state: wakingOf(EPodPowerPhase.Asleep),
        declared: undefined,
        power: EPodPowerPhase.Asleep,
      }),
    ).toEqual(wakingOf(EPodPowerPhase.Asleep))
  })

  it('hands the wake back once the server reports any other phase', () => {
    for (const power of [
      EPodPowerPhase.Starting,
      EPodPowerPhase.Running,
      EPodPowerPhase.Failed,
      undefined,
    ]) {
      expect(
        podPowerSettled({
          state: wakingOf(EPodPowerPhase.Asleep),
          declared: undefined,
          power,
        }),
      ).toEqual({ phase: 'awake' })
    }
  })

  it('hands the wake back even when it comes from a phase the card had no answer for', () => {
    expect(
      podPowerSettled({
        state: wakingOf(undefined),
        declared: undefined,
        power: EPodPowerPhase.Starting,
      }),
    ).toEqual({ phase: 'awake' })
    expect(
      podPowerSettled({ state: wakingOf(undefined), declared: undefined, power: undefined }),
    ).toEqual(wakingOf(undefined))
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

  it('keeps the stop in flight while the server still reports the pod running', () => {
    expect(
      podPowerSettled({
        state: { phase: 'sleeping' },
        declared: undefined,
        power: EPodPowerPhase.Running,
      }),
    ).toEqual({ phase: 'sleeping' })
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

  it('shows the pod waking from the phase the server had when the play button was pressed', () => {
    expect(
      nextPodPower({
        state: { phase: 'awake' },
        event: { type: 'wake', from: EPodPowerPhase.Asleep },
      }),
    ).toEqual(wakingOf(EPodPowerPhase.Asleep))
  })

  it('goes back to awake when the operator cancels or the call fails', () => {
    expect(nextPodPower({ state: { phase: 'confirm' }, event: { type: 'cancel' } })).toEqual({
      phase: 'awake',
    })
    expect(
      nextPodPower({ state: wakingOf(EPodPowerPhase.Asleep), event: { type: 'cancel' } }),
    ).toEqual({ phase: 'awake' })
  })
})

describe('podPowerDeadlineOf', () => {
  it('bounds the stop, and nothing else', () => {
    expect(podPowerDeadlineOf({ phase: 'sleeping', sleepDeadlineMs: 30_000 })).toEqual({
      afterMs: 30_000,
      failure: POD_SLEEP_FAILURE,
    })
    expect(podPowerDeadlineOf({ phase: 'waking', sleepDeadlineMs: 30_000 })).toBeUndefined()
    expect(podPowerDeadlineOf({ phase: 'awake', sleepDeadlineMs: 30_000 })).toBeUndefined()
  })
})
