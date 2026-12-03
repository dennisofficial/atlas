import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { EPodPowerPhase } from '@dltech/atlas-core'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { CloudApiError } from '@/lib/cloud-api'

import {
  ELSEWHERE,
  mountPodPower,
  settlePromises,
  turnRunning,
  wait,
  WOKEN,
} from './__tests__/use-pod-power-fixture'
import { isPodTurnRunning } from './use-pod-power'

describe('isPodTurnRunning', () => {
  it('reads the refusal atlas sends when the pod is working', () => {
    expect(isPodTurnRunning(turnRunning())).toBe(true)
  })

  it('ignores any other failure', () => {
    expect(isPodTurnRunning(new CloudApiError({ message: 'gone', status: 404 }))).toBe(false)
    expect(isPodTurnRunning(new Error('the pod is busy'))).toBe(false)
  })
})

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
})

afterAll(async () => {
  await unregisterDom()
})

describe('usePodPower wake', () => {
  it('shows the pod starting at once and clears once the server reports another phase', async () => {
    const wake = mock(() => Promise.resolve(WOKEN))
    const view = await mountPodPower({ wake, power: EPodPowerPhase.Asleep })
    await act(async () => view.power().wake())
    expect(view.power().state).toEqual({ phase: 'waking', from: EPodPowerPhase.Asleep })
    await settlePromises()
    expect(view.power().state).toEqual({ phase: 'waking', from: EPodPowerPhase.Asleep })
    await view.render(undefined, EPodPowerPhase.Running)
    expect(view.power().state).toEqual({ phase: 'awake' })
    expect(view.power().message).toBeUndefined()
    await view.unmount()
  })

  it('keeps a wake in flight while the server still reports the phase seen at the press', async () => {
    const wake = mock(() => Promise.resolve(ELSEWHERE))
    const view = await mountPodPower({ wake, power: EPodPowerPhase.Asleep })
    await act(async () => view.power().wake())
    await settlePromises()
    expect(view.power().state).toEqual({ phase: 'waking', from: EPodPowerPhase.Asleep })
    await view.render(undefined, EPodPowerPhase.Asleep)
    expect(view.power().state).toEqual({ phase: 'waking', from: EPodPowerPhase.Asleep })
    expect(view.power().message).toBeUndefined()
    await view.unmount()
  })

  it('invents no failure however long the wake takes', async () => {
    const wake = mock(() => Promise.resolve(ELSEWHERE))
    const view = await mountPodPower({ wake, power: EPodPowerPhase.Asleep })
    await act(async () => view.power().wake())
    await wait(90)
    expect(view.power().state).toEqual({ phase: 'waking', from: EPodPowerPhase.Asleep })
    expect(view.power().message).toBeUndefined()
    await view.unmount()
  })

  it('hands the wake back once Agent37 reports the pod waking', async () => {
    const wake = mock(() => Promise.resolve(WOKEN))
    const view = await mountPodPower({ wake })
    await act(async () => view.power().wake())
    await settlePromises()
    expect(view.power().state).toEqual({ phase: 'waking', from: undefined })
    await view.render(undefined, EPodPowerPhase.Starting)
    expect(view.power().state).toEqual({ phase: 'awake' })
    await view.unmount()
  })

  it('shows why the wake failed', async () => {
    const wake = mock(() => Promise.reject(new Error('the pod is gone')))
    const view = await mountPodPower({ wake, power: EPodPowerPhase.Asleep })
    await act(async () => view.power().wake())
    await settlePromises()
    expect(view.power().state).toEqual({ phase: 'awake' })
    expect(view.power().message).toBe('the pod is gone')
    await view.unmount()
  })
})
