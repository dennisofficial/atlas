import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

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
import { POD_WAKE_FAILURE } from '@dltech/atlas-session-details'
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
  it('shows the pod starting at once and clears once it reports itself running', async () => {
    const wake = mock(() => Promise.resolve(WOKEN))
    const view = await mountPodPower({ wake })
    await act(async () => view.power().wake())
    expect(view.power().state).toEqual({ phase: 'waking' })
    await settlePromises()
    expect(view.power().state).toEqual({ phase: 'waking' })
    await view.render('running')
    expect(view.power().state).toEqual({ phase: 'awake' })
    expect(view.power().message).toBeUndefined()
    await view.unmount()
  })

  it('keeps a wake in flight when a live host already holds the pod', async () => {
    const wake = mock(() => Promise.resolve(ELSEWHERE))
    const view = await mountPodPower({ wake })
    await act(async () => view.power().wake())
    await settlePromises()
    expect(view.power().state).toEqual({ phase: 'waking' })
    expect(view.power().message).toBeUndefined()
    await view.render('running')
    expect(view.power().state).toEqual({ phase: 'awake' })
    await view.unmount()
  })

  it('gives up on the wake once the deadline passes', async () => {
    const wake = mock(() => Promise.resolve(ELSEWHERE))
    const view = await mountPodPower({ wake, wakeDeadlineMs: 10 })
    await act(async () => view.power().wake())
    expect(view.power().state).toEqual({ phase: 'waking' })
    await wait(50)
    expect(view.power().state).toEqual({ phase: 'awake' })
    expect(view.power().message).toBe(POD_WAKE_FAILURE)
    await view.unmount()
  })

  it('drops the deadline once the pod reports itself running', async () => {
    const wake = mock(() => Promise.resolve(WOKEN))
    const view = await mountPodPower({ wake, wakeDeadlineMs: 50 })
    await act(async () => view.power().wake())
    await view.render('running')
    await wait(90)
    expect(view.power().state).toEqual({ phase: 'awake' })
    expect(view.power().message).toBeUndefined()
    await view.unmount()
  })

  it('shows why the wake failed', async () => {
    const wake = mock(() => Promise.reject(new Error('the pod is gone')))
    const view = await mountPodPower({ wake })
    await act(async () => view.power().wake())
    await settlePromises()
    expect(view.power().state).toEqual({ phase: 'awake' })
    expect(view.power().message).toBe('the pod is gone')
    await view.unmount()
  })
})
