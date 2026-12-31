import { expect, test } from 'bun:test'
import {
  EBrowserAction,
  macRelayFrameSchema,
  type BrowserActivity,
  type MacHostFrame,
  type MacRelayFrame,
} from '@dltech/atlas-protocol/mac-link'

import { BROWSER_CLOSED_MESSAGE, macBrowserControlOf } from '../../browser/mac-browser-control'
import { MacLinkRegistry } from '../registry'
import type { MacLinkRelay, MacPresence } from '../relay'
import { noReturnRelay } from './no-return-relay.fixture'

function pairOf() {
  const listeners = new Map<string, Set<(frame: MacRelayFrame) => void>>()
  const presence = new Map<string, MacPresence>()
  const relay: MacLinkRelay = {
    presence: async (id) => presence.get(id),
    claim: async (id, value) => {
      presence.set(id, value)
    },
    release: async (id) => {
      presence.delete(id)
    },
    listen: async (id, listener) => {
      const set = listeners.get(id) ?? new Set()
      listeners.set(id, set)
      set.add(listener)
      return async () => {
        set.delete(listener)
      }
    },
    publish: async (id, frame) => {
      for (const listener of listeners.get(id) ?? []) listener(macRelayFrameSchema.parse(frame))
    },
    close: async () => undefined,
    ...noReturnRelay,
  }
  return {
    agent: new MacLinkRegistry({ relay, instanceId: 'agent' }),
    desktop: new MacLinkRegistry({ relay, instanceId: 'desktop' }),
  }
}

const userId = 'operator'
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
        void desktop.handleSocketFrame(userId, { type: 'opened', channelId: frame.channelId })
    },
    close: () => undefined,
  }
  await desktop.attach({ userId, deviceId: 'mac', socket })
  const actor = macBrowserControlOf({ macLink: agent, timeoutMs: 500 }).of({ userId, sessionId })
  const started: BrowserActivity[] = []
  const result = actor.run({
    callId,
    input,
    signal: new AbortController().signal,
    onStarted: (event) => started.push(event),
  })
  await Bun.sleep(0)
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
      void desktop.handleSocketFrame(userId, { type: 'opened', channelId: frame.channelId })
    },
    close: () => undefined,
  }
  await desktop.attach({ userId, deviceId: 'mac', socket })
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
    await desktop.handleSocketFrame(userId, {
      type: 'rpc',
      channelId,
      message: { method: 'browser.started', params: activity },
    })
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
  await desktop.handleSocketFrame(userId, {
    type: 'rpc',
    channelId,
    message: { method: 'browser.started', params: activity },
  })
  expect(started).toEqual([activity])
  const outcome = { ok: true, message: 'Clicked', ...activity }
  await desktop.handleSocketFrame(userId, {
    type: 'rpc',
    channelId,
    message: { id: callId, result: outcome },
  })
  expect(await result).toEqual(outcome)
  expect(frames.at(-1)).toEqual({ type: 'close', channelId })
})

test('losing another Mac leaves the route intact, losing this Mac settles without retry', async () => {
  const { frames, started, result, desktop, socket, channelId } = await connectedPair()
  const other = { send: () => undefined, close: () => undefined }
  await desktop.attach({ userId: 'other', deviceId: 'another', socket: other })
  await desktop.detach('other', other)
  await desktop.handleSocketFrame(userId, {
    type: 'rpc',
    channelId,
    message: { method: 'browser.started', params: activity },
  })
  expect(started).toEqual([activity])
  await desktop.detach(userId, socket)
  expect(await result).toEqual({ ok: false, message: BROWSER_CLOSED_MESSAGE })
  expect(frames.filter((frame) => frame.type === 'rpc')).toHaveLength(1)
})
