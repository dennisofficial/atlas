import { afterEach, describe, expect, it } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { BrowserActed } from '@dltech/atlas-protocol'
import { browserInputSchema } from '@dltech/atlas-protocol/mac-link'

import { SandboxBrowser } from '../control/sandbox-browser'
import { browserKeyOf } from '../control/tabs'
import { FAKE_TARGET, never, REFUSE, startFakeCdp, type FakeRespond } from './fake-cdp'

const TAB = 'sbx-abc123'
const SESSION = 'session'
const CONNECT_MS = 300
const GRACE_MS = 100
const CANCELLED = { ok: false, message: 'The browser action was cancelled' }

describe('the session queue of the sandbox browser', () => {
  const cleanups: (() => Promise<void>)[] = []

  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
  })

  const start = async (args: { respond: FakeRespond; queueWaitMs?: number }) => {
    const cdp = startFakeCdp(args.respond)
    const dir = await mkdtemp(join(tmpdir(), 'atlas-queue-'))
    const tabs = [{ id: TAB, sessionId: SESSION, targetId: FAKE_TARGET }]
    await writeFile(
      join(dir, 'tabs.json'),
      JSON.stringify({ browser: browserKeyOf(cdp.url), tabs }),
    )
    const sandbox = new SandboxBrowser({
      pod: {
        running: async () => cdp.url,
        ensure: async () => ({ cdpUrl: cdp.url, reused: true, filesDir: dir }),
      },
      dir,
      connectTimeoutMs: CONNECT_MS,
      cleanupGraceMs: GRACE_MS,
      queueWaitMs: args.queueWaitMs,
    })
    cleanups.push(
      async () => rm(dir, { recursive: true, force: true }),
      async () => cdp.stop(),
      async () => sandbox.close(),
    )

    const act = (input: Record<string, unknown>, signal?: AbortSignal): Promise<BrowserActed> =>
      sandbox.act({
        sessionId: SESSION,
        input: browserInputSchema.parse(input),
        signal: signal ?? new AbortController().signal,
      })

    return { cdp, act, read: () => act({ action: 'console', tabId: TAB }) }
  }

  const firstOnly = (method: string): FakeRespond => {
    let seen = false
    return (call) => {
      if (call.method !== method || seen) return undefined
      seen = true
      return never()
    }
  }

  const cancelAfter = (ms: number): AbortSignal => {
    const abort = new AbortController()
    setTimeout(() => abort.abort(), ms)
    return abort.signal
  }

  it('gives up on a setup that the browser never answers and connects again', async () => {
    const { read, cdp } = await start({ respond: firstOnly('Browser.setDownloadBehavior') })

    const first = await read()
    const second = await read()

    expect(first.ok).toBe(false)
    expect(first.message).toStartWith('The sandbox browser:')
    expect(second.ok).toBe(true)
    expect(cdp.sent('Browser.setDownloadBehavior')).toBe(2)
  }, 5_000)

  it('attaches to a tab again after the browser refused once', async () => {
    let refused = false
    const { read } = await start({
      respond: (call) => {
        if (call.method !== 'Target.attachToTarget' || refused) return undefined
        refused = true
        return REFUSE
      },
    })

    const first = await read()
    const second = await read()

    expect(first.ok).toBe(false)
    expect(second.ok).toBe(true)
  }, 5_000)

  it('stops waiting for a tab that never attaches', async () => {
    const { read } = await start({ respond: firstOnly('Target.attachToTarget') })

    const first = await read()
    const second = await read()

    expect(first.ok).toBe(false)
    expect(second.ok).toBe(true)
  }, 5_000)

  it('frees the queue when a cancelled action never gets its answer', async () => {
    const { act, read } = await start({ respond: firstOnly('Target.activateTarget') })

    const stuck = await act({ action: 'console', tabId: TAB }, cancelAfter(50))
    const next = await read()

    expect(stuck).toEqual(CANCELLED)
    expect(next.ok).toBe(true)
  }, 5_000)

  it('answers a cancelled tab list that the browser never answers', async () => {
    const { act } = await start({ respond: firstOnly('Browser.setDownloadBehavior') })

    const listed = await act({ action: 'tabs' }, cancelAfter(20))

    expect(listed).toEqual(CANCELLED)
  }, 5_000)

  it('says an action waited too long and did not run, and keeps the order', async () => {
    const { act, read, cdp } = await start({
      respond: firstOnly('Target.activateTarget'),
      queueWaitMs: 100,
    })
    const abort = new AbortController()
    const stuck = act({ action: 'console', tabId: TAB }, abort.signal)

    const waiting = await read()

    expect(waiting).toEqual({
      ok: false,
      message:
        'Another browser action of this session was still running, so this one did not run. Try it again.',
    })
    expect(cdp.sent('Target.activateTarget')).toBe(1)
    abort.abort()
    expect(await stuck).toEqual(CANCELLED)
    expect((await read()).ok).toBe(true)
  }, 5_000)

  it('answers a cancelled action that is still queued without running it', async () => {
    const { act, cdp } = await start({ respond: firstOnly('Target.activateTarget') })
    const abort = new AbortController()
    const stuck = act({ action: 'console', tabId: TAB }, abort.signal)

    const queued = await act({ action: 'console', tabId: TAB }, cancelAfter(50))

    expect(queued).toEqual(CANCELLED)
    expect(cdp.sent('Target.activateTarget')).toBe(1)
    abort.abort()
    await stuck
  }, 5_000)

  it('does not navigate a tab whose open was cancelled while the browser prepared it', async () => {
    let release = (): void => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const { act, cdp } = await start({
      respond: (call) => (call.method === 'Page.enable' ? held : undefined),
    })
    const abort = new AbortController()
    const opening = act({ action: 'open', url: 'http://site.test/next' }, abort.signal)
    setTimeout(() => abort.abort(), 40)
    setTimeout(release, 80)

    expect(await opening).toEqual(CANCELLED)
    await Bun.sleep(50)
    expect(cdp.sent('Page.navigate')).toBe(0)
    expect(cdp.sent('Target.closeTarget')).toBe(1)
  }, 5_000)
})
