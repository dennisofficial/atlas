import { describe, expect, it } from 'bun:test'

import type { BrowserWorkspaceState, SessionBrowser } from '@dltech/atlas-protocol'

import type { SessionBrowserApi } from '@/features/sessions/data/session-browser-api'

import {
  NEW_TAB_URL,
  currentUrlOf,
  freshBrowser,
  openTab,
  type BrowserState,
} from '../browser-model'
import { storageKeyOf } from '../browser-persistence'
import { createBrowserStore } from '../browser-store'
import { createBrowserSync, EBrowserSyncStatus, type BrowserSyncTimers } from '../browser-sync'

const URL_A = 'https://3000-abcdefghij.byatlas.dev/'
const URL_B = 'https://6006-abcdefghij.byatlas.dev/'

const THREAD = 'ses-cache'

const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

type Deferred<T> = ReturnType<typeof deferred<T>>

const settle = () => new Promise((run) => setTimeout(run, 0))

const manualTimers = () => {
  const pending = new Map<number, () => void>()
  let nextHandle = 1
  const timers: BrowserSyncTimers = {
    after: ({ run }) => {
      const handle = nextHandle
      nextHandle += 1
      pending.set(handle, run)
      return { cancel: () => void pending.delete(handle) }
    },
  }
  return {
    timers,
    tick: () => {
      const runs = [...pending.values()]
      pending.clear()
      for (const run of runs) run()
    },
  }
}

class FakeStorage {
  items = new Map<string, string>()
  getItem = (key: string) => this.items.get(key) ?? null
  setItem = (key: string, value: string) => void this.items.set(key, value)
  removeItem = (key: string) => void this.items.delete(key)
}

const stateOn = (url: string): BrowserState => openTab({ state: freshBrowser(), url })

const stored = (state: BrowserWorkspaceState): SessionBrowser => ({
  state,
  updatedAt: '2026-12-01T00:00:00.000Z',
})

const sharedApi = () => {
  const gets: Deferred<SessionBrowser | null>[] = []
  const puts: Array<{ state: BrowserWorkspaceState; reply: Deferred<SessionBrowser> }> = []
  const api: SessionBrowserApi = {
    get: () => {
      const reply = deferred<SessionBrowser | null>()
      gets.push(reply)
      return reply.promise
    },
    put: (input) => {
      const reply = deferred<SessionBrowser>()
      puts.push({ state: input.state, reply })
      return reply.promise
    },
  }
  return { api, gets, puts }
}

const openApp = (args: { storage: FakeStorage; calls: ReturnType<typeof sharedApi> }) => {
  const timer = manualTimers()
  let applied = 0
  const store = createBrowserStore({ storage: args.storage })
  const sync = createBrowserSync({
    sessionId: THREAD,
    api: args.calls.api,
    read: () => store.read(THREAD),
    apply: (state) => {
      applied += 1
      store.set({ threadId: THREAD, state })
    },
    dirty: {
      read: () => store.isDirty(THREAD),
      write: (dirty) => store.setDirty({ threadId: THREAD, dirty }),
    },
    timers: timer.timers,
  })
  const edit = (change: (state: BrowserState) => BrowserState) => {
    const next = store.update({ threadId: THREAD, change: ({ state }) => change(state) })
    sync.change(next)
    return next
  }
  return { store, sync, timer, edit, applied: () => applied }
}

describe('browser cache durability', () => {
  it('keeps unsaved local tabs over an older remote on the next app start', async () => {
    const storage = new FakeStorage()
    const calls = sharedApi()
    const first = openApp({ storage, calls })
    first.sync.start()
    calls.gets[0]!.resolve(stored(stateOn(URL_A)))
    await settle()
    expect(first.store.read(THREAD).tabs[1]?.history).toEqual([URL_A])
    first.edit((state) => openTab({ state, url: URL_B }))
    first.timer.tick()
    calls.puts[0]!.reply.reject(new Error('offline'))
    await settle()
    expect(first.sync.status()).toBe(EBrowserSyncStatus.Error)
    expect(first.store.isDirty(THREAD)).toBe(true)
    first.sync.dispose()

    const second = openApp({ storage, calls })
    second.sync.start()
    calls.gets[1]!.resolve(stored(stateOn(URL_A)))
    await settle()
    expect(second.applied()).toBe(0)
    expect(second.store.read(THREAD).tabs.map(currentUrlOf)).toEqual([NEW_TAB_URL, URL_A, URL_B])
    second.timer.tick()
    expect(calls.puts).toHaveLength(2)
    expect(calls.puts[1]!.state.tabs.at(-1)?.history).toEqual([URL_B])
    calls.puts[1]!.reply.resolve(stored(calls.puts[1]!.state))
    await settle()
    expect(second.store.isDirty(THREAD)).toBe(false)
    expect(second.store.read(THREAD).tabs.at(-1)?.history).toEqual([URL_B])
    second.sync.dispose()
  })

  it('imports a clean cache-only workspace into an empty remote', async () => {
    const storage = new FakeStorage()
    const calls = sharedApi()
    const first = openApp({ storage, calls })
    first.store.update({ threadId: THREAD, change: ({ state }) => openTab({ state, url: URL_A }) })
    expect(storage.getItem(storageKeyOf(THREAD))).not.toBeNull()
    expect(first.store.isDirty(THREAD)).toBe(false)
    first.sync.dispose()

    const second = openApp({ storage, calls })
    second.sync.start()
    calls.gets[0]!.resolve(null)
    await settle()
    second.timer.tick()
    expect(calls.puts).toHaveLength(1)
    expect(calls.puts[0]!.state.tabs[1]?.history).toEqual([URL_A])
    second.sync.dispose()
  })
})
