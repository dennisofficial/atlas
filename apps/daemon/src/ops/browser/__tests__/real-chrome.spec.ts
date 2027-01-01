import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { chromiumPathOf } from '../chromium'
import { PodBrowser } from '../pod-browser'
import { browsersOn, displaysOn, listProcesses } from '../processes'
import { connectCdp, openPage } from './cdp-page'

const chromium = await chromiumPathOf().catch(() => undefined)
const installed = chromium !== undefined && existsSync(chromium) && Bun.which('Xvfb') !== null

const reachFromPage = (cdpUrl: string): string => {
  const version = `http://${new URL(cdpUrl).host}/json/version`
  return `(async () => {
    const read = await fetch('${version}', { signal: AbortSignal.timeout(3000) })
      .then(() => 'read', () => 'blocked')
    const socket = await new Promise((done) => {
      const attempt = new WebSocket('${cdpUrl}')
      attempt.onopen = () => done('open')
      attempt.onerror = () => done('blocked')
      setTimeout(() => done('blocked'), 3000)
    })
    return { read, socket }
  })()`
}

describe.skipIf(!installed)('PodBrowser with the Chromium of the image', () => {
  let dir = ''
  let site: ReturnType<typeof Bun.serve> | undefined

  const browser = (): PodBrowser =>
    new PodBrowser({
      dir,
      env: process.env,
      chromium: () => Promise.resolve(chromium!),
      xvfb: 'Xvfb',
      startTimeoutMs: 20_000,
      probeTimeoutMs: 5_000,
      stopGraceMs: 5_000,
    })

  const running = async (): Promise<number> => {
    const processes = await listProcesses()
    return (
      browsersOn({ processes, profile: join(dir, 'profile') }).length +
      displaysOn({ processes, authFile: join(dir, 'Xauthority') }).length
    )
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'atlas-real-browser-'))
    site = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: () =>
        new Response('<title>site</title>', { headers: { 'content-type': 'text/html' } }),
    })
  })

  afterAll(async () => {
    await browser().stop()
    await site?.stop(true)
    await rm(dir, { recursive: true, force: true })
  })

  it('is an ordinary browser that a web page cannot drive', async () => {
    const { cdpUrl } = await browser().ensure()
    const page = await openPage({ cdpUrl, url: String(site!.url) })

    expect(await page.evaluate('navigator.webdriver')).toBe(false)
    expect(await page.evaluate('navigator.userAgent')).not.toContain('Headless')
    expect(await page.evaluate('outerWidth')).toBe(1440)
    expect(await page.evaluate(reachFromPage(cdpUrl))).toEqual({
      read: 'blocked',
      socket: 'blocked',
    })
    page.close()
  })

  it('outlives the daemon that started it, and restarts after a kill', async () => {
    const before = await browser().ensure()
    expect(before.reused).toBe(true)
    const processes = await listProcesses()
    for (const entry of browsersOn({ processes, profile: join(dir, 'profile') })) {
      process.kill(entry.pid, 'SIGKILL')
    }

    const after = await browser().ensure()

    expect(after.reused).toBe(false)
    const page = await openPage({ cdpUrl: after.cdpUrl, url: String(site!.url) })
    expect(await page.evaluate('document.title')).toBe('site')
    page.close()
    expect(await running()).toBe(2)
  })

  it('keeps a cookie across a stop', async () => {
    const before = await connectCdp((await browser().ensure()).cdpUrl)
    await before.send({
      method: 'Storage.setCookies',
      params: {
        cookies: [
          { name: 'kept', value: '1', domain: 'example.com', path: '/', expires: 4_000_000_000 },
        ],
      },
    })
    before.close()

    await browser().stop()
    const after = await connectCdp((await browser().ensure()).cdpUrl)
    const { cookies } = await after.send({ method: 'Storage.getCookies' })
    after.close()

    expect(cookies?.map((cookie) => cookie.name)).toContain('kept')
  })

  it('leaves no browser or display behind when stopped', async () => {
    expect(await browser().stop()).toEqual({ stopped: true })

    expect(await running()).toBe(0)
  })
})
