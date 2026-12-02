import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { reloadNativeTabs } from '../reload-native-tabs'

type Sent = { id?: string; kind: string }

const sent: Sent[] = []
const calls: string[] = []
const originalFetch = globalThis.fetch

const tick = () => new Promise<void>((done) => setTimeout(done, 0))

const withBridge = (bridge: object): void => {
  Reflect.set(globalThis, 'atlasDesktop', bridge)
}

const sending = (request: Sent): Promise<boolean> => {
  sent.push(request)
  return Promise.resolve(true)
}

beforeEach(() => {
  sent.length = 0
  calls.length = 0
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input))
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }) as typeof fetch
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'atlasDesktop')
  globalThis.fetch = originalFetch
})

describe('reloading native tabs', () => {
  it('reloads each named tab once through the trusted bridge', async () => {
    withBridge({ onPaneEvent: () => undefined, sendPaneCommand: sending })
    reloadNativeTabs({ threadId: 'ses_1', tabIds: ['tab-1', 'tab-1', 'tab-2'] })
    await tick()
    expect(sent).toEqual([
      { kind: 'reload', id: 'pane:ses_1:tab-1' },
      { kind: 'reload', id: 'pane:ses_1:tab-2' },
    ])
    expect(calls).toEqual([])
  })

  it('does nothing on a surface without the native event capability', async () => {
    withBridge({ sendPaneCommand: sending })
    reloadNativeTabs({ threadId: 'ses_1', tabIds: ['tab-1'] })
    await tick()
    expect(sent).toEqual([])
    expect(calls).toEqual([])
  })

  it('does nothing on the web without a native bridge', async () => {
    reloadNativeTabs({ threadId: 'ses_1', tabIds: ['tab-1'] })
    await tick()
    expect(sent).toEqual([])
    expect(calls).toEqual([])
  })
})
