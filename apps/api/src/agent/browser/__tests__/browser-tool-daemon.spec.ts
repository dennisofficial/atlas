import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { toThreadId, type ToolOutcome } from '@dltech/atlas-core'
import {
  BROWSER_SPEC_DAEMON,
  BROWSER_SPEC_ENV,
  chromeInstalled,
  chromium,
  realPodBrowser,
  startSite,
  type BrowserSpec,
  type Site,
} from '@dltech/atlas-daemon/testing/browser'
import { daemonTestEnv, daemonTestToken, spawnDaemon } from '@dltech/atlas-daemon/testing'
import { RemoteCalls, systemTimers, webSocketConnector } from '@dltech/atlas-host'
import { browserInputSchema } from '@dltech/atlas-protocol/mac-link'
import { files } from '@dltech/atlas-tools/__tests__/support'

import { BrowserTool } from '../browser-tool'
import { macBrowserControlOf } from '../mac-browser-control'
import { placedBrowserOf, SANDBOX_FALLBACK_NOTICE } from '../placed-browser'
import { sandboxBrowserOf } from '../sandbox-browser-actor'
import { macLinkOf } from './mac-browser-control.fixture'

describe.skipIf(!chromeInstalled)('the browser tool on a real daemon, with no Mac', () => {
  let dir = ''
  let home = ''
  let site: Site
  let daemon: Awaited<ReturnType<typeof spawnDaemon>>
  let calls: RemoteCalls
  let tool: BrowserTool
  let sequence = 0

  const use = (input: Record<string, unknown>): Promise<ToolOutcome> => {
    sequence += 1
    return tool.invoke({
      input: browserInputSchema.parse(input),
      signal: new AbortController().signal,
      idempotencyKey: `run-1:call-${sequence}`,
      projectDirectory: '/workspace',
      threadId: toThreadId('thread-1'),
    })
  }

  const text = async (input: Record<string, unknown>): Promise<string> => {
    const outcome = await use(input)
    if (!outcome.ok) throw new Error('parked' in outcome ? 'parked' : outcome.reason)
    return outcome.modelText
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'atlas-tool-browser-'))
    home = await mkdtemp(join(tmpdir(), 'atlas-tool-home-'))
    site = startSite()
    const spec: BrowserSpec = {
      dir,
      chromium: chromium!,
      xvfb: Bun.which('Xvfb')!,
      real: true,
    }
    daemon = await spawnDaemon({
      entry: BROWSER_SPEC_DAEMON,
      env: { ...daemonTestEnv(home), [BROWSER_SPEC_ENV]: JSON.stringify(spec) },
    })
    calls = new RemoteCalls({
      sessionId: 'session-1',
      token: daemonTestToken(),
      connector: async () => webSocketConnector({ url: `ws://127.0.0.1:${daemon.port}` }),
      timers: systemTimers,
      onFenced: () => undefined,
    })
    calls.open({ epoch: 1 })
    await calls.ready()
    const mac = macBrowserControlOf({ macLink: macLinkOf({ online: false }) })
    tool = new BrowserTool({
      actor: placedBrowserOf({
        mac: mac.of({ sessionId: 'session-1', userId: 'user-1' }),
        sandbox: sandboxBrowserOf({ calls, sessionId: 'session-1' }),
      }),
      files,
    })
  }, 30_000)

  afterAll(async () => {
    calls?.close()
    daemon?.child.kill('SIGKILL')
    await daemon?.child.exited
    await realPodBrowser(dir).stop()
    await site?.stop()
    await rm(dir, { recursive: true, force: true })
    await rm(home, { recursive: true, force: true })
  })

  it('opens a local page, acts on it, reads it and lists it as a sandbox tab', async () => {
    const opened = await use({ action: 'open', url: site.url('/') })
    if (!opened.ok) throw new Error('the open failed')
    const output = opened.output as { tabId: string; place: string }
    expect(output.place).toBe('sandbox')
    expect(output.tabId).toMatch(/^sbx-[0-9a-f]{6}$/)
    expect(opened.modelText).toContain(`Opened ${output.tabId} in the sandbox browser.`)
    expect(opened.modelText).not.toContain(SANDBOX_FALLBACK_NOTICE)
    const { tabId } = output

    await text({ action: 'click', tabId, role: 'button', name: 'Count' })
    expect(await text({ action: 'eval', tabId, script: 'window.state.count' })).toContain(
      'Eval returned: 1',
    )

    const shot = await use({ action: 'screenshot', tabId })
    if (!shot.ok) throw new Error('the screenshot failed')
    expect(shot.modelParts?.map((part) => part.type)).toEqual(['text', 'image'])

    const tabs = await text({ action: 'tabs' })
    expect(tabs).toContain('On the Mac: the Mac is not available')
    expect(tabs).toContain(`In the sandbox: Open tabs: ${tabId} 127.0.0.1`)
  }, 60_000)

  it('falls back to the sandbox for a public address, and says it is signed out', async () => {
    const opened = await text({ action: 'open', url: 'https://atlas.invalid/' })

    expect(opened).toContain('in the sandbox browser.')
    expect(opened).toContain(SANDBOX_FALLBACK_NOTICE)
  }, 60_000)
})
