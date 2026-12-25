import { describe, expect, it } from 'bun:test'

import {
  BROWSER_NEW_TAB_URL,
  type BrowserWorkspaceState,
  type SessionBrowser,
} from '@dltech/atlas-protocol'

import {
  createBrowserSync,
  EBrowserSyncStatus,
  type BrowserSyncTimers,
  type SessionBrowserApi,
} from '../browser-sync'

const URL_A = 'https://3000-abcdefghij.byatlas.dev/'
const URL_B = 'https://6006-abcdefghij.byatlas.dev/'

const SESSION = 'ses-browser'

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

const workspaceOn = (url: string): BrowserWorkspaceState => ({
  tabs: [
    { id: 'tab-1', history: [BROWSER_NEW_TAB_URL], index: 0, viewport: { kind: 'full' } },
    { id: 'tab-2', history: [url], index: 0, viewport: { kind: 'full' } },
  ],
  activeId: 'tab-2',
  nextId: 3,
})

const unopened = (): BrowserWorkspaceState => ({
  tabs: [
    { id: 'tab-1', history: [BROWSER_NEW_TAB_URL, URL_A], index: 0, viewport: { kind: 'full' } },
  ],
  activeId: 'tab-1',
  nextId: 2,
})

const stored = (state: BrowserWorkspaceState): SessionBrowser => ({
  state,
  updatedAt: '2026-12-01T00:00:00.000Z',
})

const harness = (args: { local: BrowserWorkspaceState; dirty?: boolean }) => {
  const timer = manualTimers()
  const gets: Deferred<SessionBrowser | null>[] = []
  const puts: Array<{ state: BrowserWorkspaceState; reply: Deferred<SessionBrowser> }> = []
  const applied: BrowserWorkspaceState[] = []
  let local = args.local
  let dirty = args.dirty ?? false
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
    sessionId: SESSION,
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
    setLocal: (state: BrowserWorkspaceState) => {
      local = state
    },
  }
}

describe('createBrowserSync on the workspace state', () => {
  it('hydrates a remote workspace into the surface', async () => {
    const test = harness({ local: workspaceOn(URL_A) })
    test.sync.start()
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Loading)
    test.gets[0]!.resolve(stored(workspaceOn(URL_B)))
    await settle()
    expect(test.applied).toEqual([workspaceOn(URL_B)])
    expect(test.local()).toEqual(workspaceOn(URL_B))
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Idle)
    test.sync.dispose()
  })

  it('keeps a dirty local workspace over an older remote and writes it once', async () => {
    const test = harness({ local: workspaceOn(URL_B), dirty: true })
    test.sync.start()
    test.gets[0]!.resolve(stored(workspaceOn(URL_A)))
    await settle()
    expect(test.applied).toHaveLength(0)
    expect(test.timer.count()).toBe(1)
    test.timer.tick()
    expect(test.puts).toHaveLength(1)
    expect(test.puts[0]!.state).toEqual(workspaceOn(URL_B))
    test.puts[0]!.reply.resolve(stored(workspaceOn(URL_B)))
    await settle()
    expect(test.dirty()).toBe(false)
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Idle)
    test.sync.dispose()
  })

  it('saves the title that arrives after an edit made before hydration', async () => {
    const untitled = workspaceOn(URL_B)
    const titled = {
      ...untitled,
      tabs: untitled.tabs.map((tab) => (tab.id === 'tab-2' ? { ...tab, title: 'Pentests' } : tab)),
    }
    const test = harness({ local: workspaceOn(URL_A) })
    test.sync.change(untitled)
    test.sync.observe(titled)
    test.sync.start()
    test.gets[0]!.resolve(stored(workspaceOn(URL_A)))
    await settle()
    test.timer.tick()
    expect(test.puts.map((put) => put.state)).toEqual([titled])
    test.sync.dispose()
  })

  it('never lets an observation alone win over the stored workspace', async () => {
    const test = harness({ local: workspaceOn(URL_A) })
    test.sync.observe(workspaceOn(URL_A))
    test.sync.start()
    test.gets[0]!.resolve(stored(workspaceOn(URL_B)))
    await settle()
    expect(test.applied).toEqual([workspaceOn(URL_B)])
    expect(test.puts).toHaveLength(0)
    test.sync.dispose()
  })

  it('stops a flush after one failed write and resends the same state on retry', async () => {
    const test = harness({ local: workspaceOn(URL_A) })
    test.sync.start()
    test.gets[0]!.resolve(stored(workspaceOn(URL_A)))
    await settle()
    test.sync.change(workspaceOn(URL_B))
    const flushed = test.sync.flush()
    expect(test.puts).toHaveLength(1)
    test.puts[0]!.reply.reject(new Error('offline'))
    await flushed
    expect(test.puts).toHaveLength(1)
    expect(test.sync.status()).toBe(EBrowserSyncStatus.Error)
    test.sync.retry()
    expect(test.puts).toHaveLength(2)
    expect(test.puts[1]!.state).toEqual(workspaceOn(URL_B))
    test.sync.dispose()
  })

  it('imports a local workspace only when a tab shows an open page', async () => {
    const idle = harness({ local: unopened() })
    idle.sync.start()
    idle.gets[0]!.resolve(null)
    await settle()
    expect(idle.timer.count()).toBe(0)
    expect(idle.puts).toHaveLength(0)
    expect(idle.sync.status()).toBe(EBrowserSyncStatus.Idle)
    idle.sync.dispose()

    const importing = harness({ local: workspaceOn(URL_A) })
    importing.sync.start()
    importing.gets[0]!.resolve(null)
    await settle()
    importing.timer.tick()
    expect(importing.puts).toHaveLength(1)
    expect(importing.puts[0]!.state).toEqual(workspaceOn(URL_A))
    importing.sync.dispose()
  })
})
