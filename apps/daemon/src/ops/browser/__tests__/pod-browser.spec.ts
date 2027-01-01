import { describe, expect, it, spyOn } from 'bun:test'
import { mkdir, readFile, stat, symlink } from 'node:fs/promises'
import { join } from 'node:path'

import { appeared, browserRig, exists, isRunning } from './browser-rig'

const STALE = ['SingletonLock', 'SingletonCookie', 'SingletonSocket', 'DevToolsActivePort']

describe.skipIf(process.platform !== 'linux')('PodBrowser', () => {
  const rig = browserRig()

  it('starts one display and one browser on first use, and none before', async () => {
    const browser = await rig.browser()
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(0)

    const started = await browser.ensure()

    expect(started.reused).toBe(false)
    expect(started.cdpUrl).toMatch(/^ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\//)
    expect(started.filesDir).toBe(join(rig.dir(), 'files'))
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(1)
    expect(await rig.pidsOf('xvfb.starts')).toHaveLength(1)
    const env = JSON.parse(await readFile(join(rig.root(), 'chrome.env'), 'utf8'))
    expect(env.DISPLAY).toBe(':7')
  })

  it('launches an ordinary sandboxed browser on an explicit port with a private profile', async () => {
    await (await rig.browser()).ensure()

    const argv: string[] = JSON.parse(await readFile(join(rig.root(), 'chrome.argv'), 'utf8'))
    expect(argv).toContain(`--user-data-dir=${rig.profile()}`)
    expect(argv).toContain('--window-size=1440,960')
    expect(argv).toContain('--disk-cache-size=104857600')
    expect(argv.find((arg) => arg.startsWith('--remote-debugging-port='))).toMatch(/=[1-9]\d*$/)
    expect(
      argv.filter((arg) => /headless|automation|remote-allow-origins|sandbox/.test(arg)),
    ).toEqual([])
    expect((await stat(rig.profile())).mode & 0o7777).toBe(0o700)
    expect((await stat(rig.dir())).mode & 0o7777).toBe(0o711)
    expect((await stat(join(rig.dir(), 'files'))).mode & 0o7777).toBe(0o3770)
  })

  it('gives the browser only an allowlisted environment', async () => {
    const env = { LANG: 'C.UTF-8', TZ: 'UTC', GITHUB_TOKEN: 'secret', HOME: '/root' }

    await (await rig.browser({ env })).ensure()

    const seen = JSON.parse(await readFile(join(rig.root(), 'chrome.env'), 'utf8'))
    expect(seen.GITHUB_TOKEN).toBeUndefined()
    expect(seen).toMatchObject({
      LANG: 'C.UTF-8',
      TZ: 'UTC',
      PATH: '/usr/bin:/bin',
      HOME: join(rig.dir(), 'home'),
    })
  })

  it('starts one browser for two first uses at the same time', async () => {
    const browser = await rig.browser()

    const [first, second] = await Promise.all([browser.ensure(), browser.ensure()])

    expect(second.cdpUrl).toBe(first.cdpUrl)
    expect([first.reused, second.reused]).toEqual([false, true])
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(1)
    expect(await rig.pidsOf('xvfb.starts')).toHaveLength(1)
  })

  it('reuses the browser a previous daemon left running', async () => {
    const before = await (await rig.browser()).ensure()

    const after = await (await rig.browser()).ensure()

    expect(after).toEqual({ ...before, reused: true })
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(1)
  })

  it('keeps no log on disk, and the browser lives on after its output is dropped', async () => {
    await (await rig.browser()).ensure()
    const [chrome] = await rig.pidsOf('chrome.starts')
    const beats = (await rig.linesOf('chrome.beats')).length

    await appeared(async () => (await rig.linesOf('chrome.beats')).length >= beats + 20)

    expect(await isRunning(chrome!)).toBe(true)
    expect((await rig.linesOf('chrome.beats')).at(-1)).toBe('EPIPE')
    for (const name of ['chrome.log', 'xvfb.log', 'display']) {
      expect(await exists(join(rig.dir(), name))).toBe(false)
    }
  })

  it('starts fresh after the browser was killed, clearing its locks and its old display', async () => {
    const browser = await rig.browser()
    const before = await browser.ensure()
    const [chrome] = await rig.pidsOf('chrome.starts')
    const [display] = await rig.pidsOf('xvfb.starts')
    process.kill(chrome!, 'SIGKILL')

    const after = await browser.ensure()

    expect(after.reused).toBe(false)
    expect(after.cdpUrl).not.toBe(before.cdpUrl)
    expect(await rig.linesOf('chrome.stale')).toEqual([])
    expect(await isRunning(display!)).toBe(false)
    expect(await rig.pidsOf('xvfb.starts')).toHaveLength(2)
  })

  it('clears locks left over from a pod restart, when nothing is running', async () => {
    await mkdir(rig.profile(), { recursive: true })
    for (const name of STALE) await symlink('/nowhere', join(rig.profile(), name))

    const started = await (await rig.browser()).ensure()

    expect(started.reused).toBe(false)
    expect(await rig.linesOf('chrome.stale')).toEqual([])
  })

  it('replaces a browser that is alive but no longer answers', async () => {
    const browser = await rig.browser()
    await browser.ensure()
    const [hung] = await rig.pidsOf('chrome.starts')
    process.kill(hung!, 'SIGSTOP')

    const after = await browser.ensure()

    expect(after.reused).toBe(false)
    expect(await isRunning(hung!)).toBe(false)
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(2)
  })

  it.each([
    [{ chrome: 'exit' }, /Chrome exited with code 1.*cannot start/s],
    [{ chrome: 'silent' }, /Chrome did not open its debugging port within 3000ms/],
    [{ chrome: 'no-sandbox' }, /the Chromium sandbox cannot start in this pod/],
    [{ xvfb: 'exit' }, /Xvfb exited with code 1.*no screens found/s],
  ] as const)('says why a start failed and leaves no process behind (%o)', async (mode, reason) => {
    await expect((await rig.browser(mode)).ensure()).rejects.toThrow(reason)

    const pids = [...(await rig.pidsOf('chrome.starts')), ...(await rig.pidsOf('xvfb.starts'))]
    expect(await Promise.all(pids.map(isRunning))).not.toContain(true)
  })

  it('reports only the end of a long output', async () => {
    const browser = await rig.browser({ chrome: 'flood' })

    const error = await browser.ensure().catch((thrown: Error) => thrown)

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toContain('the last line')
    expect((error as Error).message.length).toBeLessThan(2_200)
  })

  it('says that it needs root to run the browser as another user', async () => {
    const browser = await rig.browser({ account: { uid: 48123, gid: 48123 } })
    const getuid = spyOn(process, 'getuid').mockReturnValue(1000)

    const error = await browser.ensure().catch((thrown: Error) => thrown)
    getuid.mockRestore()

    expect((error as Error).message).toMatch(/needs a root daemon/)
    expect(await rig.pidsOf('xvfb.starts')).toHaveLength(0)
  })

  it('tries again after a failed start', async () => {
    await expect((await rig.browser({ chrome: 'exit' })).ensure()).rejects.toThrow()

    expect((await (await rig.browser()).ensure()).reused).toBe(false)
  })

  it('stops the browser and its display, and says when there was none', async () => {
    const browser = await rig.browser()
    expect(await browser.stop()).toEqual({ stopped: false })
    await browser.ensure()
    const pids = [...(await rig.pidsOf('chrome.starts')), ...(await rig.pidsOf('xvfb.starts'))]

    expect(await (await rig.browser()).stop()).toEqual({ stopped: true })

    expect(await Promise.all(pids.map(isRunning))).toEqual([false, false])
    expect(await exists(join(rig.profile(), 'SingletonLock'))).toBe(false)
  })

  it('asks the browser to close itself, so it can write its cookies', async () => {
    const browser = await rig.browser()
    await browser.ensure()

    await browser.stop()

    expect(await rig.linesOf('chrome.asked')).toEqual(['Browser.close'])
  })

  it('orders a stop after the start it arrives during', async () => {
    const browser = await rig.browser()

    const [, stopped] = await Promise.all([browser.ensure(), browser.stop()])

    expect(stopped).toEqual({ stopped: true })
    const [chrome] = await rig.pidsOf('chrome.starts')
    expect(await isRunning(chrome!)).toBe(false)
  })
})
