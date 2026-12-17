import { describe, expect, test } from 'bun:test'

import {
  browserActivitySchema,
  browserInputSchema,
  browserRequestSchema,
  browserResultSchema,
  macHostFrameSchema,
  macRelayFrameSchema,
  macServerTransportSchema,
} from '../mac-link'

const tabId = 'stripe'
const sessionId = 'billing'

describe('browser channel', () => {
  test('is session bound and distinct from a user-configured MCP server', () => {
    const transport = { kind: 'browser', sessionId } as const
    const server = { name: 'atlas-browser', transport }
    const frame = { type: 'open', channelId: 'c', server } as const
    const relay = { origin: 'a', target: 'b', frame }
    expect(macHostFrameSchema.parse(frame)).toEqual(frame)
    expect(macRelayFrameSchema.parse(relay)).toEqual(relay)
    expect(macServerTransportSchema.safeParse(transport).success).toBe(false)
    expect(
      macHostFrameSchema.safeParse({
        ...frame,
        server: { ...server, transport: { kind: 'browser' } },
      }).success,
    ).toBe(false)
  })

  test('ties each request to a call and session', () => {
    const request = { callId: 'one', sessionId, input: { action: 'tabs' } }
    expect(request).toEqual(browserRequestSchema.parse(request))
    expect(browserRequestSchema.safeParse({ ...request, sessionId: '' }).success).toBe(false)
    expect(browserRequestSchema.safeParse({ ...request, callId: '' }).success).toBe(false)
  })

  test('keeps page data and typed values out of live activity', () => {
    const activity = { tabId, host: 'dashboard.stripe.com' }
    expect(browserActivitySchema.parse(activity)).toEqual(activity)
    expect(browserActivitySchema.safeParse({ ...activity, text: 'private' }).success).toBe(false)
    const screenshot = { ...activity, ok: true, message: 'Captured', jpeg: 'image' }
    expect(browserResultSchema.parse(screenshot)).toEqual(screenshot)
    expect(browserActivitySchema.safeParse(screenshot).success).toBe(false)
    expect(browserResultSchema.parse({ ok: false, message: 'Disconnected' }).ok).toBe(false)
  })
})

describe('browser actions', () => {
  test('supports signed deltas and targets at the viewport edge', () => {
    for (const input of [
      { action: 'inspect', tabId },
      { action: 'screenshot', tabId },
      { action: 'scroll', tabId, deltaY: -120 },
      { action: 'scroll', tabId, deltaX: 120, x: 0, y: 0 },
      { action: 'hover', tabId, x: 0, y: 2.5 },
      { action: 'click', tabId, x: 1, y: 0 },
      { action: 'navigate', tabId, url: 'https://example.org/' },
      { action: 'type', tabId, text: ' ' },
      { action: 'press', tabId, key: 'Enter' },
    ])
      expect(browserInputSchema.safeParse(input).success).toBe(true)
  })

  test('does not dispatch incomplete targets, arbitrary commands or browser lifecycle calls', () => {
    for (const input of [
      { action: 'inspect' },
      { action: 'screenshot' },
      { action: 'click', tabId },
      { action: 'hover', tabId, x: 0 },
      { action: 'click', tabId, x: -1, y: 5 },
      { action: 'scroll', tabId, deltaX: 0 },
      { action: 'scroll', tabId, deltaY: 1, y: 2 },
      { action: 'navigate', tabId, url: 'file:///tmp/file' },
      { action: 'type', tabId },
      { action: 'press', tabId },
      { action: 'eval', tabId },
      { action: 'stop', tabId },
      { action: 'start' },
      { action: 'tabs', sessionId: 'other' },
    ])
      expect(browserInputSchema.safeParse(input).success).toBe(false)
  })
})
