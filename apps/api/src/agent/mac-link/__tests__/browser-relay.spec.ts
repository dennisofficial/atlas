import { expect, test } from 'bun:test'
import {
  EBrowserAction,
  type BrowserActivity,
  type MacHostFrame,
} from '@dltech/atlas-protocol/mac-link'

import { BROWSER_CLOSED_MESSAGE, macBrowserControlOf } from '../../browser/mac-browser-control'
import { MacLinkRegistry } from '../registry'
import { createMacLinkRelay } from '../relay'
import { fakeRedisHub } from './fake-redis-hub.fixture'

function pairOf() {
  const hub = fakeRedisHub()
  const instance = (instanceId: string) => {
    const relay = createMacLinkRelay({
      url: 'redis://unused',
      instanceId,
      clients: { publisher: hub.client(), subscriber: hub.client() },
    })
    return new MacLinkRegistry({ relay, instanceId })
  }
  return { agent: instance('agent'), desktop: instance('desktop') }
}

const userId = 'operator'
const deviceId = 'mac'
const sessionId = 'session'
const callId = 'one-click'
const input = { action: EBrowserAction.Click, tabId: 't1', x: 20, y: 30 }
const activity = { tabId: input.tabId, host: 'example.com' }

async function connectedPair() {
  const { agent, desktop } = pairOf()
  const frames: MacHostFrame[] = []
  const socket = {
    send: (frame: MacHostFrame) => {
      frames.push(frame)
      if (frame.type === 'open')
        void desktop.handleSocketFrame({
          userId,
          deviceId,
          frame: { type: 'opened', channelId: frame.channelId },
        })
    },
    close: () => undefined,
  }
  await desktop.attach({ userId, deviceId, socket })
  const actor = macBrowserControlOf({ macLink: agent, timeoutMs: 500 }).of({ userId, sessionId })
  const started: BrowserActivity[] = []
  const result = actor.run({
    callId,
    input,
    signal: new AbortController().signal,
    onStarted: (event) => started.push(event),
  })
  await Bun.sleep(5)
  const open = frames.find((frame) => frame.type === 'open')
  if (!open) throw new Error('Mac did not open the channel')
  return { frames, started, result, desktop, socket, channelId: open.channelId }
}

test('concurrent calls for one operator share one relay subscription and deliver progress once', async () => {
  const { agent, desktop } = pairOf()
  const sends: string[] = []
  const socket = {
    send: (frame: MacHostFrame) => {
      if (frame.type !== 'open') return
      sends.push(frame.channelId)
      void desktop.handleSocketFrame({
        userId,
        deviceId,
        frame: { type: 'opened', channelId: frame.channelId },
      })
    },
    close: () => undefined,
  }
  await desktop.attach({ userId, deviceId, socket })
  const open = () =>
    agent.open({
      userId,
      waitMs: 0,
      server: { name: 'atlas-browser', transport: { kind: 'browser', sessionId } },
    })
  const channels = await Promise.all([open(), open()])
  const delivered: string[] = []
  for (const channel of channels) channel.onMessage(() => delivered.push('start'))
  for (const channelId of sends)
    await desktop.handleSocketFrame({
      userId,
      deviceId,
      frame: {
        type: 'rpc',
        channelId,
        message: { method: 'browser.started', params: activity },
      },
    })
  await Bun.sleep(5)
  for (const channel of channels) channel.close()
  expect(delivered).toEqual(['start', 'start'])
})

test('a remote holder forwards the browser request once, then returns progress and the result', async () => {
  const { frames, started, result, desktop, channelId } = await connectedPair()
  expect(frames.filter((frame) => frame.type === 'rpc')).toEqual([
    {
      type: 'rpc',
      channelId,
      message: {
        jsonrpc: '2.0',
        id: callId,
        method: 'browser',
        params: { sessionId, callId, input },
      },
    },
  ])
  await desktop.handleSocketFrame({
    userId,
    deviceId,
    frame: {
      type: 'rpc',
      channelId,
      message: { method: 'browser.started', params: activity },
    },
  })
  await Bun.sleep(5)
  expect(started).toEqual([activity])
  const outcome = { ok: true, message: 'Clicked', ...activity }
  await desktop.handleSocketFrame({
    userId,
    deviceId,
    frame: { type: 'rpc', channelId, message: { id: callId, result: outcome } },
  })
  expect(await result).toEqual(outcome)
  await Bun.sleep(5)
  expect(frames.at(-1)).toEqual({ type: 'close', channelId })
})

test('losing another Mac leaves the route intact, losing this Mac settles without retry', async () => {
  const { frames, started, result, desktop, socket, channelId } = await connectedPair()
  const other = { send: () => undefined, close: () => undefined }
  await desktop.attach({ userId: 'other', deviceId: 'another', socket: other })
  await desktop.detach({ userId: 'other', socket: other })
  await desktop.handleSocketFrame({
    userId,
    deviceId,
    frame: {
      type: 'rpc',
      channelId,
      message: { method: 'browser.started', params: activity },
    },
  })
  await Bun.sleep(5)
  expect(started).toEqual([activity])
  await desktop.detach({ userId, socket })
  expect(await result).toEqual({ ok: false, message: BROWSER_CLOSED_MESSAGE })
  expect(frames.filter((frame) => frame.type === 'rpc')).toHaveLength(1)
})
