import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { startBrowserDaemon } from './daemon-harness'
import { chromeInstalled, chromium, realPodBrowser } from './real-chrome-rig'
import { startSite, type Site } from './sandbox-site'

describe.skipIf(!chromeInstalled)('browser.act on a daemon process', () => {
  let dir = ''
  let home = ''
  let site: Site

  const daemon = (options: { actDeadlineMs?: number } = {}) =>
    startBrowserDaemon(
      { dir, chromium: chromium!, xvfb: Bun.which('Xvfb')!, real: true, ...options },
      home,
    )

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'atlas-act-browser-'))
    home = await mkdtemp(join(tmpdir(), 'atlas-act-home-'))
    site = startSite()
  })

  afterAll(async () => {
    await realPodBrowser(dir).stop()
    await site.stop()
    await rm(dir, { recursive: true, force: true })
    await rm(home, { recursive: true, force: true })
  })

  it('never clicks twice for one key, across a daemon that was killed', async () => {
    const first = await daemon()
    const opened = await first.act({
      key: 'open',
      input: { action: 'open', url: site.url('/') },
    })
    const tabId = opened.tabId!
    const click = { action: 'click', tabId, role: 'button', name: 'Count' }
    const clicked = await first.act({ key: 'click', input: click })
    expect(await first.act({ key: 'click', input: click })).toEqual(clicked)
    await first.kill()

    const second = await daemon()
    const replayed = await second.act({ key: 'click', input: click })
    const count = await second.act({
      key: 'count',
      input: { action: 'eval', tabId, script: 'window.state.count' },
    })
    await second.kill()

    expect(replayed).toEqual(clicked)
    expect(count.message).toBe('Eval returned: 1')
  }, 60_000)

  it('runs the next action after the host disappeared during one that never ends', async () => {
    const running = await daemon({ actDeadlineMs: 4_000 })
    const opened = await running.act({
      key: 'open-stuck',
      input: { action: 'open', url: site.url('/') },
    })
    const tabId = opened.tabId!
    running.send({
      key: 'stuck',
      input: { action: 'eval', tabId, script: 'new Promise(() => {})' },
    })
    await Bun.sleep(300)
    await running.reconnect()

    const next = await running.act({
      key: 'after',
      input: { action: 'eval', tabId, script: '1 + 1' },
    })
    await running.kill()

    expect(next.message).toBe('Eval returned: 2')
  }, 60_000)

  it('never lets a ref from before a daemon restart reach another element', async () => {
    const refOfCount = (message: string): string => {
      const line = message.split('\n').find((candidate) => candidate.includes('button "Count"'))
      const ref = /\be\d+\b/.exec(line ?? '')?.[0]
      if (ref === undefined) throw new Error(`no ref for the Count button in: ${message}`)
      return ref
    }

    const first = await daemon()
    const opened = await first.act({
      key: 'open-refs',
      input: { action: 'open', url: site.url('/') },
    })
    const tabId = opened.tabId!
    const before = await first.act({ key: 'before', input: { action: 'snapshot', tabId } })
    const oldRef = refOfCount(before.message)
    await first.kill()

    const second = await daemon()
    const script =
      "document.body.insertAdjacentHTML('afterbegin', '<button onclick=\"state.intruder = true\">Intruder</button>')"
    await second.act({ key: 'intrude', input: { action: 'eval', tabId, script } })
    const after = await second.act({ key: 'again', input: { action: 'snapshot', tabId } })
    const clicked = await second.act({
      key: 'old-ref',
      input: { action: 'click', tabId, ref: oldRef },
    })
    const state = await second.act({
      key: 'state',
      input: { action: 'eval', tabId, script: 'JSON.stringify(window.state)' },
    })
    await second.kill()

    expect(refOfCount(after.message)).not.toBe(oldRef)
    expect(clicked).toMatchObject({
      ok: false,
      message: `Ref ${oldRef} is no longer on the page. Take a new snapshot.`,
    })
    expect(state.message).toBe('Eval returned: "{}"')
  }, 60_000)
})
