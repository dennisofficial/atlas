import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, type ReactElement } from 'react'

import { StartFailedCard } from '../start-failed-card'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const mount = async (element: ReactElement) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(element))
  return () => act(async () => root.unmount())
}

const retryButton = () => document.body.querySelector('button')

const deferred = () => {
  let settle: (accepted: boolean) => void = () => undefined
  let fail: () => void = () => undefined
  const promise = new Promise<boolean>((resolve, reject) => {
    settle = resolve
    fail = () => reject(new Error('retry failed'))
  })
  return { promise, settle, fail }
}

describe('StartFailedCard', () => {
  it('shows the title and the reason', async () => {
    await mount(<StartFailedCard reason="no capacity" onRetry={() => Promise.resolve(true)} />)
    expect(document.body.textContent).toContain("Atlas couldn't start this session")
    expect(document.body.textContent).toContain('no capacity')
  })

  it('omits the reason when there is none', async () => {
    await mount(<StartFailedCard reason={undefined} onRetry={() => Promise.resolve(true)} />)
    expect(document.body.textContent).toBe("Atlas couldn't start this sessionRetry")
  })

  it('calls retry once and shows Retrying while it is in flight', async () => {
    let calls = 0
    const request = deferred()
    await mount(
      <StartFailedCard
        reason="x"
        onRetry={() => {
          calls += 1
          return request.promise
        }}
      />,
    )
    await act(async () => retryButton()?.click())
    await act(async () => retryButton()?.click())
    expect(calls).toBe(1)
    expect(retryButton()?.disabled).toBe(true)
    expect(retryButton()?.textContent).toBe('Retrying…')
    expect(retryButton()?.querySelector('[role="status"], svg')).not.toBeNull()
  })

  it('stays Retrying after the retry is accepted', async () => {
    const request = deferred()
    await mount(<StartFailedCard reason="x" onRetry={() => request.promise} />)
    await act(async () => retryButton()?.click())
    await act(async () => request.settle(true))
    expect(retryButton()?.disabled).toBe(true)
    expect(retryButton()?.textContent).toBe('Retrying…')
  })

  it('returns to Retry when the retry is refused', async () => {
    const request = deferred()
    await mount(<StartFailedCard reason="x" onRetry={() => request.promise} />)
    await act(async () => retryButton()?.click())
    await act(async () => request.settle(false))
    expect(retryButton()?.disabled).toBe(false)
    expect(retryButton()?.textContent).toBe('Retry')
  })

  it('returns to Retry when the retry throws', async () => {
    const request = deferred()
    await mount(<StartFailedCard reason="x" onRetry={() => request.promise} />)
    await act(async () => retryButton()?.click())
    await act(async () => request.fail())
    expect(retryButton()?.disabled).toBe(false)
    expect(retryButton()?.textContent).toBe('Retry')
  })
})
