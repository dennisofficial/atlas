import { describe, expect, it } from 'bun:test'
import {
  EBrowserAction,
  type BrowserActivity,
  type BrowserResult,
} from '@dltech/atlas-protocol/mac-link'

import type { MacOpenArgs } from '../../mac-link/port'
import {
  BROWSER_CLOSED_MESSAGE,
  BROWSER_INTERRUPTED_MESSAGE,
  BROWSER_METHOD,
  BROWSER_OFFLINE_MESSAGE,
  BROWSER_SERVER_NAME,
  BROWSER_TIMEOUT_MESSAGE,
  BROWSER_UNREADABLE_MESSAGE,
  macBrowserControlOf,
} from '../mac-browser-control'
import { FakeChannel, macLinkOf, runArgs, settle } from './mac-browser-control.fixture'

describe('the Mac browser control', () => {
  it('fails at once when the Mac is offline', async () => {
    const opened: MacOpenArgs[] = []
    const actor = macBrowserControlOf({
      macLink: macLinkOf({ online: false, opened }),
    }).of({ sessionId: 'session-1', userId: 'user-1' })

    const result = await actor.run(runArgs())

    expect(result).toEqual({ ok: false, message: BROWSER_OFFLINE_MESSAGE, unreached: true })
    expect(opened).toHaveLength(0)
  })

  it('carries the sign-ins of an apply to the Mac', async () => {
    const signIns = {
      version: 1 as const,
      copiedAt: '2027-01-01T00:00:00.000Z',
      profileId: 'default',
      sites: ['stripe.com'],
      cookies: [],
    }
    const channel = new FakeChannel((message) =>
      channel.deliver({ jsonrpc: '2.0', id: message.id, result: { ok: true, message: 'ok' } }),
    )
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    await actor.run({
      ...runArgs(),
      input: { action: EBrowserAction.ApplySignIns, path: '/tmp/signins.json' },
      signIns,
    })

    expect(channel.sent[0]?.params).toMatchObject({ signIns })
  })

  it('opens the internal browser transport bound to the trusted session', async () => {
    const opened: MacOpenArgs[] = []
    const channel = new FakeChannel((message) =>
      channel.deliver({
        jsonrpc: '2.0',
        id: message.id,
        result: { ok: true, message: 'Listed the tabs' } satisfies BrowserResult,
      }),
    )
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel, opened }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    await actor.run(runArgs())

    expect(opened).toHaveLength(1)
    expect(opened[0]?.userId).toBe('user-1')
    expect(opened[0]?.server).toEqual({
      name: BROWSER_SERVER_NAME,
      transport: { kind: 'browser', sessionId: 'session-1' },
    })
  })

  it('sends one JSON-RPC request and returns the Mac result', async () => {
    const channel = new FakeChannel((message) =>
      channel.deliver({
        jsonrpc: '2.0',
        id: message.id,
        result: { ok: true, message: 'Listed the tabs', tabId: 'tab-1', host: 'example.com' },
      }),
    )
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    const result = await actor.run(runArgs())

    expect(channel.sent).toEqual([
      {
        jsonrpc: '2.0',
        id: 'call-1',
        method: BROWSER_METHOD,
        params: {
          sessionId: 'session-1',
          callId: 'call-1',
          input: { action: EBrowserAction.Tabs },
        },
      },
    ])
    expect(result).toEqual({
      ok: true,
      message: 'Listed the tabs',
      tabId: 'tab-1',
      host: 'example.com',
    })
    expect(channel.closed).toBe(true)
  })

  it('sends uploaded file bytes with the request', async () => {
    const channel = new FakeChannel((message) =>
      channel.deliver({
        jsonrpc: '2.0',
        id: message.id,
        result: { ok: true, message: 'Uploaded report.pdf' },
      }),
    )
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    await actor.run({
      ...runArgs(),
      input: { action: EBrowserAction.Upload, tabId: 'tab-1', ref: 'e4', paths: ['report.pdf'] },
      files: [{ name: 'report.pdf', mimeType: 'application/pdf', base64: 'AQID' }],
    })

    expect(channel.sent[0]?.params).toEqual({
      sessionId: 'session-1',
      callId: 'call-1',
      input: { action: EBrowserAction.Upload, tabId: 'tab-1', ref: 'e4', paths: ['report.pdf'] },
      files: [{ name: 'report.pdf', mimeType: 'application/pdf', base64: 'AQID' }],
    })
  })

  it('reports the activity once the Mac executor starts', async () => {
    const activity: BrowserActivity = { tabId: 'tab-1', host: 'example.com' }
    const started: BrowserActivity[] = []
    const channel = new FakeChannel((message) => {
      channel.deliver({
        jsonrpc: '2.0',
        method: 'browser.started',
        params: { ...activity, tabId: 'other' },
      })
      channel.deliver({ jsonrpc: '2.0', method: 'browser.started', params: activity })
      channel.deliver({ jsonrpc: '2.0', method: 'browser.started', params: activity })
      channel.deliver({
        jsonrpc: '2.0',
        id: message.id,
        result: { ok: true, message: 'Navigated' },
      })
    })
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    await actor.run({
      ...runArgs(),
      input: { action: EBrowserAction.Inspect, tabId: activity.tabId },
      onStarted: (seen) => started.push(seen),
    })

    expect(started).toEqual([activity])
  })

  it('ignores a reply addressed to another call', async () => {
    const channel = new FakeChannel((message) => {
      channel.deliver({ jsonrpc: '2.0', id: 'other', result: { ok: false, message: 'not yours' } })
      channel.deliver({ jsonrpc: '2.0', id: message.id, result: { ok: true, message: 'Done' } })
    })
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    expect(await actor.run(runArgs())).toEqual({ ok: true, message: 'Done' })
  })

  it('fails when the channel closes before the reply', async () => {
    const channel = new FakeChannel()
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    const pending = actor.run(runArgs())
    await settle()
    channel.endFromMac('pane lost')

    expect(await pending).toEqual({ ok: false, message: BROWSER_CLOSED_MESSAGE })
  })

  it('fails and closes the channel when the turn is interrupted', async () => {
    const channel = new FakeChannel()
    const controller = new AbortController()
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    const pending = actor.run({ ...runArgs(), signal: controller.signal })
    await settle()
    controller.abort()

    expect(await pending).toEqual({ ok: false, message: BROWSER_INTERRUPTED_MESSAGE })
    expect(channel.closed).toBe(true)
  })

  it('does not open the pane when the signal is already aborted', async () => {
    const opened: MacOpenArgs[] = []
    const controller = new AbortController()
    controller.abort()
    const actor = macBrowserControlOf({ macLink: macLinkOf({ opened }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    const result = await actor.run({ ...runArgs(), signal: controller.signal })

    expect(result).toEqual({ ok: false, message: BROWSER_INTERRUPTED_MESSAGE })
    expect(opened).toHaveLength(0)
  })

  it('times out and closes the channel when the pane never answers', async () => {
    const channel = new FakeChannel()
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel }), timeoutMs: 5 }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    expect(await actor.run(runArgs())).toEqual({ ok: false, message: BROWSER_TIMEOUT_MESSAGE })
    expect(channel.closed).toBe(true)
  })

  it('fails when the reply is not a browser result', async () => {
    const channel = new FakeChannel((message) =>
      channel.deliver({ jsonrpc: '2.0', id: message.id, result: { unexpected: true } }),
    )
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    expect(await actor.run(runArgs())).toEqual({ ok: false, message: BROWSER_UNREADABLE_MESSAGE })
  })

  it('fails without the pane when the Mac cannot open the browser server', async () => {
    const actor = macBrowserControlOf({ macLink: macLinkOf({}) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    const result = await actor.run(runArgs())

    expect(result.ok).toBe(false)
    expect(result.message).toContain('could not open the Browser pane')
  })
})
