import { describe, expect, it } from 'bun:test'

import type { BrowserWorkspaceState, SessionBrowser } from '@dltech/atlas-protocol'

import type { SessionBrowserApi } from '@/features/sessions/data/session-browser-api'

import { freshBrowser, openTab, type BrowserState } from '../browser-model'
import { createBrowserSync, EBrowserSyncStatus, type BrowserSyncTimers } from '../browser-sync'
import { resetPreviewBrowsers, updatePreviewBrowser } from '../use-preview-browser'

const URL_A = 'https://3000-abcdefghij.byatlas.dev/'
const URL_B = 'https://6006-abcdefghij.byatlas.dev/'

const THREAD = 'ses-durable'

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
    count: () => pending.size,
  }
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

const looseHarness = (args: { local: BrowserState }) => {
  const calls = sharedApi()
  const timer = manualTimers()
  const applied: BrowserState[] = []
  let local = args.local
  let dirty = false
  const sync = createBrowserSync({
    sessionId: THREAD,
    api: calls.api,
    read: () => local,
    apply: (state) => {
      applied.push(state)
      local = state
    },
    dirty: {
      read: () => dirty,
      write: (next) => {
        dirty = next
      },
    },
    timers: timer.timers,
  })
  return {
    sync,
    timer,
    gets: calls.gets,
    puts: calls.puts,
    applied,
    local: () => local,
    dirty: () => dirty,
    setLocal: (state: BrowserState) => {
      local = state
    },
  }
}

describe('browser sync durability', () => {
  it('flush drains the newest state that arrived while an older write was in flight', async () => {
    const test = looseHarness({ local: stateOn(URL_A) })
    test.sync.start()
    test.gets[0]!.resolve(stored(stateOn(URL_A)))
    await settle()
    test.sync.change(stateOn(URL_A))
    test.timer.tick()
    await settle()
    expect(test.puts).toHaveLength(1)
    test.sync.change(stateOn(URL_B))
    const flushed = test.sync.flush()
    expect(test.puts).toHaveLength(1)
    test.puts[0]!.reply.resolve(stored(test.puts[0]!.state))
    await settle()
    expect(test.puts).toHaveLength(2)
    expect(test.puts[1]!.state.tabs[1]?.history).toEqual([URL_B])
    let done = false
    void flushed.then(() => {
      done = true
    })
    await settle()
    expect(done).toBe(false)
    test.puts[1]!.reply.resolve(stored(test.puts[1]!.state))
    await flushed
    expect(done).toBe(true)
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Idle)
    test.sync.dispose()
  })

  it('gives up a flush after one failed write and keeps the state for a retry', async () => {
    const test = looseHarness({ local: stateOn(URL_A) })
    test.sync.start()
    test.gets[0]!.resolve(stored(stateOn(URL_A)))
    await settle()
    test.sync.change(stateOn(URL_B))
    const flushed = test.sync.flush()
    expect(test.puts).toHaveLength(1)
    test.puts[0]!.reply.reject(new Error('offline'))
    await flushed
    expect(test.puts).toHaveLength(1)
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Error)
    test.sync.retry()
    expect(test.puts).toHaveLength(2)
    expect(test.puts[1]!.state.tabs[1]?.history).toEqual([URL_B])
    test.sync.dispose()
  })

  it('does not let an engine observation overwrite a remote it has never read', async () => {
    const test = looseHarness({ local: stateOn(URL_B) })
    test.sync.start()
    test.gets[0]!.reject(new Error('offline'))
    await settle()
    test.sync.observe(stateOn(URL_B))
    expect(test.timer.count()).toBe(0)
    expect(test.puts).toHaveLength(0)
    test.sync.retry()
    expect(test.gets).toHaveLength(2)
    test.gets[1]!.resolve(stored(stateOn(URL_A)))
    await settle()
    expect(test.applied).toHaveLength(1)
    expect(test.local().tabs[1]?.history).toEqual([URL_A])
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Idle)
    test.sync.dispose()
  })

  it('keeps a user edit made before the read settled and sends it once the read succeeds', async () => {
    const test = looseHarness({ local: stateOn(URL_A) })
    test.sync.start()
    test.setLocal(stateOn(URL_B))
    test.sync.change(stateOn(URL_B))
    test.gets[0]!.reject(new Error('offline'))
    await settle()
    expect(test.dirty()).toBe(true)
    expect(test.puts).toHaveLength(0)
    test.sync.retry()
    test.gets[1]!.resolve(stored(stateOn(URL_A)))
    await settle()
    expect(test.applied).toHaveLength(0)
    expect(test.local().tabs[1]?.history).toEqual([URL_B])
    test.timer.tick()
    expect(test.puts).toHaveLength(1)
    expect(test.puts[0]!.state.tabs[1]?.history).toEqual([URL_B])
    test.sync.dispose()
  })

  it('persists a committed engine observation after hydration', async () => {
    const test = looseHarness({ local: stateOn(URL_A) })
    test.sync.start()
    test.gets[0]!.resolve(stored(stateOn(URL_A)))
    await settle()
    test.sync.observe(stateOn(URL_B))
    test.timer.tick()
    expect(test.puts).toHaveLength(1)
    expect(test.puts[0]!.state.tabs[1]?.history).toEqual([URL_B])
    test.puts[0]!.reply.resolve(stored(test.puts[0]!.state))
    await settle()
    expect(test.dirty()).toBe(false)
    test.sync.dispose()
  })

  it('skips the sync when a change leaves the workspace identical', () => {
    const unchanged = updatePreviewBrowser({ threadId: THREAD, change: ({ state }) => state })
    const again = updatePreviewBrowser({ threadId: THREAD, change: ({ state }) => state })
    expect(again).toBe(unchanged)
    const opened = updatePreviewBrowser({
      threadId: THREAD,
      change: ({ state }) => openTab({ state }),
      observed: true,
    })
    expect(opened).not.toBe(unchanged)
    resetPreviewBrowsers()
  })
})
