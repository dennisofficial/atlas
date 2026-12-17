import { describe, expect, test } from 'bun:test'

import { views } from './electron-mock.js'

const { createBrowserRuntime, paneWebPreferences } = await import('../browser-runtime.js')

const RECT = { x: 0, y: 0, width: 640, height: 480 }
const A = '3f7c1a0e-9b2d-4c5f-8a61-2de4c7b09f13'
const ONE = 'pane:s1:tab-1'

const layers = () => ({
  addCover: () => undefined,
  removeCover: () => undefined,
  setOverlay: () => undefined,
  destroy: () => undefined,
})

const runtimeWith = () => {
  const prepared = []
  const tracked = []
  const runtime = createBrowserRuntime({
    windowNow: () => undefined,
    windowOf: () => undefined,
    reveal: () => undefined,
    prepareProfile: (args) => prepared.push({ ...args, viewsBefore: views.length }),
    trackPage: (args) => tracked.push(args),
  })
  runtime.panes.attach({ win: { isDestroyed: () => false }, layers: layers() })
  return { runtime, prepared, tracked }
}

describe('createBrowserRuntime profiles', () => {
  test('prepares a partition before it builds the pane and tracks the page it built', () => {
    const { runtime, prepared, tracked } = runtimeWith()
    views.length = 0
    runtime.panes.apply({ kind: 'show', id: ONE, url: 'https://example.com/a', rect: RECT })

    const page = views.at(-1)
    expect(prepared).toEqual([{ profileId: 'default', partition: 'persist:spike', viewsBefore: 0 }])
    expect(tracked.map(({ profileId }) => profileId)).toEqual(['default'])
    expect(tracked[0].contents).toBe(page.webContents)
    expect(page.options.webPreferences.partition).toBe('persist:spike')
  })

  test('builds a named profile in its own partition', () => {
    const { runtime, prepared, tracked } = runtimeWith()
    views.length = 0
    runtime.panes.apply({
      kind: 'show',
      id: ONE,
      url: 'https://example.com/a',
      rect: RECT,
      profileId: A,
    })

    expect(prepared).toEqual([{ profileId: A, partition: `persist:atlas-${A}`, viewsBefore: 0 }])
    expect(tracked.map(({ profileId }) => profileId)).toEqual([A])
    expect(views.at(-1).options.webPreferences.partition).toBe(`persist:atlas-${A}`)
  })

  test('prepares and tracks the profile of a popup it opens', () => {
    const { runtime, prepared, tracked } = runtimeWith()
    views.length = 0
    runtime.panes.apply({
      kind: 'show',
      id: ONE,
      url: 'https://example.com/a',
      rect: RECT,
      profileId: A,
    })
    const opener = views.at(-1)
    const contents = opener
      .openHandler({ url: 'https://example.com/b', frameName: '', features: '' })
      .createWindow({ webPreferences: { partition: 'persist:other' } })

    const popup = views.at(-1)
    expect(popup).not.toBe(opener)
    expect(contents).toBe(popup.webContents)
    expect(prepared.map(({ profileId }) => profileId)).toEqual([A, A])
    expect(tracked.map(({ profileId }) => profileId)).toEqual([A, A])
    expect(tracked[1].contents).toBe(popup.webContents)
    expect(popup.options.webPreferences.partition).toBe(`persist:atlas-${A}`)
  })

  test('keeps every secure preference on a named profile', () => {
    expect(paneWebPreferences({ partition: `persist:atlas-${A}` })).toMatchObject({
      partition: `persist:atlas-${A}`,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      preload: undefined,
    })
  })
})
