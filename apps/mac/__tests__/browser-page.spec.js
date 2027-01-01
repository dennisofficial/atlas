import { describe, expect, test } from 'bun:test'

import { isAgentInput } from '../browser-agent-input.js'
import { createBrowserDownloads } from '../browser-downloads.js'
import { pageOf } from '../browser-page.js'
import { fakeContents } from './web-contents-fixture.js'

const attached = () => {
  const fake = fakeContents()
  const page = pageOf(fake.contents)
  page.attach()
  return { ...fake, page }
}

const imageOf = ({ width, height, empty = false }) => {
  const calls = []
  const image = {
    isEmpty: () => empty,
    getSize: () => ({ width, height }),
    resize: (size) => {
      calls.push(size)
      return image
    },
    toJPEG: (quality) => Buffer.from(`jpeg ${quality}`),
  }
  return { image, calls }
}

describe('the Electron page adapter', () => {
  test('keeps one page for each web contents', () => {
    const { contents } = fakeContents()
    expect(pageOf(contents)).toBe(pageOf(contents))
    expect(pageOf(undefined)).toBeUndefined()
  })

  test('reports the address and whether the tab is gone', () => {
    const { contents, state } = fakeContents({ url: 'https://example.com/a' })
    const page = pageOf(contents)
    state.url = 'https://example.com/b'
    expect(page.url()).toBe('https://example.com/b')
    expect(page.isDestroyed()).toBe(false)
  })

  test('attaches the debugger once with its protocol version and detaches it', () => {
    const { contents, state, page } = attached()
    let attaches = 0
    const attach = contents.debugger.attach
    contents.debugger.attach = (version) => {
      attaches += 1
      attach(version)
    }
    page.attach()
    expect(attaches).toBe(0)
    expect(state.version).toBe('1.3')
    page.detach()
    expect(state.attached).toBe(false)
  })

  test('sends a command with a session id only when there is one', async () => {
    const { state, page } = attached()
    await page.send({ method: 'DOM.enable', params: {}, sessionId: undefined })
    await page.send({ method: 'DOM.enable', params: {}, sessionId: 'S1' })
    expect(state.commands).toEqual([
      ['DOM.enable', {}],
      ['DOM.enable', {}, 'S1'],
    ])
  })

  test('hands over protocol messages and the detach until it is released', () => {
    const { contents, page } = attached()
    const seen = []
    const releases = [
      page.onMessage((message) => seen.push(message)),
      page.onDetach(() => seen.push('detached')),
    ]
    contents.debugger.emit('message', {}, 'Page.frameNavigated', { a: 1 }, 'S1')
    contents.debugger.emit('detach', {}, 'target closed')
    for (const release of releases) release()
    contents.debugger.emit('message', {}, 'Page.frameNavigated', {}, '')
    expect(seen).toEqual([
      { method: 'Page.frameNavigated', params: { a: 1 }, sessionId: 'S1' },
      'detached',
    ])
  })

  test('marks the mouse and key input it sends as the agent input', async () => {
    const { contents, page } = attached()
    const marks = []
    contents.debugger.sendCommand = async (method, params) => {
      const type = method === 'Input.dispatchKeyEvent' ? 'keyDown' : 'mouseMove'
      marks.push(isAgentInput({ contents, input: { type, key: params.key } }))
    }
    contents.sendInputEvent = (event) => marks.push(isAgentInput({ contents, input: event }))
    await page.sendMouse({ type: 'mouseMove', x: 1, y: 2 })
    await page.send({ method: 'Input.dispatchMouseEvent', params: {} })
    await page.send({ method: 'Input.dispatchKeyEvent', params: { key: 'a' } })
    expect(marks).toEqual([true, true, true])
    expect(isAgentInput({ contents, input: { type: 'mouseMove' } })).toBe(false)
    expect(isAgentInput({ contents, input: { type: 'keyDown', key: 'a' } })).toBe(false)
  })

  test('scales mouse coordinates from CSS pixels by the zoom', async () => {
    const { state, page } = attached()
    state.zoom = 2
    await page.sendMouse({ type: 'mouseDown', x: 10.2, y: 20, button: 'left', clickCount: 1 })
    expect(state.inputs).toEqual([
      { type: 'mouseDown', x: 20, y: 40, button: 'left', clickCount: 1 },
    ])
  })

  test('turns a wheel delta into the native direction and lets it scroll', async () => {
    const { state, page } = attached()
    state.zoom = 0.5
    await page.sendMouse({ type: 'mouseWheel', x: 100, y: 120, deltaX: 0, deltaY: -50 })
    await page.sendMouse({ type: 'mouseWheel', x: 100, y: 120, deltaX: 40, deltaY: 0 })
    expect(state.inputs).toEqual([
      { type: 'mouseWheel', x: 50, y: 60, deltaX: 0, deltaY: 25, canScroll: true },
      { type: 'mouseWheel', x: 50, y: 60, deltaX: -20, deltaY: 0, canScroll: true },
    ])
  })

  test('deletes the selection', () => {
    const { state, page } = attached()
    page.deleteSelection()
    expect(state.deleted).toBe(1)
  })

  test('runs page code in its own isolated world', async () => {
    const { state, page } = attached()
    await page.evaluate('readViewport')
    await page.evaluate('readViewport')
    expect(state.worlds).toEqual([1077, 1077])
  })

  test('captures without showing a hidden page and resizes only when the size differs', async () => {
    const { contents, page } = attached()
    const shot = imageOf({ width: 1600, height: 900 })
    const asked = []
    contents.capturePage = async (...args) => {
      asked.push(args)
      return shot.image
    }
    const size = { width: 1600, height: 900, quality: 80 }
    const kept = await page.capture({ ...size, keepHidden: true })
    expect(kept.toString()).toBe('jpeg 80')
    expect(shot.calls).toEqual([])
    await page.capture({ width: 800, height: 450, quality: 80, keepHidden: false })
    expect(shot.calls).toEqual([{ width: 800, height: 450 }])
    expect(asked).toEqual([[undefined, { stayHidden: true, stayAwake: true }], []])
  })

  test('reports an empty capture as no picture', async () => {
    const { contents, page } = attached()
    const wanted = { width: 800, height: 450, quality: 80, keepHidden: true }
    contents.capturePage = async () => imageOf({ width: 0, height: 0, empty: true }).image
    expect(await page.capture(wanted)).toBeUndefined()
    contents.capturePage = async () => imageOf({ width: 0, height: 0 }).image
    expect(await page.capture(wanted)).toBeUndefined()
  })

  test('accepts a load that committed and stopped without finishing', async () => {
    const { contents, state, page } = attached()
    const stopped = Object.assign(new Error('ERR_FAILED (-2) loading'), {
      code: 'ERR_FAILED',
      errno: -2,
    })
    contents.loadURL = async (url) => {
      contents.emit('did-navigate', {}, url)
      throw stopped
    }
    await page.load('https://example.com/video.mp4')
    expect(state.handlers['did-navigate']).toEqual([])
    contents.loadURL = async () => {
      throw stopped
    }
    await expect(page.load('https://example.com/other')).rejects.toBe(stopped)
    expect(state.handlers['did-navigate']).toEqual([])
  })

  test('moves through history only when there is somewhere to go', async () => {
    const { state, page } = attached()
    expect(await page.goBack()).toBe(false)
    expect(await page.goForward()).toBe(false)
    state.canGoBack = true
    state.canGoForward = true
    expect(await page.goBack()).toBe(true)
    expect(await page.goForward()).toBe(true)
    expect(state.history).toEqual(['back', 'forward'])
  })

  test('counts a page that cannot say whether it is loading as loading', () => {
    const { contents, page } = attached()
    expect(page.isLoading()).toBe(false)
    contents.isLoading = undefined
    expect(page.isLoading()).toBe(true)
  })

  test('reads a navigation start from either shape of the Electron event', () => {
    const { contents, page } = attached()
    const seen = []
    const release = page.onNavigationStart((navigation) => seen.push(navigation))
    contents.emit('did-start-navigation', {
      url: 'https://a.test/',
      isMainFrame: true,
      isSameDocument: false,
    })
    contents.emit('did-start-navigation', {}, 'https://b.test/', true, false)
    release()
    contents.emit('did-start-navigation', {})
    expect(seen).toEqual([
      { url: 'https://a.test/', isMainFrame: true, isSameDocument: false },
      { url: 'https://b.test/', isMainFrame: false, isSameDocument: true },
    ])
  })

  test('tells when loading stops and when the tab is destroyed', () => {
    const { contents, page } = attached()
    const seen = []
    page.onLoadStop(() => seen.push('stopped'))
    page.onDestroyed(() => seen.push('destroyed'))
    contents.emit('did-stop-loading')
    contents.emit('destroyed')
    expect(seen).toEqual(['stopped', 'destroyed'])
  })

  test('lists the downloads of the tab session', () => {
    const handlers = {}
    const session = {
      on: (name, handler) => {
        handlers[name] = handler
      },
    }
    createBrowserDownloads({ session })
    const { contents, page } = attached()
    expect(page.downloads()).toEqual([])
    contents.session = session
    handlers['will-download'](
      {},
      {
        on: () => undefined,
        once: () => undefined,
        getFilename: () => 'report.csv',
        getState: () => 'completed',
        isPaused: () => false,
        getReceivedBytes: () => 2048,
        getTotalBytes: () => 2048,
        getStartTime: () => 0,
        getSavePath: () => '/tmp/report.csv',
      },
    )
    expect(page.downloads()).toMatchObject([
      { name: 'report.csv', state: 'completed', received: 2048, total: 2048 },
    ])
  })
})
