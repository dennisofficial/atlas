import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { REMEMBERED_KEYS_LIMIT, recallKeys, useRememberedKeys } from '../remembered-keys'

const STORAGE_KEY = 'atlas:test-remembered'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  window.localStorage.clear()
})

let latest: ReturnType<typeof useRememberedKeys> | undefined

function Probe() {
  latest = useRememberedKeys(STORAGE_KEY)
  return null
}

async function mountProbe() {
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe />))
  const store = () => {
    if (latest === undefined) throw new Error('probe did not render')
    return latest
  }
  return { store, close: () => act(async () => root.unmount()) }
}

describe('useRememberedKeys', () => {
  it('recalls the stored keys when it mounts again', async () => {
    const first = await mountProbe()
    await act(async () => first.store().set({ key: 'alpha', present: true }))
    await first.close()

    const second = await mountProbe()
    expect(second.store().has('alpha')).toBe(true)
    expect(second.store().has('beta')).toBe(false)
    await second.close()
  })

  it('forgets a key once it is removed', async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(['alpha', 'beta']))
    const probe = await mountProbe()
    await act(async () => probe.store().set({ key: 'alpha', present: false }))
    expect(recallKeys(STORAGE_KEY)).toEqual(['beta'])
    await probe.close()
  })

  it('keeps only the most recent keys', async () => {
    const stored = Array.from({ length: REMEMBERED_KEYS_LIMIT }, (_, index) => `key-${index}`)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
    const probe = await mountProbe()
    await act(async () => probe.store().set({ key: 'newest', present: true }))
    const kept = recallKeys(STORAGE_KEY)
    expect(kept).toHaveLength(REMEMBERED_KEYS_LIMIT)
    expect(kept[0]).toBe('key-1')
    expect(kept.at(-1)).toBe('newest')
    await probe.close()
  })

  it('ignores a malformed stored value', () => {
    window.localStorage.setItem(STORAGE_KEY, '{"alpha":true}')
    expect(recallKeys(STORAGE_KEY)).toEqual([])
    window.localStorage.setItem(STORAGE_KEY, 'not json')
    expect(recallKeys(STORAGE_KEY)).toEqual([])
  })
})
