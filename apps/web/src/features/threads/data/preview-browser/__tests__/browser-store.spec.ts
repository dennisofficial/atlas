import { describe, expect, it } from 'bun:test'

import {
  EViewportKind,
  NEW_TAB_URL,
  activeTabOf,
  currentUrlOf,
  freshBrowser,
  navigated,
  openTab,
  updateTab,
} from '../browser-model'
import { parseBrowserState, storageKeyOf } from '../browser-persistence'
import { createBrowserStore } from '../browser-store'

class FakeStorage {
  items = new Map<string, string>()
  getItem = (key: string) => this.items.get(key) ?? null
  setItem = (key: string, value: string) => void this.items.set(key, value)
}

const URL_A = 'https://3000-abcdefghij.byatlas.dev/'

const storeOn = (storage: FakeStorage | undefined) => createBrowserStore({ storage })

describe('browser-store', () => {
  it('seeds a fresh thread with one new tab', () => {
    const state = storeOn(new FakeStorage()).read('t1')
    expect(state.tabs).toHaveLength(1)
    expect(currentUrlOf(activeTabOf(state)!)).toBe(NEW_TAB_URL)
  })

  it('round-trips through storage and survives a new store', () => {
    const storage = new FakeStorage()
    const store = storeOn(storage)
    store.update({
      threadId: 't1',
      change: ({ state }) => {
        const opened = openTab({ state, url: URL_A })
        return updateTab({
          state: opened,
          id: opened.activeId!,
          change: (tab) => ({
            ...navigated({ tab, url: `${URL_A}x` }),
            title: 'Checkout',
            viewport: { kind: EViewportKind.Fixed, width: 390, height: 844 },
          }),
        })
      },
    })
    expect(storage.items.has(storageKeyOf('t1'))).toBe(true)
    expect(storageKeyOf('t1')).toBe('atlas.preview-browser.v1.t1')
    const reloaded = storeOn(storage).read('t1')
    expect(reloaded).toEqual(store.read('t1'))
    expect(reloaded.tabs).toHaveLength(2)
    expect(activeTabOf(reloaded)?.viewport).toEqual({
      kind: EViewportKind.Fixed,
      width: 390,
      height: 844,
    })
  })

  it('isolates threads', () => {
    const storage = new FakeStorage()
    const store = storeOn(storage)
    store.update({ threadId: 't1', change: ({ state }) => openTab({ state }) })
    expect(store.read('t1').tabs).toHaveLength(2)
    expect(store.read('t2').tabs).toHaveLength(1)
    expect(Object.keys(store.readAll()).sort()).toEqual(['t1', 't2'])
  })

  it('notifies subscribers only on real changes and stops after unsubscribe', () => {
    const store = storeOn(new FakeStorage())
    let calls = 0
    const stop = store.subscribe(() => {
      calls += 1
    })
    store.update({ threadId: 't1', change: ({ state }) => state })
    expect(calls).toBe(0)
    store.update({ threadId: 't1', change: ({ state }) => openTab({ state }) })
    expect(calls).toBe(1)
    stop()
    store.update({ threadId: 't1', change: ({ state }) => openTab({ state }) })
    expect(calls).toBe(1)
  })

  it('changes snapshot identity of readAll on update', () => {
    const store = storeOn(new FakeStorage())
    store.read('t1')
    const before = store.readAll()
    expect(store.readAll()).toBe(before)
    store.update({ threadId: 't1', change: ({ state }) => openTab({ state }) })
    expect(store.readAll()).not.toBe(before)
  })

  it('falls back to fresh state on corrupt or invalid json', () => {
    const storage = new FakeStorage()
    storage.setItem(storageKeyOf('t1'), '{nope')
    storage.setItem(storageKeyOf('t2'), JSON.stringify({ tabs: 'x' }))
    storage.setItem(
      storageKeyOf('t3'),
      JSON.stringify({
        tabs: [
          {
            id: 'a',
            history: ['x'],
            index: 5,
            viewport: { kind: 'full' },
          },
        ],
        activeId: 'a',
        nextId: 2,
      }),
    )
    const store = storeOn(storage)
    for (const threadId of ['t1', 't2', 't3']) {
      const state = store.read(threadId)
      expect(state.tabs).toHaveLength(1)
      expect(currentUrlOf(state.tabs[0]!)).toBe(NEW_TAB_URL)
    }
  })

  it('rejects an activeId that names no tab', () => {
    const raw = JSON.stringify({
      tabs: [{ id: 'a', history: ['x'], index: 0, viewport: { kind: 'full' } }],
      activeId: 'zzz',
      nextId: 2,
    })
    expect(parseBrowserState(raw).tabs[0]?.id).toBe('tab-1')
  })

  it('accepts a valid stored state with no active tab', () => {
    const raw = JSON.stringify({ tabs: [], nextId: 4 })
    expect(parseBrowserState(raw)).toEqual({ tabs: [], nextId: 4 })
  })

  it('works without storage and when storage throws', () => {
    const store = storeOn(undefined)
    store.update({ threadId: 't1', change: ({ state }) => openTab({ state }) })
    expect(store.read('t1').tabs).toHaveLength(2)
    const throwing = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('full')
      },
    }
    const guarded = createBrowserStore({ storage: throwing })
    guarded.update({ threadId: 't1', change: ({ state }) => openTab({ state }) })
    expect(guarded.read('t1').tabs).toHaveLength(2)
  })

  it('derives load from the current url for tabs persisted before load existed, and keeps a stored one', () => {
    const legacy = {
      id: 'a',
      history: ['x', 'y'],
      index: 1,
      viewport: { kind: 'full' },
    }
    const raw = JSON.stringify({
      tabs: [legacy, { ...legacy, id: 'b', load: { url: 'x', seq: 4 } }],
      activeId: 'a',
      nextId: 3,
    })
    const [first, second] = parseBrowserState(raw).tabs
    expect(first?.load).toEqual({ url: 'y', seq: 0 })
    expect(second?.load).toEqual({ url: 'y', seq: 4 })
  })

  it('returns the next workspace from update', () => {
    const store = storeOn(new FakeStorage())
    const next = store.update({ threadId: 't1', change: ({ state }) => openTab({ state }) })
    expect(next).toBe(store.read('t1'))
    expect(next.tabs).toHaveLength(2)
  })

  it('replaces a workspace for a session, persists it and notifies once', () => {
    const storage = new FakeStorage()
    const store = storeOn(storage)
    const remote = openTab({ state: freshBrowser(), url: URL_A })
    let calls = 0
    store.subscribe(() => {
      calls += 1
    })
    store.set({ threadId: 't1', state: remote })
    expect(store.read('t1')).toBe(remote)
    expect(calls).toBe(1)
    expect(storage.getItem(storageKeyOf('t1'))).toBe(JSON.stringify(remote))
    store.set({ threadId: 't1', state: remote })
    expect(calls).toBe(1)
  })
})
