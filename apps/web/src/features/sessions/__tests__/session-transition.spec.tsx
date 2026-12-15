import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, startTransition, useState, useSyncExternalStore } from 'react'

import { onRouterTransitionStart } from '@/instrumentation-client'
import { SessionTransition } from '../session-transition'

beforeAll(() => {
  registerDom('http://localhost/sessions/ses_a')
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

type LiveSource = {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => number
  bump: () => void
  subscribers: () => number
}

const createLiveSource = (): LiveSource => {
  const listeners = new Set<() => void>()
  let value = 0
  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => value,
    bump: () => {
      value += 1
      for (const listener of listeners) listener()
    },
    subscribers: () => listeners.size,
  }
}

function LiveOverlay({ source }: { source: LiveSource }) {
  const value = useSyncExternalStore(source.subscribe, source.getSnapshot)
  const [initial] = useState(value)
  return <div data-live>{`${initial}:${value}`}</div>
}

const mount = async (source: LiveSource) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () =>
    root.render(
      <SessionTransition>
        <LiveOverlay source={source} />
      </SessionTransition>,
    ),
  )
  return () =>
    act(async () => {
      root.unmount()
    })
}

const beginNavigation = async (url: string) => {
  const { promise, resolve } = Promise.withResolvers<void>()
  await act(async () => {
    startTransition(async () => {
      onRouterTransitionStart(url, 'push')
      await promise
    })
  })
  return () =>
    act(async () => {
      resolve()
      await promise
    })
}

const pending = () => document.querySelector('[data-session-pending]')

const live = () => document.querySelector('[data-live]')

describe('SessionTransition across a session navigation', () => {
  it('shows pending and drops the outgoing live subscription while the transition is open', async () => {
    const source = createLiveSource()
    const unmount = await mount(source)
    expect(source.subscribers()).toBe(1)

    await act(async () => source.bump())
    expect(live()?.textContent).toBe('0:1')
    expect(pending()).toBeNull()

    const finish = await beginNavigation('/sessions/ses_b')
    expect(pending()).not.toBeNull()
    expect(source.subscribers()).toBe(0)

    source.bump()
    await finish()
    expect(pending()).toBeNull()
    expect(source.subscribers()).toBe(1)
    expect(live()?.textContent).toBe('0:2')

    await unmount()
    expect(source.subscribers()).toBe(0)
  })

  it.each(['/sessions/ses_a', '/sessions/ses_a?agent=agent_a', '/threads/new'])(
    'keeps the session live without a session switch to %s',
    async (url) => {
      const source = createLiveSource()
      const unmount = await mount(source)

      const finish = await beginNavigation(url)

      expect(pending()).toBeNull()
      expect(source.subscribers()).toBe(1)

      await finish()
      expect(pending()).toBeNull()
      expect(source.subscribers()).toBe(1)

      await unmount()
    },
  )
})
