import { describe, expect, test } from 'bun:test'

import {
  EBrowserAction,
  EBrowserPlace,
  browserActivitySchema,
  browserStartedSchema,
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

  test('streams either a Mac activity or the sandbox start marker, and nothing else', () => {
    const activity = { tabId, host: 'dashboard.stripe.com' }
    expect(browserStartedSchema.parse(activity)).toEqual(activity)
    const marker = { place: EBrowserPlace.Sandbox as const }
    expect(browserStartedSchema.parse(marker)).toEqual(marker)
    expect(browserStartedSchema.safeParse({ place: 'mac' }).success).toBe(false)
    expect(browserStartedSchema.safeParse({ place: 'sandbox', text: 'private' }).success).toBe(
      false,
    )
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
      { action: 'snapshot', tabId },
      { action: 'inspect', tabId },
      { action: 'screenshot', tabId },
      { action: 'scroll', tabId, deltaY: -120 },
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
      { action: 'snapshot' },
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

describe('opening a tab', () => {
  test('takes a url and no tab, because it starts a new one', () => {
    const opened = browserInputSchema.parse({
      action: EBrowserAction.Open,
      url: 'https://example.org/',
    })
    expect(opened).toEqual({ action: EBrowserAction.Open, url: 'https://example.org/' })
    expect(browserInputSchema.safeParse({ action: 'open' }).success).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'open', url: 'file:///tmp/file' }).success).toBe(
      false,
    )
    expect(
      browserInputSchema.safeParse({ action: 'open', url: 'https://example.org/', tabId }).success,
    ).toBe(false)
  })

  test('may say which browser to use, which no other action or step may', () => {
    const url = 'https://example.org/'
    for (const place of [EBrowserPlace.Mac, EBrowserPlace.Sandbox])
      expect(browserInputSchema.parse({ action: 'open', url, place }).place).toBe(place)
    for (const input of [
      { action: 'open', url, place: 'cloud' },
      { action: 'navigate', tabId, url, place: 'sandbox' },
      { action: 'tabs', place: 'mac' },
      { action: 'batch', tabId, steps: [{ action: 'snapshot', place: 'mac' }] },
    ])
      expect(browserInputSchema.safeParse(input).success).toBe(false)
  })

  test('takes no field of another action', () => {
    for (const input of [
      { action: 'open', url: 'https://example.org/', ref: 'e2' },
      { action: 'open', url: 'https://example.org/', x: 1, y: 2 },
      { action: 'open', url: 'https://example.org/', text: 'hi' },
      { action: 'open', url: 'https://example.org/', key: 'Enter' },
      { action: 'open', url: 'https://example.org/', deltaY: 40 },
      { action: 'open', url: 'https://example.org/', full: true },
    ])
      expect(browserInputSchema.safeParse(input).success).toBe(false)
  })
})

describe('refs and fields', () => {
  test('accepts a ref with or without the at sign and normalises it', () => {
    expect(browserInputSchema.parse({ action: 'click', tabId, ref: 'e12' }).ref).toBe('e12')
    expect(browserInputSchema.parse({ action: 'click', tabId, ref: '@e12' }).ref).toBe('e12')
    for (const ref of ['e', 'e-1', 'E3', 'button', '@', ''])
      expect(browserInputSchema.safeParse({ action: 'click', tabId, ref }).success).toBe(false)
  })

  test('targets a ref or a point, never both', () => {
    expect(browserInputSchema.safeParse({ action: 'click', tabId, ref: 'e2' }).success).toBe(true)
    expect(browserInputSchema.safeParse({ action: 'hover', tabId, ref: 'e2' }).success).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'click', tabId, ref: 'e2', x: 1, y: 2 }).success,
    ).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'click', tabId }).success).toBe(false)
  })

  test('fills a field with text or with empty text, and selects an option', () => {
    expect(
      browserInputSchema.safeParse({ action: 'fill', tabId, ref: 'e3', text: '' }).success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'fill', tabId, ref: 'e3', text: 'a@b.co' }).success,
    ).toBe(true)
    expect(browserInputSchema.safeParse({ action: 'fill', tabId, ref: 'e3' }).success).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'fill', tabId, text: 'x' }).success).toBe(false)
    expect(
      browserInputSchema.safeParse({ action: 'select', tabId, ref: 'e4', text: 'Canada' }).success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'select', tabId, ref: 'e4', text: '' }).success,
    ).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'select', tabId, text: 'Canada' }).success).toBe(
      false,
    )
  })

  test('rejects a ref on type and press, and scrolls a ref into view', () => {
    expect(browserInputSchema.safeParse({ action: 'type', tabId, text: 'hi' }).success).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'type', tabId, ref: 'e5', text: 'hi' }).success,
    ).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'type', tabId, text: '' }).success).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'press', tabId, key: 'Tab' }).success).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'press', tabId, key: 'Tab', ref: 'e5' }).success,
    ).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'scroll', tabId, ref: 'e9' }).success).toBe(true)
    expect(browserInputSchema.safeParse({ action: 'scroll', tabId }).success).toBe(false)
  })

  test('scopes a snapshot to a ref and adds page text only to a snapshot', () => {
    const scoped = browserInputSchema.parse({ action: 'snapshot', tabId, ref: '@e2', full: true })
    expect(scoped).toMatchObject({ action: 'snapshot', ref: 'e2', full: true })
    expect(browserInputSchema.safeParse({ action: 'snapshot', tabId, full: false }).success).toBe(
      true,
    )
    expect(
      browserInputSchema.safeParse({ action: 'click', tabId, x: 1, y: 2, full: true }).success,
    ).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'snapshot', tabId, full: 'yes' }).success).toBe(
      false,
    )
  })
})

describe('locators and reading', () => {
  test('accepts a role and name wherever a ref works', () => {
    for (const action of ['click', 'hover', 'fill', 'select', 'scroll', 'upload'])
      expect(
        browserInputSchema.safeParse({
          action,
          tabId,
          role: 'button',
          name: 'Sign in',
          ...(action === 'fill' || action === 'select' ? { text: 'x' } : {}),
          ...(action === 'upload' ? { paths: ['a.pdf'] } : {}),
        }).success,
      ).toBe(true)
    expect(browserInputSchema.safeParse({ action: 'click', tabId, name: 'Sign in' }).success).toBe(
      true,
    )
    expect(
      browserInputSchema.safeParse({ action: 'snapshot', tabId, role: 'dialog', name: 'Settings' })
        .success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'drag', tabId, name: 'Card', toX: 3, toY: 4 }).success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({
        action: 'wait',
        tabId,
        role: 'dialog',
        name: 'Saving',
        gone: true,
      }).success,
    ).toBe(true)
  })

  test('keeps a locator separate from a ref', () => {
    for (const input of [
      { action: 'click', tabId, ref: 'e2', name: 'Sign in' },
      { action: 'click', tabId, ref: 'e2', role: 'button', name: 'Sign in' },
      { action: 'click', tabId, ref: 'e2', role: 'button' },
      { action: 'click', tabId, name: 'Sign in', x: 1, y: 2 },
      { action: 'click', tabId, name: 'Sign in', role: 'button', x: 1, y: 2 },
      { action: 'type', tabId, text: 'hi', name: 'Email' },
      { action: 'press', tabId, key: 'Enter', name: 'Email' },
      { action: 'wait', tabId, name: 'Saving' },
      { action: 'wait', tabId, name: 'Saving', gone: true, text: 'done' },
    ])
      expect(browserInputSchema.safeParse(input).success).toBe(false)
  })

  test('accepts a role alone, for a landmark or dialog that has no name', () => {
    expect(browserInputSchema.safeParse({ action: 'read', tabId, role: 'main' }).success).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'wait', tabId, role: 'dialog', gone: true }).success,
    ).toBe(true)
  })

  test('reads the page or one element, with an offset to read on', () => {
    expect(browserInputSchema.safeParse({ action: 'read', tabId }).success).toBe(true)
    expect(browserInputSchema.safeParse({ action: 'read', tabId, ref: 'e2' }).success).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'read', tabId, role: 'dialog', name: 'Settings' })
        .success,
    ).toBe(true)
    expect(browserInputSchema.safeParse({ action: 'read', tabId, offset: 40 }).success).toBe(true)
    expect(browserInputSchema.safeParse({ action: 'read', tabId, full: true }).success).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'read', tabId, text: 'x' }).success).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'read' }).success).toBe(false)
  })

  test('waits for the network to go quiet, alone', () => {
    expect(
      browserInputSchema.safeParse({ action: 'wait', tabId, networkIdle: true, timeoutMs: 8000 })
        .success,
    ).toBe(true)
    for (const input of [
      { action: 'wait', tabId, networkIdle: true, text: 'x' },
      { action: 'wait', tabId, networkIdle: true, urlIncludes: '/x' },
      { action: 'wait', tabId, networkIdle: true, ref: 'e2', gone: true },
      { action: 'wait', tabId, networkIdle: true, gone: true },
      { action: 'snapshot', tabId, networkIdle: true },
    ])
      expect(browserInputSchema.safeParse(input).success).toBe(false)
  })

  test('runs read as a batch step', () => {
    expect(
      browserInputSchema.safeParse({
        action: 'batch',
        tabId,
        steps: [
          { action: 'read', ref: 'e1' },
          { action: 'read', offset: 2 },
        ],
      }).success,
    ).toBe(true)
  })
})

describe('browser navigation and tab lifecycle', () => {
  test('goes back, forward, reloads and closes a tab', () => {
    for (const action of ['back', 'forward', 'reload', 'close'])
      expect(browserInputSchema.safeParse({ action, tabId }).success).toBe(true)
    for (const action of ['back', 'forward', 'reload', 'close'])
      expect(browserInputSchema.safeParse({ action }).success).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'reload', tabId, ref: 'e2' }).success).toBe(false)
  })
})
