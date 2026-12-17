import { describe, expect, test } from 'bun:test'

import type { MacClientFrame } from '@dltech/atlas-protocol/mac-link'

import { createMacMcpRunner, type MacMcpRunnerArgs } from '../runner'

const waitFor = async (predicate: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (predicate()) return
    await Bun.sleep(5)
  }
  throw new Error('timed out waiting for a frame')
}

const atlasBrowser = () => ({
  name: 'atlas-browser',
  transport: { kind: 'browser' as const, sessionId: 'ses_1' },
})

const harness = (overrides: Partial<MacMcpRunnerArgs> = {}) => {
  const frames: MacClientFrame[] = []
  const runner = createMacMcpRunner({
    emit: (frame) => frames.push(frame),
    spawn: (() => {
      throw new Error('a browser channel starts no child')
    }) as unknown as typeof Bun.spawn,
    path: async () => '/usr/bin',
    timers: {
      setInterval: (() => 0) as unknown as typeof setInterval,
      clearInterval: (() => undefined) as unknown as typeof clearInterval,
    },
    ...overrides,
  })
  return { runner, frames }
}

describe('the browser transport', () => {
  test('an open without a local browser fails promptly', async () => {
    const h = harness()
    h.runner.open({ channelId: 'b', server: atlasBrowser() })
    await waitFor(() => h.frames.length > 0)

    expect(h.frames).toHaveLength(1)
    expect(h.frames[0]).toMatchObject({ type: 'open-failed', channelId: 'b' })
    expect(h.frames[0]?.type === 'open-failed' && h.frames[0].reason).toContain(
      'cannot run browser actions',
    )
    h.runner.stop()
  })

  test('a browser channel reaches the desktop server and relays its answer', async () => {
    const calls: string[] = []
    const fakeFetch = (async (url: string) => {
      calls.push(url)
      const body = `${JSON.stringify({
        result: {
          ok: true,
          message: 'Open tabs: tab-1 a.example',
          tabId: 'tab-1',
          host: 'a.example',
        },
      })}\n`
      return new Response(body, { status: 200 })
    }) as unknown as typeof fetch
    const h = harness({
      fetch: fakeFetch,
      browser: { endpoint: 'http://127.0.0.1:9/browser-action', secret: 's' },
    })

    h.runner.open({ channelId: 'b', server: atlasBrowser() })
    await waitFor(() => h.frames.some((frame) => frame.type === 'opened'))
    h.runner.rpc({
      channelId: 'b',
      message: {
        jsonrpc: '2.0',
        id: 'c1',
        method: 'browser',
        params: { sessionId: 'ses_1', callId: 'c1', input: { action: 'tabs' } },
      },
    })
    await waitFor(() => h.frames.some((frame) => frame.type === 'rpc'))

    expect(calls).toEqual(['http://127.0.0.1:9/browser-action'])
    expect(h.frames.at(-1)).toMatchObject({
      type: 'rpc',
      channelId: 'b',
      message: { id: 'c1', result: { ok: true, tabId: 'tab-1', host: 'a.example' } },
    })
    h.runner.stop()
  })

  test('closing the browser channel reports closed once', async () => {
    const h = harness({ browser: { endpoint: 'http://127.0.0.1:9/browser-action', secret: 's' } })
    h.runner.open({ channelId: 'b', server: atlasBrowser() })
    await waitFor(() => h.frames.some((frame) => frame.type === 'opened'))

    h.runner.close({ channelId: 'b' })
    await waitFor(() => h.frames.some((frame) => frame.type === 'closed'))
    expect(h.frames.at(-1)).toEqual({
      type: 'closed',
      channelId: 'b',
      reason: 'closed by the host',
    })
    h.runner.stop()
  })
})
