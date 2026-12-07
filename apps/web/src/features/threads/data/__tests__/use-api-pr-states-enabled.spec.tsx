import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from 'bun:test'
import { act } from 'react'

import type { PrStateWire } from '@dltech/atlas-wire/web'

import { PR_STATES_LINGER_MS } from '../api-pr-states-source'
import { useApiPrStates } from '../use-api-pr-states'
import { prStateFrameOf, prStatesSourceRig } from './api-pr-states.fixture'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await unregisterDom()
})
beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

describe('API PR state enabled gate', () => {
  it('does not register or open while disabled and releases the channel and cached array on disable', async () => {
    const source = prStatesSourceRig()
    const { createRoot } = await import('react-dom/client')
    const container = document.createElement('div')
    const root = createRoot(container)
    const seen: (readonly PrStateWire[])[] = []
    function Probe({ enabled }: { enabled: boolean }) {
      const states = useApiPrStates({ subscribe: source.subscribe, enabled })
      seen.push(states)
      return <p>{states[0]?.checksPassed ?? 'unknown'}</p>
    }
    try {
      await act(async () => root.render(<Probe enabled={false} />))
      const empty = seen.at(-1)
      await act(async () => root.render(<Probe enabled={false} />))
      expect(seen.at(-1)).toBe(empty)
      expect(source.connections).toHaveLength(0)
      await act(async () => root.render(<Probe enabled />))
      expect(source.connections).toHaveLength(1)
      await act(async () => source.latest()?.onData(prStateFrameOf(3)))
      expect(container.textContent).toBe('3')
      const old = source.latest()
      await act(async () => root.render(<Probe enabled={false} />))
      jest.advanceTimersByTime(PR_STATES_LINGER_MS)
      expect(source.active()).toBe(0)
      expect(container.textContent).toBe('unknown')
      expect(seen.at(-1)).toBe(empty)
      await act(async () => old?.onData(prStateFrameOf(99)))
      expect(container.textContent).toBe('unknown')
    } finally {
      await act(async () => root.unmount())
    }
  })
})
