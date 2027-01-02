import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  browserInputSchema,
  EBrowserAction,
  type BrowserInput,
} from '@dltech/atlas-protocol/mac-link'

import { SandboxBrowser } from '../control/sandbox-browser'
import { browsersAndDisplaysOf } from './daemon-harness'
import { chromeInstalled, realPodBrowser } from './real-chrome-rig'
import { startSite, type Site } from './sandbox-site'

const uploaded = (name: string, text: string) => ({
  name,
  mimeType: 'text/plain',
  base64: Buffer.from(text).toString('base64'),
})

describe.skipIf(!chromeInstalled)('browser actions in the sandbox Chrome', () => {
  let dir = ''
  let site: Site
  let sandbox: SandboxBrowser

  const start = (): SandboxBrowser =>
    new SandboxBrowser({ pod: realPodBrowser(dir), dir, connectTimeoutMs: 5_000 })

  const send = (
    input: BrowserInput,
    extra: { sessionId?: string; signal?: AbortSignal; files?: ReturnType<typeof uploaded>[] } = {},
  ) =>
    sandbox.act({
      sessionId: extra.sessionId ?? 'session',
      input,
      files: extra.files,
      signal: extra.signal ?? new AbortController().signal,
    })

  const act = (input: Record<string, unknown>, extra?: Parameters<typeof send>[1]) =>
    send(browserInputSchema.parse(input), extra)

  const opened = async (path: string): Promise<string> => {
    const result = await act({ action: 'open', url: site.url(path) })
    expect(result.ok).toBe(true)
    return result.tabId!
  }

  const valueOf = async (tabId: string, script: string): Promise<string> =>
    (await act({ action: 'eval', tabId, script })).message

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'atlas-sandbox-browser-'))
    site = startSite()
    sandbox = start()
  })

  afterAll(async () => {
    await sandbox.close()
    await realPodBrowser(dir).stop()
    await site.stop()
    await rm(dir, { recursive: true, force: true })
  })

  it('opens a local page as a tab of its own session', async () => {
    const result = await act({ action: 'open', url: site.url('/') })
    expect(result.tabId).toMatch(/^sbx-[0-9a-f]{6}$/)
    expect(result.host).toBe('127.0.0.1')
    expect(result.message).toContain('Now on Fixture')

    const mine = await act({ action: 'tabs' })
    const others = await act({ action: 'tabs' }, { sessionId: 'another' })
    expect(mine.message).toBe(`Open tabs: ${result.tabId} 127.0.0.1`)
    expect(others.message).toBe('')
    const stolen = await act({ action: 'snapshot', tabId: result.tabId }, { sessionId: 'another' })
    expect(stolen).toEqual({
      ok: false,
      message: 'That browser tab is not open. No sandbox tab is open.',
    })
  }, 30_000)

  it('clicks, fills, selects, presses, picks from a custom dropdown, drags and scrolls', async () => {
    const tabId = await opened('/')

    await act({ action: 'click', tabId, role: 'button', name: 'Count' })
    await act({ action: 'fill', tabId, role: 'textbox', name: 'Email', text: 'a@b.test' })
    await act({ action: 'press', tabId, key: 'Meta+a' })
    await act({ action: 'type', tabId, text: 'c@d.test' })
    await act({ action: 'select', tabId, role: 'combobox', name: 'Country', text: 'Canada' })
    await act({ action: 'click', tabId, role: 'button', name: 'Plan' })
    await act({ action: 'click', tabId, role: 'option', name: 'Team' })
    await act({ action: 'drag', tabId, role: 'button', name: 'Card', toX: 460, toY: 30 })
    await act({ action: 'scroll', tabId, deltaY: 300 })

    expect(await valueOf(tabId, 'JSON.stringify(window.state)')).toBe(
      'Eval returned: "{\\"count\\":1,\\"email\\":\\"c@d.test\\",\\"country\\":\\"ca\\",\\"plan\\":\\"Team\\",\\"dropped\\":\\"card\\"}"',
    )
    expect(await valueOf(tabId, 'window.scrollY')).toBe('Eval returned: 300')
  }, 30_000)

  it('reports console errors, answers dialogs and reaches into a cross-origin frame', async () => {
    const tabId = await opened('/')

    const failed = await act({ action: 'click', tabId, role: 'button', name: 'Break' })
    const asked = await act({ action: 'click', tabId, role: 'button', name: 'Ask' })
    const answered = await act({ action: 'dialog', tabId, accept: true })
    await act({ action: 'click', tabId, role: 'button', name: 'Inside the frame' })
    const frame = await act({ action: 'snapshot', tabId })

    expect(failed.message).toContain('Console errors:\n- [error] broken on purpose')
    expect(asked.message).toBe('A confirm dialog is open: "Proceed?". Answer it with dialog.')
    expect(answered.message).toBe('Accepted the confirm dialog.')
    expect(frame.message).toContain('Frame clicked')
  }, 30_000)

  it('uploads bytes the jailed Chrome can read and downloads to a path the agent can read', async () => {
    const tabId = await opened('/')

    const upload = await act(
      { action: 'upload', tabId, role: 'button', name: 'Document', paths: ['notes.txt'] },
      { files: [uploaded('notes.txt', 'from the agent')] },
    )
    expect(upload.message).toContain('Uploaded notes.txt')
    expect(await valueOf(tabId, "document.querySelector('[type=file]').files[0].text()")).toBe(
      'Eval returned: "from the agent"',
    )

    const download = await act({ action: 'click', tabId, role: 'link', name: 'Report' })
    const path = /report\.csv to (\S+)/.exec(download.message)?.[1]
    expect(path).toBeDefined()
    await Bun.sleep(100)
    expect(await readFile(path!, 'utf8')).toBe('a,b\n1,2\n')
  }, 30_000)

  it('follows a popup, runs a batch with a wait and takes a screenshot', async () => {
    const tabId = await opened('/')

    const popped = await act({ action: 'click', tabId, role: 'link', name: 'Open next' })
    const popup = /new tab: (sbx-[0-9a-f]{6})/.exec(popped.message)![1]!
    const next = await act({
      action: 'batch',
      tabId: popup,
      steps: [
        { action: 'wait', text: 'You arrived' },
        { action: 'eval', script: 'document.title' },
      ],
    })
    const shot = await act({ action: 'screenshot', tabId: popup })

    expect(next.message).toContain('2. Eval returned: "Next"')
    expect(Buffer.from(shot.jpeg!, 'base64').subarray(0, 2).toString('hex')).toBe('ffd8')
    expect((await act({ action: 'close', tabId: popup })).ok).toBe(true)
    expect((await act({ action: 'tabs' })).message).not.toContain(popup)
  }, 30_000)

  it('stops a wait when the call is cancelled', async () => {
    const tabId = await opened('/')
    const abort = new AbortController()
    setTimeout(() => abort.abort(), 300)
    const started = performance.now()

    const result = await act(
      { action: 'wait', tabId, text: 'never here', timeoutMs: 30_000 },
      { signal: abort.signal },
    )

    expect(result).toEqual({ ok: false, message: 'The browser action was cancelled' })
    expect(performance.now() - started).toBeLessThan(3_000)
  }, 30_000)

  it('closes the tab of an open that is cancelled before the page answers', async () => {
    const before = (await act({ action: 'tabs' })).message
    const abort = new AbortController()
    setTimeout(() => abort.abort(), 500)

    const result = await act({ action: 'open', url: site.url('/hang') }, { signal: abort.signal })

    expect(result).toEqual({ ok: false, message: 'The browser action was cancelled' })
    expect((await act({ action: 'tabs' })).message).toBe(before)
  }, 30_000)

  it('says why a server that is not listening did not load', async () => {
    const closed = Bun.serve({ port: 0, fetch: () => new Response() })
    const url = `http://127.0.0.1:${closed.port}/`
    await closed.stop(true)

    const result = await act({ action: 'open', url })

    expect(result.ok).toBe(true)
    expect(result.message).toContain('The page could not be loaded: net::ERR_CONNECTION_REFUSED')
  }, 30_000)

  it('refuses a page that is not http and refuses to copy sign-ins', async () => {
    const file = await send({ action: EBrowserAction.Open, url: 'file:///etc/passwd' })
    const signIns = await act({ action: 'copySignIns', sites: ['example.com'], path: 'x' })

    expect(file).toEqual({ ok: false, message: 'Atlas can only open an http or https page' })
    expect(signIns).toEqual({ ok: false, message: 'Sign-ins can only be copied on the Mac' })
  })

  it('keeps the tab ids over a daemon restart and drops them with the browser', async () => {
    const tabId = await opened('/next')
    await sandbox.close()
    sandbox = start()

    expect((await act({ action: 'snapshot', tabId })).message).toContain('You arrived')

    for (const entry of (await browsersAndDisplaysOf(dir)).browsers) {
      process.kill(entry.pid, 'SIGKILL')
    }
    await Bun.sleep(200)
    const restarted = {
      ok: false,
      message:
        'The sandbox browser restarted, so that tab is gone. Use open with a url to open a new one.',
    }
    expect(await act({ action: 'snapshot', tabId })).toEqual(restarted)
    expect((await act({ action: 'tabs' })).message).toBe('')

    const again = await opened('/next')
    expect(await act({ action: 'snapshot', tabId })).toEqual(restarted)
    expect((await act({ action: 'tabs' })).message).toBe(`Open tabs: ${again} 127.0.0.1`)
  }, 60_000)
})
