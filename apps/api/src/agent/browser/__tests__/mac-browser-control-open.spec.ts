import { describe, expect, it } from 'bun:test'
import { EBrowserAction, type BrowserActivity } from '@dltech/atlas-protocol/mac-link'

import { macBrowserControlOf } from '../mac-browser-control'
import { FakeChannel, macLinkOf, runArgs } from './mac-browser-control.fixture'

describe('opening a tab through the Mac browser control', () => {
  it('takes the first start of an open, because the new tab id is not known yet', async () => {
    const activity: BrowserActivity = { tabId: 'tab-9', host: 'example.com' }
    const started: BrowserActivity[] = []
    const channel = new FakeChannel((message) => {
      channel.deliver({
        jsonrpc: '2.0',
        method: 'browser.started',
        params: { ...activity, host: 'first.example' },
      })
      channel.deliver({ jsonrpc: '2.0', method: 'browser.started', params: activity })
      channel.deliver({
        jsonrpc: '2.0',
        id: message.id,
        result: { ok: true, message: 'Opened', ...activity },
      })
    })
    const actor = macBrowserControlOf({ macLink: macLinkOf({ channel }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    await actor.run({
      ...runArgs(),
      input: { action: EBrowserAction.Open, url: 'https://example.com/' },
      onStarted: (seen) => started.push(seen),
    })

    expect(started).toEqual([{ ...activity, host: 'first.example' }])
  })
})
