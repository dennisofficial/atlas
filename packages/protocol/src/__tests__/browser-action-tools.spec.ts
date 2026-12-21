import { describe, expect, test } from 'bun:test'

import { EBrowserAction, browserInputSchema, browserRequestSchema } from '../mac-link'

const tabId = 'stripe'
const sessionId = 'billing'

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
      browserInputSchema.safeParse({ action: 'wait', tabId, text: 'Done', gone: true }).success,
    ).toBe(true)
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
      { action: 'wait', tabId, gone: true, urlIncludes: '/done' },
      { action: 'wait', tabId, text: '', gone: true },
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

  test('carries an empty file as an empty body', () => {
    const request = {
      sessionId,
      callId: 'one',
      input: { action: EBrowserAction.Upload, tabId, ref: 'e4', paths: ['empty.txt'] },
      files: [{ name: 'empty.txt', mimeType: 'text/plain', base64: '' }],
    }
    expect(browserRequestSchema.parse(request)).toEqual(request)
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
