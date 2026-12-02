import { describe, expect, test } from 'bun:test'

import { acknowledgements, exposed, handlers, invoked } from './electron-mock.js'

await import('../preload.cjs')

const emit = (channel, payload) => {
  handlers.get(channel)({}, payload)
}

describe('the shortcut and quit bridge', () => {
  test('forwards each shortcut to the listeners it was given, once each', () => {
    const seen = []
    const listener = (shortcut) => seen.push(shortcut)
    exposed.atlasDesktop.onShortcut(listener)
    const shortcut = { action: 'close-tab', paneId: 'pane:thread-1:tab-1' }
    emit('atlas-desktop:shortcut', shortcut)
    expect(seen).toEqual([shortcut])
    exposed.atlasDesktop.offShortcut(listener)
    emit('atlas-desktop:shortcut', shortcut)
    expect(seen).toEqual([shortcut])
  })

  test('announces that the controls are ready when a quit listener registers', () => {
    acknowledgements.length = 0
    const { seen } = (() => {
      const seen = []
      exposed.atlasDesktop.onQuitRequest((request) => seen.push(request))
      return { seen }
    })()
    expect(acknowledgements).toEqual([['atlas-desktop:controls-ready', undefined]])
    emit('atlas-desktop:quit-request', { requestId: 7 })
    expect(seen).toEqual([{ requestId: 7 }])
  })

  test('stops forwarding quit requests after a listener leaves', () => {
    const seen = []
    const listener = (request) => seen.push(request)
    exposed.atlasDesktop.onQuitRequest(listener)
    exposed.atlasDesktop.offQuitRequest(listener)
    emit('atlas-desktop:quit-request', { requestId: 8 })
    expect(seen).toEqual([])
  })

  test('answers a quit request through the shell', async () => {
    invoked.length = 0
    const request = { requestId: 7, approved: true }
    expect(await exposed.atlasDesktop.answerQuit(request)).toBe(true)
    expect(invoked).toEqual([['atlas-desktop:quit-answer', request]])
  })

  test('asks the shell to focus the host', async () => {
    invoked.length = 0
    expect(await exposed.atlasDesktop.focusHost()).toBe(true)
    expect(invoked).toEqual([['atlas-desktop:focus-host', undefined]])
  })
})
