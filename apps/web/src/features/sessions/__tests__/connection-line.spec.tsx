import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { ESessionConnection, type SessionSnapshot } from '@dltech/atlas-client/stream'
import { createFakeScheduler } from '@dltech/atlas-client/stream-fixture'

import { ConnectionLine } from '../connection-line'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => unregisterDom())

const snapshotOf = (connection: ESessionConnection) => ({
  connection,
  error: undefined,
  status: undefined,
})

const mount = async () => {
  const clock = createFakeScheduler()
  const original = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout }
  globalThis.setTimeout = clock.scheduler.setTimeout as typeof setTimeout
  globalThis.clearTimeout = clock.scheduler.clearTimeout as typeof clearTimeout
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  const render = async (snapshot: Pick<SessionSnapshot, 'connection' | 'error' | 'status'>) => {
    await act(async () =>
      root.render(<ConnectionLine snapshot={snapshot} onReconnect={() => {}} />),
    )
  }
  return {
    host,
    render,
    advance: async (ms: number) => act(async () => clock.advance(ms)),
    done: async () => {
      await act(async () => root.unmount())
      Object.assign(globalThis, original)
    },
  }
}

describe('ConnectionLine', () => {
  it('shows catch-up text and the spinner only after 400 ms, then clears on live', async () => {
    const view = await mount()
    try {
      await view.render(snapshotOf(ESessionConnection.CatchingUp))
      expect(view.host.textContent).toBe('')
      await view.advance(399)
      expect(view.host.textContent).toBe('')
      await view.advance(1)
      expect(view.host.textContent).toContain('Catching up…')
      expect(view.host.querySelector('[data-slot="spinner"]')).not.toBeNull()
      await view.render(snapshotOf(ESessionConnection.Live))
      expect(view.host.textContent).toBe('')
    } finally {
      await view.done()
    }
  })

  it('never flashes a warm catch-up and resets the delay for the next one', async () => {
    const view = await mount()
    try {
      await view.render(snapshotOf(ESessionConnection.CatchingUp))
      await view.advance(100)
      await view.render(snapshotOf(ESessionConnection.Live))
      await view.advance(400)
      expect(view.host.textContent).toBe('')
      await view.render(snapshotOf(ESessionConnection.CatchingUp))
      await view.advance(399)
      expect(view.host.textContent).toBe('')
      await view.advance(1)
      expect(view.host.textContent).toContain('Catching up…')
    } finally {
      await view.done()
    }
  })

  it('shows reconnecting and offline at once without a spinner', async () => {
    const view = await mount()
    try {
      await view.render(snapshotOf(ESessionConnection.Reconnecting))
      expect(view.host.textContent).toContain('Reconnecting…')
      expect(view.host.textContent).toContain('Reconnect now')
      expect(view.host.querySelector('[data-slot="spinner"]')).toBeNull()
      await view.render(snapshotOf(ESessionConnection.Offline))
      expect(view.host.textContent).toContain('Disconnected')
    } finally {
      await view.done()
    }
  })
})
