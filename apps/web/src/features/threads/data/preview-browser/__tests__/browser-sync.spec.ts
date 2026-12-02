import { describe, expect, it } from 'bun:test'

import type { BrowserWorkspaceState, SessionBrowser } from '@dltech/atlas-protocol'

import type { SessionBrowserApi } from '@/features/sessions/data/session-browser-api'

import { freshBrowser, openTab, type BrowserState } from '../browser-model'
import { createBrowserSync, EBrowserSyncStatus, type BrowserSyncTimers } from '../browser-sync'

const URL_A = 'https://3000-abcdefghij.byatlas.dev/'
const URL_B = 'https://6006-abcdefghij.byatlas.dev/'

const stateOn = (url: string): BrowserState => openTab({ state: freshBrowser(), url })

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

const stored = (state: BrowserWorkspaceState): SessionBrowser => ({
  state,
  updatedAt: '2026-12-01T00:00:00.000Z',
})

const harness = (args: { local: BrowserState }) => {
  const timer = manualTimers()
  const gets: Deferred<SessionBrowser | null>[] = []
  const puts: Array<{ state: BrowserWorkspaceState; reply: Deferred<SessionBrowser> }> = []
  const applied: BrowserState[] = []
  let local = args.local
  let dirty = false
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
  const sync = createBrowserSync({
    sessionId: 'ses-1',
    api,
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
    gets,
    puts,
    applied,
    local: () => local,
    dirty: () => dirty,
    setLocal: (state: BrowserState) => {
      local = state
    },
  }
}

const settle = () => new Promise((run) => setTimeout(run, 0))

describe('createBrowserSync', () => {
  it('restores the stored workspace when the session has one', async () => {
    const test = harness({ local: stateOn(URL_A) })
    test.sync.start()
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Loading)
    const remote = stateOn(URL_B)
    test.gets[0]!.resolve(stored(remote))
    await settle()
    expect(test.applied).toHaveLength(1)
    expect(test.local().tabs[1]?.history).toEqual([URL_B])
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Idle)
    test.sync.dispose()
  })

  it('keeps a local edit that lands while the read is in flight', async () => {
    const test = harness({ local: stateOn(URL_A) })
    test.sync.start()
    const edited = stateOn(URL_B)
    test.sync.change(edited)
    test.gets[0]!.resolve(stored(stateOn(URL_A)))
    await settle()
    expect(test.applied).toHaveLength(0)
    expect(test.timer.count()).toBe(1)
    test.timer.tick()
    expect(test.puts).toHaveLength(1)
    expect(test.puts[0]!.state.tabs[1]?.history).toEqual([URL_B])
    test.sync.dispose()
  })

  it('debounces a burst of edits into one write of the latest state', async () => {
    const test = harness({ local: stateOn(URL_A) })
    test.sync.start()
    test.gets[0]!.resolve(stored(stateOn(URL_A)))
    await settle()
    test.sync.change(stateOn(URL_A))
    test.sync.change(stateOn(URL_B))
    test.timer.tick()
    expect(test.puts).toHaveLength(1)
    expect(test.puts[0]!.state.tabs[1]?.history).toEqual([URL_B])
    test.sync.dispose()
  })

  it('never lets an older write overtake a newer one', async () => {
    const test = harness({ local: stateOn(URL_A) })
    test.sync.start()
    test.gets[0]!.resolve(stored(stateOn(URL_A)))
    await settle()
    test.sync.change(stateOn(URL_A))
    test.timer.tick()
    await settle()
    test.sync.change(stateOn(URL_B))
    test.timer.tick()
    await settle()
    expect(test.puts).toHaveLength(1)
    test.puts[0]!.reply.resolve(stored(test.puts[0]!.state))
    await settle()
    test.timer.tick()
    expect(test.puts).toHaveLength(2)
    expect(test.puts[1]!.state.tabs[1]?.history).toEqual([URL_B])
    test.puts[1]!.reply.resolve(stored(test.puts[1]!.state))
    await settle()
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Idle)
    test.sync.dispose()
  })

  it('imports the local workspace once when the session has no stored row', async () => {
    const test = harness({ local: stateOn(URL_A) })
    test.sync.start()
    test.gets[0]!.resolve(null)
    await settle()
    expect(test.timer.count()).toBe(1)
    test.timer.tick()
    expect(test.puts).toHaveLength(1)
    expect(test.puts[0]!.state.tabs[1]?.history).toEqual([URL_A])
    test.puts[0]!.reply.resolve(stored(test.puts[0]!.state))
    await settle()
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Idle)
    test.sync.dispose()
  })

  it('writes nothing when neither side has an open page', async () => {
    const test = harness({ local: freshBrowser() })
    test.sync.start()
    test.gets[0]!.resolve(null)
    await settle()
    expect(test.timer.count()).toBe(0)
    expect(test.puts).toHaveLength(0)
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Idle)
    test.sync.dispose()
  })

  it('keeps local tabs and offers a retry when the read fails', async () => {
    const test = harness({ local: stateOn(URL_A) })
    test.sync.start()
    test.gets[0]!.reject(new Error('offline'))
    await settle()
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Error)
    expect(test.local().tabs[1]?.history).toEqual([URL_A])
    test.sync.retry()
    expect(test.gets).toHaveLength(2)
    test.gets[1]!.resolve(stored(stateOn(URL_A)))
    await settle()
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Idle)
    test.sync.dispose()
  })

  it('resends the same state on retry after a failed write', async () => {
    const test = harness({ local: stateOn(URL_A) })
    test.sync.start()
    test.gets[0]!.resolve(stored(stateOn(URL_A)))
    await settle()
    test.sync.change(stateOn(URL_B))
    test.timer.tick()
    test.puts[0]!.reply.reject(new Error('offline'))
    await settle()
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Error)
    test.sync.retry()
    expect(test.puts).toHaveLength(2)
    expect(test.puts[1]!.state.tabs[1]?.history).toEqual([URL_B])
    test.sync.dispose()
  })

  it('flushes a pending edit without waiting for the debounce timer', async () => {
    const test = harness({ local: stateOn(URL_A) })
    test.sync.start()
    test.gets[0]!.resolve(stored(stateOn(URL_A)))
    await settle()
    test.sync.change(stateOn(URL_B))
    const flushed = test.sync.flush()
    expect(test.puts).toHaveLength(1)
    test.puts[0]!.reply.resolve(stored(test.puts[0]!.state))
    await flushed
    test.sync.dispose()
  })
})
