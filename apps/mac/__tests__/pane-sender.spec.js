import { describe, expect, test } from 'bun:test'

import { paneCommandOf, trustedWindowOf } from '../pane-sender.js'

const windowOf = () => {
  const host = { webContents: { id: 'host' } }
  const win = { webContents: host.webContents }
  const pane = { webContents: { id: 'pane' } }
  return (contents) => {
    if (contents === host.webContents) return win
    if (contents === pane.webContents) return win
    return undefined
  }
}

describe('trustedWindowOf', () => {
  test('accepts the renderer that owns the window', () => {
    const host = { id: 'host' }
    const win = { webContents: host }
    const trusted = trustedWindowOf({
      sender: host,
      windowOf: (contents) => (contents === host ? win : undefined),
    })
    expect(trusted).toBe(win)
  })

  test('refuses a website pane that shares the window of a trusted renderer', () => {
    expect(trustedWindowOf({ sender: { id: 'pane' }, windowOf: windowOf() })).toBeUndefined()
  })

  test('refuses contents that belong to no window at all', () => {
    expect(trustedWindowOf({ sender: { id: 'elsewhere' }, windowOf: windowOf() })).toBeUndefined()
    expect(trustedWindowOf({ sender: { id: 'host' }, windowOf: () => null })).toBeUndefined()
  })
})

describe('paneCommandOf', () => {
  test('reads the command an id wraps', () => {
    expect(paneCommandOf({ id: 'pane:s1:t1', command: { kind: 'hide' } })).toEqual({
      kind: 'hide',
      id: 'pane:s1:t1',
    })
  })

  test('reads a command that already carries its own id', () => {
    expect(paneCommandOf({ id: 'pane:s1:t1', kind: 'hide' })).toEqual({
      id: 'pane:s1:t1',
      kind: 'hide',
    })
  })

  test('keeps a wrapped command without an id untouched', () => {
    expect(paneCommandOf({ command: { kind: 'closeSession', sessionId: 's1' } })).toEqual({
      kind: 'closeSession',
      sessionId: 's1',
    })
  })

  test('refuses a request that is not an object', () => {
    expect(paneCommandOf(null)).toBeNull()
    expect(paneCommandOf('hide')).toBeNull()
    expect(paneCommandOf(7)).toBeNull()
  })
})
