import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, type ReactElement } from 'react'

import { SessionPending, SessionUnavailable } from '../session-recovery-views'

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

describe('SessionPending', () => {
  it('announces that the session is loading', async () => {
    await mount(<SessionPending />)

    expect(document.querySelector('[role="status"]')).not.toBeNull()
    expect(document.body.textContent).toContain('Loading session')
  })
})

describe('SessionUnavailable', () => {
  it('shows an error with a retry that calls the handler', async () => {
    let retried = 0
    await mount(<SessionUnavailable onRetry={() => (retried += 1)} />)

    expect(document.querySelector('[role="alert"]')).not.toBeNull()
    const retry = Array.from(document.body.querySelectorAll('button')).find(
      (button) => button.textContent === 'Retry',
    )
    await act(async () => retry?.click())
    expect(retried).toBe(1)
  })
})
