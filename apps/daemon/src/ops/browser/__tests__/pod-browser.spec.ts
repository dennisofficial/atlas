import { describe, expect, it } from 'bun:test'
import { mkdir, readFile, stat, symlink } from 'node:fs/promises'
import { join } from 'node:path'

import { browserRig, exists, isRunning } from './browser-rig'

const STALE = ['SingletonLock', 'SingletonCookie', 'SingletonSocket', 'DevToolsActivePort']

describe.skipIf(process.platform !== 'linux')('PodBrowser', () => {
  const rig = browserRig()

  it('starts one display and one browser on first use, and none before', async () => {
    const browser = rig.browser()
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(0)

    const started = await browser.ensure()

    expect(started.reused).toBe(false)
    expect(started.cdpUrl).toMatch(/^ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\//)
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(1)
    expect(await rig.pidsOf('xvfb.starts')).toHaveLength(1)
    expect(await readFile(join(rig.root(), 'chrome.display'), 'utf8')).toBe(':7')
  })

  it('launches an ordinary browser on an explicit port with a private profile', async () => {
    await rig.browser().ensure()

    const argv: string[] = JSON.parse(await readFile(join(rig.root(), 'chrome.argv'), 'utf8'))
    expect(argv).toContain(`--user-data-dir=${rig.profile()}`)
    expect(argv).toContain('--window-size=1440,960')
    expect(argv).toContain('--disk-cache-size=104857600')
    expect(argv.find((arg) => arg.startsWith('--remote-debugging-port='))).toMatch(/=[1-9]\d*$/)
    expect(argv.filter((arg) => /headless|automation|remote-allow-origins/.test(arg))).toEqual([])
    expect((await stat(rig.profile())).mode & 0o777).toBe(0o700)
    expect((await stat(rig.dir())).mode & 0o777).toBe(0o700)
  })

  it('starts one browser for two first uses at the same time', async () => {
    const browser = rig.browser()

    const [first, second] = await Promise.all([browser.ensure(), browser.ensure()])

    expect(second.cdpUrl).toBe(first.cdpUrl)
    expect([first.reused, second.reused]).toEqual([false, true])
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(1)
    expect(await rig.pidsOf('xvfb.starts')).toHaveLength(1)
  })

  it('reuses the browser a previous daemon left running', async () => {
    const before = await rig.browser().ensure()

    const after = await rig.browser().ensure()

    expect(after).toEqual({ cdpUrl: before.cdpUrl, reused: true })
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(1)
  })

  it('starts fresh after the browser was killed, clearing its locks and its old display', async () => {
    const browser = rig.browser()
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

    const started = await rig.browser().ensure()

    expect(started.reused).toBe(false)
    expect(await rig.linesOf('chrome.stale')).toEqual([])
  })

  it('replaces a browser that is alive but no longer answers', async () => {
    const browser = rig.browser()
    await browser.ensure()
    const [hung] = await rig.pidsOf('chrome.starts')
    process.kill(hung!, 'SIGSTOP')

    const after = await browser.ensure()

    expect(after.reused).toBe(false)
    expect(await isRunning(hung!)).toBe(false)
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(2)
  })

  it.each([
    [{ FAKE_CHROME: 'exit' }, /Chrome exited with code 1.*cannot start/s],
    [{ FAKE_CHROME: 'silent' }, /Chrome did not open its debugging port within 3000ms/],
    [{ FAKE_XVFB: 'exit' }, /Xvfb exited with code 1.*no screens found/s],
  ])('says why a start failed and leaves no process behind (%o)', async (env, reason) => {
    await expect(rig.browser(env).ensure()).rejects.toThrow(reason)

    const pids = [...(await rig.pidsOf('chrome.starts')), ...(await rig.pidsOf('xvfb.starts'))]
    expect(await Promise.all(pids.map(isRunning))).not.toContain(true)
  })

  it('tries again after a failed start', async () => {
    await expect(rig.browser({ FAKE_CHROME: 'exit' }).ensure()).rejects.toThrow()

    expect((await rig.browser().ensure()).reused).toBe(false)
  })

  it('stops the browser and its display, and says when there was none', async () => {
    const browser = rig.browser()
    expect(await browser.stop()).toEqual({ stopped: false })
    await browser.ensure()
    const pids = [...(await rig.pidsOf('chrome.starts')), ...(await rig.pidsOf('xvfb.starts'))]

    expect(await rig.browser().stop()).toEqual({ stopped: true })

    expect(await Promise.all(pids.map(isRunning))).toEqual([false, false])
    expect(await exists(join(rig.profile(), 'SingletonLock'))).toBe(false)
  })

  it('asks the browser to close itself, so it can write its cookies', async () => {
    const browser = rig.browser()
    await browser.ensure()

    await browser.stop()

    expect(await rig.linesOf('chrome.asked')).toEqual(['Browser.close'])
  })

  it('orders a stop after the start it arrives during', async () => {
    const browser = rig.browser()

    const [, stopped] = await Promise.all([browser.ensure(), browser.stop()])

    expect(stopped).toEqual({ stopped: true })
    const [chrome] = await rig.pidsOf('chrome.starts')
    expect(await isRunning(chrome!)).toBe(false)
  })
})
