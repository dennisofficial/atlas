import { beforeEach, describe, expect, test } from 'bun:test'

import { acknowledgements, exposed, fullScreen, handlers, invoked, sent } from './electron-mock.js'

await import('../preload.cjs')

const emit = (channel, payload) => {
  handlers.get(channel)({}, payload)
}

const listen = (name) => {
  const seen = []
  const listener = (report) => seen.push(report)
  exposed.atlasDesktop[name](listener)
  return { seen, listener }
}

describe('the atlasDesktop bridge', () => {
  beforeEach(() => {
    acknowledgements.length = 0
  })

  test('acknowledges navigation only when an app listener accepts it', () => {
    const request = { requestId: 1, path: '/sessions/s' }
    emit('atlas-desktop:navigate', request)
    expect(acknowledgements).toEqual([])
    const seen = []
    const listener = (path) => {
      seen.push(path)
      return true
    }
    exposed.atlasDesktop.onNavigate(listener)
    emit('atlas-desktop:navigate', request)
    expect(seen).toEqual(['/sessions/s'])
    expect(acknowledgements).toEqual([['atlas-desktop:navigate', { requestId: 1 }]])
    exposed.atlasDesktop.offNavigate(listener)
    emit('atlas-desktop:navigate', { ...request, requestId: 2 })
    expect(acknowledgements).toHaveLength(1)
  })

  test('does not acknowledge a rejected or failed route', () => {
    const reject = () => false
    const fail = () => {
      throw new Error('router unavailable')
    }
    exposed.atlasDesktop.onNavigate(reject)
    exposed.atlasDesktop.onNavigate(fail)
    emit('atlas-desktop:navigate', { requestId: 3, path: '/settings' })
    expect(acknowledgements).toEqual([])
    exposed.atlasDesktop.offNavigate(reject)
    exposed.atlasDesktop.offNavigate(fail)
  })

  test('asks the main process to bring the window to the front', () => {
    exposed.atlasDesktop.focusWindow()
    expect(acknowledgements).toEqual([['atlas-desktop:focus-window', undefined]])
  })

  test('reads full screen from the main process', () => {
    fullScreen.open = false
    expect(exposed.atlasDesktop.fullScreen()).toBe(false)
    fullScreen.open = true
    expect(exposed.atlasDesktop.fullScreen()).toBe(true)
    expect(sent).toEqual(['atlas-desktop:is-fullscreen', 'atlas-desktop:is-fullscreen'])
  })

  test('forwards every window transition to the listeners it was given, once each', () => {
    const seen = []
    const listener = (fullScreen) => seen.push(fullScreen)
    exposed.atlasDesktop.onFullScreenChange(listener)
    emit('atlas-desktop:fullscreen', true)
    expect(seen).toEqual([true])
    emit('atlas-desktop:fullscreen', false)
    expect(seen).toEqual([true, false])
    exposed.atlasDesktop.offFullScreenChange(listener)
    emit('atlas-desktop:fullscreen', true)
    expect(seen).toEqual([true, false])
  })

  test('forwards every pane navigation to the listeners it was given, once each', () => {
    const { seen, listener } = listen('onPaneNavigated')
    const report = { id: 'pane:thread-1:tab-1', url: 'https://example.com/a' }
    emit('atlas-desktop:pane-navigated', report)
    expect(seen).toEqual([report])
    exposed.atlasDesktop.offPaneNavigated(listener)
    emit('atlas-desktop:pane-navigated', report)
    expect(seen).toEqual([report])
  })

  test('forwards pane titles on their own channel', () => {
    const { seen } = listen('onPaneTitled')
    const report = { id: 'pane:thread-1:tab-1', title: 'Inbox' }
    emit('atlas-desktop:pane-titled', report)
    expect(seen).toEqual([report])
  })

  test('forwards every pane event as an unknown payload', () => {
    const { seen, listener } = listen('onPaneEvent')
    const paneEvent = { kind: 'closed', id: 'pane:thread-1:tab-1' }
    emit('atlas-desktop:pane-event', paneEvent)
    expect(seen).toEqual([paneEvent])
    exposed.atlasDesktop.offPaneEvent(listener)
    emit('atlas-desktop:pane-event', paneEvent)
    expect(seen).toEqual([paneEvent])
  })

  test('sends a pane command and answers with the shell verdict', async () => {
    invoked.length = 0
    const request = { id: 'pane:thread-1:tab-1', command: { kind: 'hide' } }
    expect(await exposed.atlasDesktop.sendPaneCommand(request)).toBe(true)
    expect(invoked).toEqual([['atlas-desktop:pane-command', request]])
  })

  test('requests profile data and unsubscribes from profile changes', async () => {
    const { seen, listener } = listen('onProfileChanged')
    const change = { profileId: 'default' }
    emit('atlas-desktop:profile-changed', change)
    exposed.atlasDesktop.offProfileChanged(listener)
    emit('atlas-desktop:profile-changed', change)
    expect(seen).toEqual([change])
    const request = { scope: 'group:comp', kind: 'read' }
    await exposed.atlasDesktop.browserProfile(request)
    expect(invoked.at(-1)).toEqual(['atlas-desktop:profile', request])
  })

  test('forwards a browser open request and answers it through the main process', async () => {
    const { seen, listener } = listen('onBrowserOpen')
    const request = { requestId: 'open-1', sessionId: 'thread-1', url: 'https://example.com/a' }
    emit('atlas-desktop:browser-open', request)
    expect(seen).toEqual([request])
    exposed.atlasDesktop.offBrowserOpen(listener)
    emit('atlas-desktop:browser-open', request)
    expect(seen).toEqual([request])

    invoked.length = 0
    const answer = { requestId: 'open-1', tabId: 'tab-3' }
    expect(await exposed.atlasDesktop.browserOpened(answer)).toBe(true)
    expect(invoked).toEqual([['atlas-desktop:browser-opened', answer]])
  })

  test('forwards browser activity and asks for the takeover state', async () => {
    const { seen, listener } = listen('onBrowserActivity')
    const activity = { id: 'pane:thread-1:tab-1', kind: 'move', x: 10, y: 20, human: false }
    emit('atlas-desktop:browser-activity', activity)
    expect(seen).toEqual([activity])
    exposed.atlasDesktop.offBrowserActivity(listener)
    emit('atlas-desktop:browser-activity', activity)
    expect(seen).toEqual([activity])

    invoked.length = 0
    const request = { id: 'pane:thread-1:tab-1', human: true }
    expect(await exposed.atlasDesktop.browserControl(request)).toBe(true)
    expect(invoked).toEqual([['atlas-desktop:browser-command', request]])
    expect(await exposed.atlasDesktop.browserControl({ id: 'pane:thread-1:tab-1' })).toBe(true)
    expect(invoked.at(-1)).toEqual(['atlas-desktop:browser-command', { id: 'pane:thread-1:tab-1' }])
  })
})
