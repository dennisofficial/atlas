import { describe, expect, test } from 'bun:test'

import {
  type BrowserPage,
  type BrowserPageMessage,
  EBrowserAction,
  createBatchRun,
  runPageAction,
} from '../index.js'

const typedPage = (): { page: BrowserPage; sent: string[] } => {
  const sent: string[] = []
  const handlers = new Set<(message: BrowserPageMessage) => void>()
  const unsubscribed = () => undefined
  const page: BrowserPage = {
    url: () => 'https://example.com/',
    isDestroyed: () => false,
    onDestroyed: () => undefined,
    attach: () => undefined,
    detach: () => undefined,
    send: async ({ method }) => {
      sent.push(method)
      return {}
    },
    onMessage: (handler) => {
      handlers.add(handler)
      return () => handlers.delete(handler)
    },
    onDetach: () => unsubscribed,
    evaluate: async () => ({ width: 800, height: 600 }),
    sendMouse: () => undefined,
    deleteSelection: () => undefined,
    capture: async () => Buffer.from('jpeg-bytes'),
    load: async () => undefined,
    stop: () => undefined,
    reload: () => undefined,
    goBack: () => false,
    goForward: () => false,
    isLoading: () => false,
    onNavigationStart: () => unsubscribed,
    onLoadStop: () => unsubscribed,
    downloads: () => [],
  }
  return { page, sent }
}

describe('the package entry point', () => {
  test('runs an action against a page typed by the declarations', async () => {
    const { page, sent } = typedPage()
    const result = await runPageAction({ page, input: { action: EBrowserAction.Screenshot } })
    expect(result).toEqual({
      ok: true,
      message: 'Captured 800x600 viewport',
      host: 'example.com',
      jpeg: Buffer.from('jpeg-bytes').toString('base64'),
    })
    expect(sent).toContain('Page.enable')
  })

  test('runs a batch through the same entry point', async () => {
    const { page } = typedPage()
    const run = createBatchRun({
      runStep: ({ input }) => runPageAction({ page, input: { action: String(input.action) } }),
    })
    const result = await run({
      request: {},
      input: { action: EBrowserAction.Batch, steps: [{ action: EBrowserAction.Screenshot }] },
      call: { signal: new AbortController().signal },
    })
    expect(result.message).toBe('1. Captured 800x600 viewport')
  })
})
