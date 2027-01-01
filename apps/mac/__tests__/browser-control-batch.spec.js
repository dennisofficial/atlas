import { createBatchRun } from '@dltech/atlas-browser-engine'
import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { TAB_ONE, TAB_TWO, call, click, harness } from './browser-fixture.js'

const batch = ({ steps, tabId = 'tab-1' } = {}) => ({
  sessionId: 's1',
  callId: 'c1',
  input: { action: 'batch', tabId, steps },
})

const stepsOf = (seen) => seen.map((input) => ({ action: input.action, tabId: input.tabId }))

describe('close', () => {
  test('closes the session tab through the native close path and says so', async () => {
    const h = harness({ run: runBrowserAction })
    const result = await h.execute({
      sessionId: 's1',
      callId: 'c1',
      input: { action: 'close', tabId: 'tab-1' },
    })
    expect(result).toEqual({
      ok: true,
      message: 'Closed the tab (a.example).',
      tabId: 'tab-1',
      host: 'a.example',
    })
    expect(h.registry.has(TAB_ONE)).toBe(false)
    expect(h.registry.has(TAB_TWO)).toBe(true)
    expect(h.events.map((event) => event.kind)).toEqual(['start', 'end'])
  })

  test('closes a page that is not on the web', async () => {
    const h = harness({ run: runBrowserAction })
    h.at(TAB_ONE).url = 'file:///tmp/notes.html'
    const result = await h.execute({
      sessionId: 's1',
      callId: 'c1',
      input: { action: 'close', tabId: 'tab-1' },
    })
    expect(result.ok).toBe(true)
    expect(h.registry.has(TAB_ONE)).toBe(false)
  })
})

describe('actions that need no web page', () => {
  test('console, network, dialog and close reach a non-http tab', async () => {
    const seen = []
    const h = harness({
      run: async ({ input }) => {
        seen.push(input.action)
        return { ok: true, message: `${input.action} done` }
      },
    })
    h.at(TAB_ONE).url = 'about:blank'
    for (const action of ['console', 'network', 'dialog', 'close']) {
      const input = { action, tabId: 'tab-1' }
      if (action === 'dialog') input.accept = true
      expect((await h.execute({ sessionId: 's1', callId: action, input })).ok).toBe(true)
    }
    expect(seen).toEqual(['console', 'network', 'dialog', 'close'])
  })

  test('a click still needs an http page', async () => {
    const h = harness()
    h.at(TAB_ONE).url = 'about:blank'
    expect((await h.execute(click())).message).toBe('Atlas only controls http and https pages')
  })
})

describe('upload files', () => {
  test('forwards the files the request carried', async () => {
    const seen = []
    const h = harness({
      run: async (args) => {
        seen.push(args)
        return { ok: true, message: 'Uploaded' }
      },
    })
    const files = [{ name: 'a.pdf', mimeType: 'application/pdf', base64: 'QQ==' }]
    const result = await h.execute({
      sessionId: 's1',
      callId: 'c1',
      input: { action: 'upload', tabId: 'tab-1', ref: 'e3', paths: ['a.pdf'] },
      files,
    })
    expect(result.ok).toBe(true)
    expect(seen[0].files).toEqual(files)
  })
})

describe('batch', () => {
  const runner = (seen, override = {}) => ({
    run: async ({ input }) => {
      seen.push(input)
      const answer = override[input.action]
      if (typeof answer === 'function') return answer(input)
      return { ok: true, message: `${input.action} done\nNew on the page:\n- button "Next" @e4` }
    },
  })

  test('runs each step in order and reports every head line', async () => {
    const seen = []
    const h = harness(runner(seen))
    const result = await h.execute(
      batch({
        steps: [
          { action: 'click', x: 1, y: 2 },
          { action: 'fill', ref: 'e1', text: 'x' },
        ],
      }),
    )
    expect(result.ok).toBe(true)
    expect(result.message).toBe(
      ['1. click done', '2. fill done', 'New on the page:', '- button "Next" @e4'].join('\n'),
    )
    expect(stepsOf(seen)).toEqual([
      { action: 'click', tabId: 'tab-1' },
      { action: 'fill', tabId: 'tab-1' },
    ])
    expect(h.events.map((event) => event.kind)).toEqual(['start', 'end'])
    expect(h.started).toEqual([{ tabId: 'tab-1', host: 'a.example' }])
  })

  test('a step names its own tab', async () => {
    const seen = []
    const h = harness(runner(seen))
    await h.execute(
      batch({
        steps: [
          { action: 'click', x: 1, y: 2 },
          { action: 'click', x: 3, y: 4, tabId: 'tab-2' },
        ],
      }),
    )
    expect(stepsOf(seen)).toEqual([
      { action: 'click', tabId: 'tab-1' },
      { action: 'click', tabId: 'tab-2' },
    ])
  })

  test('stops at the first failure and names the step', async () => {
    const seen = []
    const h = harness(
      runner(seen, {
        fill: () => ({ ok: false, message: 'Ref e9 is covered by another element' }),
      }),
    )
    const result = await h.execute(
      batch({
        steps: [
          { action: 'click', x: 1, y: 2 },
          { action: 'fill', ref: 'e9', text: 'x' },
          { action: 'click', x: 5, y: 6 },
        ],
      }),
    )
    expect(result.ok).toBe(false)
    expect(result.message).toBe(
      ['1. click done', 'Step 2 failed: Ref e9 is covered by another element'].join('\n'),
    )
    expect(seen).toHaveLength(2)
  })

  test('holds the one-action lock for the whole batch', async () => {
    const releases = []
    const h = harness({
      run: () =>
        new Promise((resolve) => {
          releases.push(() => resolve({ ok: true, message: 'click done' }))
        }),
    })
    const running = h.execute(
      batch({
        steps: [
          { action: 'click', x: 1, y: 2 },
          { action: 'click', x: 3, y: 4 },
        ],
      }),
    )
    expect((await h.execute(call('c2'))).message).toBe('Another browser action is running')
    releases[0]()
    await new Promise((resolve) => setTimeout(resolve, 0))
    releases[1]()
    expect((await running).ok).toBe(true)
  })

  test('a step that hits leave reports their own names', async () => {
    const seen = []
    const h = harness(runner(seen))
    const result = await h.execute(batch({ steps: [{ action: 'snapshot' }] }))
    expect(result.message).toBe('1. snapshot done\nNew on the page:\n- button "Next" @e4')
    expect(seen[0].action).toBe('snapshot')
  })

  test('keeps what a read step returned when it is not the last step', async () => {
    const h = harness({
      run: async ({ input }) => {
        if (input.action === 'snapshot')
          return { ok: true, message: 'Page: Inbox\nURL: https://a.example/\n- button "Send" @e2' }
        return { ok: true, message: 'Clicked e2.\nNothing on the page changed.' }
      },
    })
    const result = await h.execute(
      batch({ steps: [{ action: 'snapshot' }, { action: 'click', ref: 'e2' }] }),
    )
    expect(result.message).toBe(
      [
        '1. Page: Inbox',
        'URL: https://a.example/',
        '- button "Send" @e2',
        '2. Clicked e2.',
        'Nothing on the page changed.',
      ].join('\n'),
    )
  })

  test('keeps a read step body when it is not the last step', async () => {
    const h = harness({
      run: async ({ input }) => {
        if (input.action === 'read')
          return { ok: true, message: 'The page text:\nLine one\nLine two' }
        return { ok: true, message: 'Clicked e2.' }
      },
    })
    const result = await h.execute(
      batch({ steps: [{ action: 'read' }, { action: 'click', ref: 'e2' }] }),
    )
    expect(result.message).toBe('1. The page text:\nLine one\nLine two\n2. Clicked e2.')
  })

  test('keeps each step observe lines under its own numbered line', async () => {
    const h = harness({
      run: async ({ input }) => {
        if (input.action === 'click')
          return {
            ok: true,
            message: 'Clicked e5.\nNothing on the page changed.',
            observeLines: ['Console errors:', '- [error] boom'],
          }
        return { ok: true, message: 'Filled e7.\nNew on the page:\n- text: Saved' }
      },
    })
    const result = await h.execute(
      batch({
        steps: [
          { action: 'click', ref: 'e5' },
          { action: 'fill', ref: 'e7', text: 'x' },
        ],
      }),
    )
    expect(result.message).toBe(
      [
        '1. Clicked e5.',
        'Console errors:',
        '- [error] boom',
        '2. Filled e7.',
        'New on the page:',
        '- text: Saved',
      ].join('\n'),
    )
  })

  test('stops at its budget and names the step that did not run', async () => {
    const budgets = []
    const run = createBatchRun({
      budgetMs: 40,
      runStep: async ({ budgetMs }) => {
        budgets.push(budgetMs)
        await new Promise((resolve) => setTimeout(resolve, 80))
        return { ok: true, message: 'click done\n- button "Next" @e4' }
      },
    })
    const call = { signal: new AbortController().signal, controller: new AbortController() }
    const result = await run({
      request: {},
      input: { tabId: 'tab-1', steps: [{ action: 'click' }, { action: 'click' }] },
      call,
    })
    expect(result).toEqual({
      ok: false,
      message: ['1. click done', 'Step 2 not run: the batch ran out of time.'].join('\n'),
    })
    expect(budgets[0]).toBeGreaterThan(0)
    expect(budgets[0]).toBeLessThanOrEqual(40)
  })

  test('Escape on the tab a batch step moved to cancels the batch', async () => {
    const seen = []
    const h = harness({
      run: ({ input, signal }) => {
        seen.push(input.tabId)
        if (seen.length === 1) return Promise.resolve({ ok: true, message: 'one done' })
        return new Promise((resolve) => {
          signal.addEventListener('abort', () => resolve({ ok: false, message: 'Cancelled' }))
        })
      },
    })
    const running = h.execute(
      batch({
        steps: [
          { action: 'click', x: 1, y: 2 },
          { action: 'click', x: 3, y: 4, tabId: 'tab-2' },
        ],
      }),
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(seen).toEqual(['tab-1', 'tab-2'])
    expect(h.control.key({ input: { type: 'keyDown', key: 'Escape' }, paneId: TAB_TWO })).toBe(true)
    const result = await running
    expect(result.ok).toBe(false)
    expect(result.message).toBe(
      ['1. one done', 'Step 2 failed: Browser control was taken over'].join('\n'),
    )
    expect(h.events).toContainEqual({ id: TAB_TWO, kind: 'end', human: false, callId: 'c1' })
  })
})
