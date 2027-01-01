import { afterEach, describe, expect, it } from 'bun:test'

import { freePort } from '../endpoint'
import { browserRig, isRunning } from './browser-rig'

describe.skipIf(process.platform !== 'linux')('PodBrowser on a port somebody else holds', () => {
  const rig = browserRig()
  const strangers: ReturnType<typeof Bun.serve>[] = []

  const stranger = () => {
    const seen: string[] = []
    const server = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (request) => {
        seen.push(request.url)
        return Response.json({ webSocketDebuggerUrl: 'ws://127.0.0.1:1/devtools/browser/stranger' })
      },
    })
    strangers.push(server)
    return { port: server.port!, seen }
  }

  afterEach(async () => {
    for (const server of strangers.splice(0)) await server.stop(true)
  })

  it('takes another port and never answers with the stranger', async () => {
    const other = stranger()
    let picks = 0

    const browser = await rig.browser({
      pickPort: () => (++picks === 1 ? Promise.resolve(other.port) : freePort()),
    })
    const started = await browser.ensure()

    expect(picks).toBe(2)
    expect(started.cdpUrl).not.toContain('stranger')
    expect(new URL(started.cdpUrl).port).not.toBe(String(other.port))
    expect(other.seen).toEqual([])
  })

  it('gives up after three taken ports and leaves nothing running', async () => {
    const other = stranger()
    let picks = 0

    const browser = await rig.browser({
      pickPort: () => {
        picks += 1
        return Promise.resolve(other.port)
      },
    })

    await expect(browser.ensure()).rejects.toThrow(/port .* is taken/)
    expect(picks).toBe(3)
    const pids = [...(await rig.pidsOf('chrome.starts')), ...(await rig.pidsOf('xvfb.starts'))]
    expect(await Promise.all(pids.map(isRunning))).not.toContain(true)
    expect(other.seen).toEqual([])
  })
})
