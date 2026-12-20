import { describe, expect, test } from 'bun:test'

import { createBrowserDownloads } from '../browser-downloads.js'
import { runBrowserAction } from '../browser-action.js'
import { emitCdp, signInContents } from './browser-action-fixture.js'

const sessionOf = () => ({
  handlers: {},
  on(name, handler) {
    this.handlers[name] = handler
  },
})

const itemOf = ({ name, bytes }) => ({
  on: () => undefined,
  once: () => undefined,
  getFilename: () => name,
  getState: () => 'completed',
  isPaused: () => false,
  getReceivedBytes: () => bytes,
  getTotalBytes: () => bytes,
  getStartTime: () => 0,
  getSavePath: () => `/tmp/${name}`,
})

const noisy = ({ fake, session, during }) => {
  fake.state.cdp = (call) => {
    if (call.method === 'Page.getFrameTree')
      return { frameTree: { frame: { id: 'F1', loaderId: 'L1', url: fake.state.url } } }
    if (call.method === 'Accessibility.getFullAXTree') {
      during?.()
      return { nodes: [] }
    }
    return {}
  }
  if (session === undefined) return
  fake.state.session = session
  createBrowserDownloads({ session })
}

const fire = ({ fake, method, params }) => emitCdp({ state: fake.state, method, params })

describe('what the action observed', () => {
  test('lists console errors, failed requests, downloads and alerts', async () => {
    const fake = signInContents()
    const session = sessionOf()
    const lines = []
    noisy({
      fake,
      session,
      during: () => {
        if (lines.length > 0) return
        lines.push('done')
        fire({
          fake,
          method: 'Runtime.consoleAPICalled',
          params: {
            type: 'error',
            args: [{ value: 'boom' }],
            stackTrace: { callFrames: [{ url: 'https://x/app.js', lineNumber: 6 }] },
          },
        })
        fire({
          fake,
          method: 'Network.requestWillBeSent',
          params: {
            requestId: 'r1',
            request: { method: 'GET', url: 'https://x/missing' },
            type: 'Fetch',
          },
        })
        fire({
          fake,
          method: 'Network.responseReceived',
          params: { requestId: 'r1', response: { status: 404 } },
        })
        session.handlers['will-download']({}, itemOf({ name: 'report.csv', bytes: 2048 }))
      },
    })
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', x: 10, y: 10 },
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(result.message).toContain(
      [
        'Console errors:',
        '- [error] boom (https://x/app.js:7)',
        'Failed requests:',
        '- GET 404 Fetch https://x/missing',
        'Downloads:',
        '- Downloaded report.csv (2 KB)',
      ].join('\n'),
    )
  })

  test('keeps at most ten lines of each list', async () => {
    const fake = signInContents()
    let fired = false
    noisy({
      fake,
      during: () => {
        if (fired) return
        fired = true
        for (let index = 0; index < 12; index += 1)
          fire({
            fake,
            method: 'Runtime.consoleAPICalled',
            params: { type: 'error', args: [{ value: `boom ${index}` }] },
          })
      },
    })
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', x: 10, y: 10 },
      animate: false,
    })
    const block = result.message.split('Console errors:\n')[1].split('\n')
    expect(block.filter((line) => line.startsWith('- '))).toHaveLength(10)
    expect(block).toContain('(2 more)')
  })

  test('reports an alert the action accepted', async () => {
    const fake = signInContents()
    let fired = false
    noisy({
      fake,
      during: () => {
        if (fired) return
        fired = true
        fire({
          fake,
          method: 'Page.javascriptDialogOpening',
          params: { type: 'alert', message: 'Saved' },
        })
      },
    })
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', x: 10, y: 10 },
      animate: false,
    })
    expect(result.message).toContain('An alert said: "Saved"')
  })

  test('leaves hover out of the observe path', async () => {
    const fake = signInContents()
    noisy({
      fake,
      during: () => {
        fire({
          fake,
          method: 'Runtime.consoleAPICalled',
          params: { type: 'error', args: [{ value: 'boom' }] },
        })
      },
    })
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'hover', x: 10, y: 10 },
      animate: false,
    })
    expect(result.message).toBe('Moved to 10, 10.')
  })
})
