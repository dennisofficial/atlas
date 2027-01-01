import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, readlink, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BROWSER_ACCOUNT, layoutOf } from '../account'
import { chromiumPathOf } from '../chromium'
import { confined } from '../jail'
import { PodBrowser } from '../pod-browser'
import { appeared } from './browser-rig'
import { connectCdp, openPage } from './cdp-page'
import { browsersAndDisplaysOf, startBrowserDaemon } from './daemon-harness'

const chromium = await chromiumPathOf().catch(() => undefined)
const installed =
  chromium !== undefined &&
  existsSync(chromium) &&
  Bun.which('Xvfb') !== null &&
  process.getuid?.() === 0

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

const processesNaming = async (text: string) => {
  const pids = (await readdir('/proc')).filter((name) => /^\d+$/u.test(name))
  const found = await Promise.all(
    pids.map(async (pid) => {
      try {
        const cmdline = await readFile(`/proc/${pid}/cmdline`, 'utf8')
        const status = await readFile(`/proc/${pid}/status`, 'utf8')
        const field = (name: string) => new RegExp(`^${name}:\\s+(\\d+)`, 'mu').exec(status)?.[1]
        const namespace = await readlink(`/proc/${pid}/ns/user`)
        return cmdline.includes(text) ? { cmdline, field, namespace } : undefined
      } catch {
        return undefined
      }
    }),
  )
  return found.filter((entry) => entry !== undefined)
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
      account: BROWSER_ACCOUNT,
      confine: confined,
      startTimeoutMs: 20_000,
      probeTimeoutMs: 5_000,
      stopGraceMs: 5_000,
    })

  const page = async (cdpUrl: string) => openPage({ cdpUrl, url: String(site!.url) })

  const counts = async (): Promise<number[]> => {
    const { browsers, displays } = await browsersAndDisplaysOf(dir)
    return [browsers.length, displays.length]
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'atlas-real-browser-'))
    site = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: () =>
        new Response('<title>site</title><input type="file">', {
          headers: { 'content-type': 'text/html' },
        }),
    })
  })

  afterAll(async () => {
    await browser().stop()
    await site?.stop(true)
    await rm(dir, { recursive: true, force: true })
  })

  it('is an ordinary browser that a web page cannot drive', async () => {
    const { cdpUrl } = await browser().ensure()
    const opened = await page(cdpUrl)

    expect(await opened.evaluate('navigator.webdriver')).toBe(false)
    expect(await opened.evaluate('navigator.userAgent')).not.toContain('Headless')
    expect(await opened.evaluate('outerWidth')).toBe(1440)
    expect(await opened.evaluate(reachFromPage(cdpUrl))).toEqual({
      read: 'blocked',
      socket: 'blocked',
    })
    opened.close()
  })

  it('runs as its own user with the Chromium sandbox on', async () => {
    const { cdpUrl } = await browser().ensure()
    const opened = await page(cdpUrl)

    const all = await processesNaming(layoutOf(dir).profile)
    const main = all.find(
      (p) => p.cmdline.includes('--remote-debugging-port') && !p.cmdline.includes('--type='),
    )
    const renderers = all.filter((p) => p.cmdline.includes('--type=renderer'))

    expect(renderers.length).toBeGreaterThan(0)
    expect(main?.field('Uid')).toBe('48123')
    expect(all.filter((p) => p.cmdline.includes('--no-sandbox'))).toEqual([])
    for (const renderer of renderers) {
      expect(renderer.field('Uid')).toBe('48123')
      expect(renderer.field('Seccomp')).toBe('2')
      expect(renderer.field('NoNewPrivs')).toBe('1')
      expect(renderer.namespace).not.toBe(main!.namespace)
    }
    opened.close()
  })

  it('reads an upload and writes a download through the files folder', async () => {
    const { cdpUrl, filesDir } = await browser().ensure()
    await writeFile(join(filesDir, 'upload.txt'), 'uploaded by the agent', { mode: 0o640 })
    const { send, close } = await connectCdp(cdpUrl)
    const { targetId } = await send({
      method: 'Target.createTarget',
      params: { url: String(site!.url) },
    })
    const { sessionId } = await send({
      method: 'Target.attachToTarget',
      params: { targetId, flatten: true },
    })
    const evaluate = async (expression: string, byValue = true) =>
      (
        await send({
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: byValue, awaitPromise: true },
          sessionId,
        })
      ).result
    await appeared(
      async () => (await evaluate(`!!document.querySelector('input')`))?.value === true,
    )
    const input = await evaluate(`document.querySelector('input')`, false)
    await send({
      method: 'DOM.setFileInputFiles',
      params: { files: [join(filesDir, 'upload.txt')], objectId: input?.objectId },
      sessionId,
    })

    const read = await evaluate(`document.querySelector('input').files[0].text()`)
    await evaluate(`Object.assign(document.createElement('a'),
      { href: 'data:text/plain,downloaded', download: 'download.txt' }).click()`)

    expect(read?.value).toBe('uploaded by the agent')
    const downloaded = join(filesDir, 'download.txt')
    await appeared(async () => existsSync(downloaded))
    expect(await readFile(downloaded, 'utf8')).toBe('downloaded')
    close()
  })

  it('outlives the daemon that started it, and restarts after a kill', async () => {
    const before = await browser().ensure()
    expect(before.reused).toBe(true)
    for (const entry of (await browsersAndDisplaysOf(dir)).browsers) {
      process.kill(entry.pid, 'SIGKILL')
    }

    const after = await browser().ensure()

    expect(after.reused).toBe(false)
    const opened = await page(after.cdpUrl)
    expect(await opened.evaluate('document.title')).toBe('site')
    opened.close()
    expect(await counts()).toEqual([1, 1])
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

  it.each(['during the start', 'after the start'] as const)(
    'ends with one browser when a daemon process is killed %s',
    async (moment) => {
      await browser().stop()
      const spec = { dir, chromium: chromium!, xvfb: Bun.which('Xvfb')!, real: true }
      const first = await startBrowserDaemon(spec)
      if (moment === 'after the start') await first.ensure()
      else {
        first.askToEnsure()
        await appeared(async () => (await browsersAndDisplaysOf(dir)).browsers.length > 0)
      }
      await first.kill()

      const second = await startBrowserDaemon(spec)
      const started = await second.ensure()
      await second.kill()

      if (moment === 'after the start') expect(started.reused).toBe(true)
      expect(await counts()).toEqual([1, 1])
    },
    60_000,
  )

  it('leaves no process behind when stopped', async () => {
    await browser().ensure()

    expect(await browser().stop()).toEqual({ stopped: true })

    await appeared(async () => (await processesNaming(dir)).length === 0)
    expect(await counts()).toEqual([0, 0])
  })
})
