import { describe, expect, test } from 'bun:test'

import {
  EBrowserAction,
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

describe('browser navigation and tab lifecycle', () => {
  test('goes back, forward, reloads and closes a tab', () => {
    for (const action of ['back', 'forward', 'reload', 'close'])
      expect(browserInputSchema.safeParse({ action, tabId }).success).toBe(true)
    for (const action of ['back', 'forward', 'reload', 'close'])
      expect(browserInputSchema.safeParse({ action }).success).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'reload', tabId, ref: 'e2' }).success).toBe(false)
  })
})

describe('clicking and dragging', () => {
  test('takes a mouse button and a click count', () => {
    expect(
      browserInputSchema.safeParse({ action: 'click', tabId, ref: 'e2', button: 'right' }).success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'click', tabId, ref: 'e2', count: 2 }).success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'click', tabId, ref: 'e2', count: 4 }).success,
    ).toBe(false)
    expect(
      browserInputSchema.safeParse({ action: 'click', tabId, ref: 'e2', button: 'primary' })
        .success,
    ).toBe(false)
    expect(
      browserInputSchema.safeParse({
        action: 'click',
        tabId,
        ref: 'e2',
        button: 'right',
        x: 1,
        y: 2,
      }).success,
    ).toBe(false)
  })

  test('drags from one ref or point to another', () => {
    expect(
      browserInputSchema.safeParse({ action: 'drag', tabId, x: 1, y: 2, toX: 30, toY: 40 }).success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'drag', tabId, ref: 'e2', toRef: 'e5' }).success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'drag', tabId, ref: 'e2', toX: 3, toY: 4 }).success,
    ).toBe(true)
    for (const input of [
      { action: 'drag', tabId, ref: 'e2' },
      { action: 'drag', tabId, ref: 'e2', toRef: 'e5', toX: 3, toY: 4 },
      { action: 'drag', tabId, ref: 'e2', toX: 3 },
      { action: 'drag', tabId, x: 1, y: 2, ref: 'e2', toRef: 'e5' },
    ])
      expect(browserInputSchema.safeParse(input).success).toBe(false)
  })
})

describe('waiting, scripts and page state', () => {
  test('waits for text, a ref to leave or a url, or pauses', () => {
    expect(browserInputSchema.safeParse({ action: 'wait', tabId }).success).toBe(true)
    expect(browserInputSchema.safeParse({ action: 'wait', tabId, text: 'Done' }).success).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'wait', tabId, ref: 'e3', gone: true }).success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({ action: 'wait', tabId, urlIncludes: '/done', timeoutMs: 5000 })
        .success,
    ).toBe(true)
    for (const input of [
      { action: 'wait', tabId, ref: 'e3' },
      { action: 'wait', tabId, gone: true },
      { action: 'wait', tabId, text: 'a', urlIncludes: 'b' },
      { action: 'wait', tabId, timeoutMs: 30001 },
      { action: 'wait', tabId, timeoutMs: 0 },
    ])
      expect(browserInputSchema.safeParse(input).success).toBe(false)
  })

  test('evaluates a script and reads the console or network', () => {
    expect(browserInputSchema.safeParse({ action: 'eval', tabId, script: '1 + 1' }).success).toBe(
      true,
    )
    expect(browserInputSchema.safeParse({ action: 'eval', tabId }).success).toBe(false)
    expect(browserInputSchema.safeParse({ action: 'console', tabId }).success).toBe(true)
    expect(browserInputSchema.safeParse({ action: 'console', tabId, clear: true }).success).toBe(
      true,
    )
    expect(browserInputSchema.safeParse({ action: 'console', tabId, text: 'x' }).success).toBe(
      false,
    )
    expect(browserInputSchema.safeParse({ action: 'network', tabId, text: '/api' }).success).toBe(
      true,
    )
  })

  test('answers a dialog with the accept flag', () => {
    expect(browserInputSchema.safeParse({ action: 'dialog', tabId, accept: false }).success).toBe(
      true,
    )
    expect(
      browserInputSchema.safeParse({ action: 'dialog', tabId, accept: true, text: 'Dennis' })
        .success,
    ).toBe(true)
    expect(browserInputSchema.safeParse({ action: 'dialog', tabId }).success).toBe(false)
  })
})

describe('uploading files', () => {
  test('takes a ref and one to ten workspace paths', () => {
    expect(
      browserInputSchema.safeParse({ action: 'upload', tabId, ref: 'e4', paths: ['a.pdf'] })
        .success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({
        action: 'upload',
        tabId,
        ref: 'e4',
        paths: Array.from({ length: 10 }, (_, index) => `file-${index}`),
      }).success,
    ).toBe(true)
    for (const input of [
      { action: 'upload', tabId, ref: 'e4' },
      { action: 'upload', tabId, paths: ['a.pdf'] },
      { action: 'upload', tabId, ref: 'e4', paths: [] },
      {
        action: 'upload',
        tabId,
        ref: 'e4',
        paths: Array.from({ length: 11 }, (_, index) => `file-${index}`),
      },
    ])
      expect(browserInputSchema.safeParse(input).success).toBe(false)
  })

  test('carries the file bytes on the request, never on the model input', () => {
    const request = {
      sessionId,
      callId: 'one',
      input: { action: EBrowserAction.Upload, tabId, ref: 'e4', paths: ['a.pdf'] },
      files: [{ name: 'a.pdf', mimeType: 'application/pdf', base64: 'JVBERi0=' }],
    }
    expect(browserRequestSchema.parse(request)).toEqual(request)
    expect(browserInputSchema.safeParse({ ...request.input, files: [] }).success).toBe(false)
  })
})

describe('batching steps', () => {
  test('runs one to twenty steps, each validated like a top-level action', () => {
    expect(
      browserInputSchema.safeParse({
        action: 'batch',
        tabId,
        steps: [
          { action: 'click', tabId, ref: 'e2' },
          { action: 'type', text: 'hello' },
          { action: 'press', key: 'Enter' },
        ],
      }).success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({
        action: 'batch',
        tabId,
        steps: Array.from({ length: 20 }, () => ({ action: 'snapshot' })),
      }).success,
    ).toBe(true)
    for (const steps of [
      [],
      [{ action: 'click', tabId }],
      [{ action: 'press', tabId, key: 'nope' }],
      [{ action: 'snapshot', tabId, full: 'yes' }],
      Array.from({ length: 21 }, () => ({ action: 'snapshot', tabId })),
    ])
      expect(browserInputSchema.safeParse({ action: 'batch', tabId, steps }).success).toBe(false)
  })

  test('refuses nested or tab-opening steps', () => {
    for (const action of ['batch', 'tabs', 'open', 'screenshot', 'upload'])
      expect(
        browserInputSchema.safeParse({ action: 'batch', tabId, steps: [{ action, tabId }] })
          .success,
      ).toBe(false)
  })

  test('allows a step to name another tab and to inherit the batch tab', () => {
    expect(
      browserInputSchema.safeParse({
        action: 'batch',
        tabId,
        steps: [{ action: 'click', ref: 'e1' }],
      }).success,
    ).toBe(true)
    expect(
      browserInputSchema.safeParse({
        action: 'batch',
        tabId,
        steps: [{ action: 'click', tabId: 'other', ref: 'e1' }],
      }).success,
    ).toBe(true)
  })
})

describe('press keys', () => {
  test('accepts named keys, function keys, single characters and modifier chords', () => {
    for (const key of [
      'Enter',
      'Tab',
      'Space',
      'ArrowLeft',
      'PageDown',
      'F1',
      'F12',
      'a',
      ' ',
      'Shift+Tab',
      'Meta+a',
      'Control+Enter',
      'Shift+Alt+ArrowUp',
    ])
      expect(browserInputSchema.safeParse({ action: 'press', tabId, key }).success).toBe(true)
    for (const key of ['F13', 'Hyper+a', 'Shift+', '', 'Shift', 'ab'])
      expect(browserInputSchema.safeParse({ action: 'press', tabId, key }).success).toBe(false)
  })
})
