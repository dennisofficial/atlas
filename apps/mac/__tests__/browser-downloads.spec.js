import { describe, expect, test } from 'bun:test'

import { createBrowserDownloads } from '../browser-downloads.js'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const refused = (message) => ({ ok: false, message })

const sessionWith = () => {
  const listeners = {}
  return {
    on: (name, handler) => {
      listeners[name] = handler
    },
    willDownload: (item) => listeners['will-download']({ preventDefault: () => undefined }, item),
  }
}

const itemWith = ({
  name = 'report.pdf',
  total = 1000,
  path = '',
  startedAt = 1_700_000_000.5,
} = {}) => {
  const handlers = {}
  const item = {
    received: 0,
    total,
    path,
    paused: false,
    resumable: false,
    state: 'progressing',
    getFilename: () => name,
    getTotalBytes: () => item.total,
    getReceivedBytes: () => item.received,
    getStartTime: () => startedAt,
    getSavePath: () => item.path,
    getState: () => item.state,
    isPaused: () => item.paused,
    canResume: () => item.resumable === true,
    pause: () => {
      item.paused = true
    },
    resume: () => {
      item.paused = false
      item.resumable = false
      item.state = 'progressing'
    },
    cancel: () => {
      item.state = 'cancelled'
      handlers.done?.({}, 'cancelled')
    },
    on: (event, handler) => {
      handlers[event] = handler
    },
    once: (event, handler) => {
      handlers[event] = handler
    },
    emit: (event, ...args) => {
      handlers[event]?.(...args)
    },
    finish: (state) => {
      item.state = state
      handlers.done?.({}, state)
    },
    interrupt: () => {
      item.state = 'interrupted'
      item.resumable = true
      handlers.updated?.({}, 'interrupted')
    },
  }
  return item
}

const harness = ({ initial = [], progressIntervalMs } = {}) => {
  const session = sessionWith()
  const state = { changes: 0, revealed: [] }
  const downloads = createBrowserDownloads({
    session,
    initial,
    progressIntervalMs,
    changed: () => {
      state.changes += 1
    },
    reveal: (path) => state.revealed.push(path),
  })
  return { downloads, session, state }
}

describe('browser downloads', () => {
  test('attaches one download listener and lists a transfer as it starts', () => {
    const { downloads, session, state } = harness()
    const item = itemWith({ name: 'invoice.pdf', total: 4096 })
    session.willDownload(item)
    const [entry] = downloads.list()
    expect(entry.id).toEqual(expect.any(String))
    expect(entry).toMatchObject({
      name: 'invoice.pdf',
      state: 'progressing',
      received: 0,
      total: 4096,
      startedAt: 1_700_000_000_500,
      path: undefined,
      canResume: false,
    })
    expect(state.changes).toBe(1)
  })

  test('coalesces progress updates into one notification', async () => {
    const { downloads, session, state } = harness({ progressIntervalMs: 20 })
    const item = itemWith()
    session.willDownload(item)
    expect(state.changes).toBe(1)
    item.received = 100
    item.emit('updated')
    item.received = 300
    item.emit('updated')
    expect(state.changes).toBe(1)
    expect(downloads.list()[0].received).toBe(300)
    await sleep(35)
    expect(state.changes).toBe(2)
    await sleep(35)
    expect(state.changes).toBe(2)
    item.received = 500
    item.emit('updated')
    expect(state.changes).toBe(3)
  })

  test('records the save path the person picks and the state it ends in', () => {
    const { downloads, session, state } = harness()
    const item = itemWith()
    session.willDownload(item)
    item.path = '/Users/dennis/Downloads/report.pdf'
    item.received = 1000
    item.finish('completed')
    expect(downloads.list()[0]).toMatchObject({
      state: 'completed',
      received: 1000,
      path: '/Users/dennis/Downloads/report.pdf',
    })
    expect(state.changes).toBe(2)
  })

  test('pauses, resumes and cancels a transfer in flight', () => {
    const { downloads, session, state } = harness()
    const item = itemWith()
    session.willDownload(item)
    const { id } = downloads.list()[0]
    expect(downloads.action({ id, action: 'resume' })).toEqual(
      refused('That download cannot be resumed'),
    )
    expect(downloads.action({ id, action: 'pause' })).toEqual({ ok: true })
    expect(item.paused).toBe(true)
    expect(downloads.list()[0].state).toBe('paused')
    expect(downloads.action({ id, action: 'resume' })).toEqual({ ok: true })
    expect(item.paused).toBe(false)
    expect(downloads.list()[0].state).toBe('progressing')
    expect(downloads.action({ id, action: 'cancel' })).toEqual({ ok: true })
    expect(downloads.list()[0].state).toBe('cancelled')
    expect(downloads.action({ id, action: 'pause' })).toEqual(
      refused('That download cannot be paused'),
    )
    expect(downloads.action({ id, action: 'cancel' })).toEqual(
      refused('That download has already ended'),
    )
    expect(state.changes).toBe(4)
  })

  test('resumes, cancels and then removes an interruption still in flight', () => {
    const { downloads, session } = harness()
    const item = itemWith()
    session.willDownload(item)
    const { id } = downloads.list()[0]
    item.interrupt()
    expect(downloads.list()[0]).toMatchObject({ state: 'interrupted', canResume: true })
    expect(downloads.action({ id, action: 'remove' })).toEqual(
      refused('Cancel that download before removing it'),
    )
    expect(downloads.action({ id, action: 'resume' })).toEqual({ ok: true })
    expect(downloads.list()[0]).toMatchObject({ state: 'progressing', canResume: false })
    item.interrupt()
    expect(downloads.action({ id, action: 'cancel' })).toEqual({ ok: true })
    expect(downloads.list()[0]).toMatchObject({ state: 'cancelled', canResume: false })
    expect(downloads.action({ id, action: 'remove' })).toEqual({ ok: true })
    expect(downloads.list()).toEqual([])
  })

  test('keeps a transfer interrupted for good removable without a resume', () => {
    const { downloads, session } = harness()
    const item = itemWith()
    session.willDownload(item)
    const { id } = downloads.list()[0]
    item.finish('interrupted')
    expect(downloads.list()[0]).toMatchObject({ state: 'interrupted', canResume: false })
    expect(downloads.action({ id, action: 'resume' })).toEqual(
      refused('That download cannot be resumed'),
    )
    expect(downloads.action({ id, action: 'cancel' })).toEqual(
      refused('That download has already ended'),
    )
    expect(downloads.action({ id, action: 'remove' })).toEqual({ ok: true })
  })

  test('shows the saved file and refuses when there is none', () => {
    const { downloads, session, state } = harness()
    const item = itemWith()
    session.willDownload(item)
    const { id } = downloads.list()[0]
    expect(downloads.action({ id, action: 'reveal' })).toEqual(
      refused('That download has no file to show'),
    )
    item.path = '/Users/dennis/Downloads/report.pdf'
    item.finish('completed')
    expect(downloads.action({ id, action: 'reveal' })).toEqual({ ok: true })
    expect(state.revealed).toEqual(['/Users/dennis/Downloads/report.pdf'])
  })

  test('removes an ended transfer from the list but never deletes its file', () => {
    const { downloads, session } = harness()
    const item = itemWith()
    session.willDownload(item)
    const { id } = downloads.list()[0]
    expect(downloads.action({ id, action: 'remove' })).toEqual(
      refused('Cancel that download before removing it'),
    )
    item.path = '/Users/dennis/Downloads/report.pdf'
    item.finish('completed')
    expect(downloads.action({ id, action: 'remove' })).toEqual({ ok: true })
    expect(downloads.list()).toEqual([])
  })

  test('answers an unknown transfer and an unknown action', () => {
    const { downloads, session } = harness()
    session.willDownload(itemWith())
    expect(downloads.action({ id: 'gone', action: 'pause' })).toEqual(
      refused('That download is no longer in the list'),
    )
    expect(downloads.action({ id: downloads.list()[0].id, action: 'delete' })).toEqual(
      refused('That download action is not supported'),
    )
    expect(downloads.action()).toEqual(refused('That download is no longer in the list'))
  })
})

describe('browser downloads after a restart', () => {
  test('keeps the snapshot and shows nothing as still downloading', () => {
    const { downloads } = harness({
      initial: [
        {
          id: 'b',
          name: 'half.zip',
          state: 'progressing',
          received: 512,
          total: 4096,
          startedAt: 1_700_000_000_000,
          path: '/Users/dennis/Downloads/half.zip',
        },
        { id: 'a', name: 'paused.zip', state: 'paused', received: 10, total: 20, startedAt: 5 },
        { id: 'c', name: 'done.zip', state: 'completed', received: 20, total: 20, startedAt: 9 },
      ],
    })
    expect(downloads.list().map(({ id, state, canResume }) => [id, state, canResume])).toEqual([
      ['b', 'interrupted', false],
      ['a', 'interrupted', false],
      ['c', 'completed', false],
    ])
    expect(downloads.list()[0]).toMatchObject({
      received: 512,
      total: 4096,
      path: '/Users/dennis/Downloads/half.zip',
    })
    expect(downloads.action({ id: 'b', action: 'cancel' })).toEqual(
      refused('That download has already ended'),
    )
    expect(downloads.action({ id: 'c', action: 'remove' })).toEqual({ ok: true })
    expect(downloads.list().map((entry) => entry.id)).toEqual(['b', 'a'])
  })

  test('drops a snapshot entry without an id and fills in missing numbers', () => {
    const { downloads } = harness({
      initial: [
        { name: 'no id', state: 'completed' },
        { id: 'kept', name: 'quiet.zip', state: 'nonsense' },
      ],
    })
    expect(downloads.list()).toEqual([
      {
        id: 'kept',
        name: 'quiet.zip',
        state: 'interrupted',
        received: 0,
        total: 0,
        startedAt: 0,
        path: undefined,
        canResume: false,
      },
    ])
  })
})
