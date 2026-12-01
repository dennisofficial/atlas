import { describe, expect, test } from 'bun:test'

import { loadInto, restoreEntry, retryInto, stopInto } from '../pane-load.js'

const URL_A = 'https://example.com/a'
const URL_B = 'https://example.com/b'

const deferred = () => {
  let resolve
  let reject
  const promise = new Promise((settle, fail) => {
    resolve = settle
    reject = fail
  })
  return { promise, resolve, reject }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const aborted = () =>
  Object.assign(new Error('ERR_ABORTED (-3) loading'), { code: 'ERR_ABORTED', errno: -3 })

const harnessWith = ({ currentUrl = '', entries = [], index = 0 } = {}) => {
  const published = []
  const loads = []
  const restores = []
  const events = []
  const webContents = {
    getURL: () => currentUrl,
    loadURL: (url) => {
      const one = deferred()
      loads.push({ url, ...one })
      return one.promise
    },
    reload: () => events.push('reload'),
    stop: () => events.push('stop'),
    navigationHistory: {
      getAllEntries: () => entries.map((url) => ({ url })),
      getActiveIndex: () => index,
      restore: (value) => {
        restores.push(value)
        return Promise.resolve()
      },
    },
  }
  const entry = {
    requested: undefined,
    loading: false,
    error: null,
    crashed: false,
    pane: { view: { webContents } },
  }
  const publish = (value) => published.push({ loading: value.loading, error: value.error })
  return { entry, webContents, published, loads, restores, events, publish }
}

const withErrorLog = async (run) => {
  const errors = []
  const original = console.error
  console.error = (...args) => errors.push(args)
  try {
    await run(errors)
  } finally {
    console.error = original
  }
}

const last = (published) => published.at(-1)

describe('loadInto superseded attempts', () => {
  test('ignores a failure from a load that a later url replaced', async () => {
    await withErrorLog(async (errors) => {
      const one = harnessWith()
      loadInto({ entry: one.entry, url: URL_A, publish: one.publish })
      loadInto({ entry: one.entry, url: URL_B, publish: one.publish })
      one.loads[0].reject(new Error('ERR_FAILED for a'))
      await flush()
      expect(one.entry.loading).toBe(true)
      expect(one.entry.error).toBe(null)
      expect(last(one.published)).toEqual({ loading: true, error: null })
      expect(errors).toHaveLength(0)
    })
  })

  test('ignores a failure from an earlier attempt at the same url', async () => {
    await withErrorLog(async (errors) => {
      const one = harnessWith()
      loadInto({ entry: one.entry, url: URL_A, publish: one.publish })
      loadInto({ entry: one.entry, url: URL_A, publish: one.publish })
      one.loads[0].reject(new Error('ERR_FAILED first try'))
      await flush()
      expect(one.entry.loading).toBe(true)
      expect(one.entry.error).toBe(null)
      expect(errors).toHaveLength(0)
    })
  })

  test('ignores a failure from a load that a reload replaced', async () => {
    await withErrorLog(async (errors) => {
      const one = harnessWith({ currentUrl: URL_A })
      loadInto({ entry: one.entry, url: URL_A, publish: one.publish })
      retryInto({ entry: one.entry, publish: one.publish, isCurrent: () => true })
      expect(one.events).toEqual(['reload'])
      one.loads[0].reject(new Error('ERR_FAILED before reload'))
      await flush()
      expect(one.entry.loading).toBe(true)
      expect(one.entry.error).toBe(null)
      expect(errors).toHaveLength(0)
    })
  })

  test('ignores a failure from an entry that the registry no longer holds', async () => {
    await withErrorLog(async (errors) => {
      const one = harnessWith()
      loadInto({ entry: one.entry, url: URL_A, publish: one.publish, isCurrent: () => false })
      one.loads[0].reject(new Error('ERR_FAILED'))
      await flush()
      expect(one.entry.loading).toBe(true)
      expect(one.entry.error).toBe(null)
      expect(errors).toHaveLength(0)
    })
  })
})

describe('loadInto cancellation', () => {
  test('does not fault a load that Electron aborted', async () => {
    await withErrorLog(async (errors) => {
      const one = harnessWith()
      loadInto({ entry: one.entry, url: URL_A, publish: one.publish })
      const published = one.published.length
      one.loads[0].reject(aborted())
      await flush()
      expect(one.entry.loading).toBe(true)
      expect(one.entry.error).toBe(null)
      expect(one.published).toHaveLength(published)
      expect(errors).toHaveLength(0)
    })
  })

  test('does not fault a load that a stop left loading false', async () => {
    await withErrorLog(async (errors) => {
      const one = harnessWith()
      loadInto({ entry: one.entry, url: URL_A, publish: one.publish })
      one.entry.loading = false
      const published = one.published.length
      one.loads[0].reject(aborted())
      await flush()
      expect(one.entry.error).toBe(null)
      expect(one.published).toHaveLength(published)
      expect(errors).toHaveLength(0)
    })
  })
})

describe('loadInto genuine failures', () => {
  test('publishes the error of the current attempt', async () => {
    await withErrorLog(async (errors) => {
      const one = harnessWith()
      loadInto({ entry: one.entry, url: URL_A, publish: one.publish })
      one.loads[0].reject(new Error('ERR_FAILED'))
      await flush()
      expect(one.entry.loading).toBe(false)
      expect(one.entry.error).toBe('ERR_FAILED')
      expect(last(one.published)).toEqual({ loading: false, error: 'ERR_FAILED' })
      expect(errors).toHaveLength(1)
    })
  })
  test('reports a failure that carries an unrelated numeric code', async () => {
    await withErrorLog(async (errors) => {
      const one = harnessWith()
      loadInto({ entry: one.entry, url: URL_A, publish: one.publish })
      one.loads[0].reject(Object.assign(new Error('ERR_FAILED'), { code: 3 }))
      await flush()
      expect(one.entry.loading).toBe(false)
      expect(one.entry.error).toBe('ERR_FAILED')
      expect(last(one.published)).toEqual({ loading: false, error: 'ERR_FAILED' })
      expect(errors).toHaveLength(1)
    })
  })
})

describe('stopInto', () => {
  test('keeps the destination of a page that holds no history entry', () => {
    const one = harnessWith()
    loadInto({ entry: one.entry, url: URL_A, publish: one.publish })
    stopInto({ entry: one.entry, publish: one.publish })
    expect(one.events).toEqual(['stop'])
    expect(one.entry.requested).toBe(URL_A)
    expect(last(one.published)).toEqual({ loading: false, error: null })
  })

  test('returns the requested url to the page the native history still holds', () => {
    const one = harnessWith({ entries: [URL_A] })
    loadInto({ entry: one.entry, url: URL_B, publish: one.publish })
    stopInto({ entry: one.entry, publish: one.publish })
    expect(one.entry.requested).toBe(URL_A)
    expect(last(one.published)).toEqual({ loading: false, error: null })
  })

  test('ignores the rejection of the load it cancelled', async () => {
    await withErrorLog(async (errors) => {
      const one = harnessWith({ entries: [URL_A] })
      loadInto({ entry: one.entry, url: URL_B, publish: one.publish })
      stopInto({ entry: one.entry, publish: one.publish })
      const published = one.published.length
      one.loads[0].reject(new Error('ERR_FAILED after stop'))
      await flush()
      expect(one.entry.error).toBe(null)
      expect(one.published).toHaveLength(published)
      expect(errors).toHaveLength(0)
    })
  })
})

describe('restoreEntry attempts', () => {
  test('publishes the error of a current restore', async () => {
    await withErrorLog(async () => {
      const one = harnessWith()
      const pending = deferred()
      one.webContents.navigationHistory.restore = () => pending.promise
      restoreEntry({
        entry: one.entry,
        history: { entries: [URL_A], index: 0 },
        publish: one.publish,
        isCurrent: () => true,
      })
      pending.reject(new Error('ERR_FAILED restore'))
      await flush()
      expect(one.entry.loading).toBe(false)
      expect(one.entry.error).toBe('ERR_FAILED restore')
      expect(last(one.published)).toEqual({ loading: false, error: 'ERR_FAILED restore' })
    })
  })

  test('ignores a restore that a later load replaced', async () => {
    await withErrorLog(async (errors) => {
      const one = harnessWith()
      const pending = deferred()
      one.webContents.navigationHistory.restore = () => pending.promise
      restoreEntry({
        entry: one.entry,
        history: { entries: [URL_A], index: 0 },
        publish: one.publish,
        isCurrent: () => true,
      })
      loadInto({ entry: one.entry, url: URL_B, publish: one.publish })
      pending.reject(new Error('ERR_FAILED restore'))
      await flush()
      expect(one.entry.loading).toBe(true)
      expect(one.entry.error).toBe(null)
      expect(last(one.published)).toEqual({ loading: true, error: null })
      expect(errors).toHaveLength(0)
    })
  })
})
