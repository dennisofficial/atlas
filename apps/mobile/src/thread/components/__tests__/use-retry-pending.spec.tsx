import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { useRetryPending } from '../use-retry-pending'

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

const deferred = () => {
  let settle: (accepted: boolean) => void = () => undefined
  let fail: () => void = () => undefined
  const promise = new Promise<boolean>((resolve, reject) => {
    settle = resolve
    fail = () => reject(new Error('retry failed'))
  })
  return { promise, settle, fail }
}

const mount = async (onRetry: () => Promise<boolean>) => {
  const host = document.createElement('div')
  const root = createRoot(host)
  let control: ReturnType<typeof useRetryPending> | null = null
  const Probe = () => {
    control = useRetryPending(onRetry)
    return null
  }
  await act(async () => root.render(<Probe />))
  return {
    pending: () => control?.pending,
    press: () => act(async () => void control?.handleRetry()),
    unmount: () => act(async () => root.unmount()),
  }
}

describe('useRetryPending', () => {
  it('retries once and is pending while the request is in flight', async () => {
    let calls = 0
    const request = deferred()
    const probe = await mount(() => {
      calls += 1
      return request.promise
    })
    await probe.press()
    await probe.press()
    expect(calls).toBe(1)
    expect(probe.pending()).toBe(true)
    await probe.unmount()
  })

  it('stays pending after the retry is accepted', async () => {
    const request = deferred()
    const probe = await mount(() => request.promise)
    await probe.press()
    await act(async () => request.settle(true))
    expect(probe.pending()).toBe(true)
    await probe.unmount()
  })

  it('stops pending when the retry is refused', async () => {
    const request = deferred()
    const probe = await mount(() => request.promise)
    await probe.press()
    await act(async () => request.settle(false))
    expect(probe.pending()).toBe(false)
    await probe.unmount()
  })

  it('stops pending when the retry throws', async () => {
    const request = deferred()
    const probe = await mount(() => request.promise)
    await probe.press()
    await act(async () => request.fail())
    expect(probe.pending()).toBe(false)
    await probe.unmount()
  })
})
