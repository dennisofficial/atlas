import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { WAIT_CAP_MS, WAIT_DEFAULT_MS, textPresent } from '../browser-action-wait.js'
import {
  axTree,
  emitCdp,
  fakeContents,
  methodCallsOf,
  signInContents,
} from './browser-action-fixture.js'

const run = (fake, input) => runBrowserAction({ webContents: fake.contents, input, animate: false })

const withTextCountdown = ({ fake, polls }) => {
  let seen = 0
  fake.state.evaluate = ({ params }) => {
    if (!String(params.expression).includes('textPresent')) return undefined
    seen += 1
    return { result: { value: seen >= polls } }
  }
  return () => seen
}

describe('the wait budget', () => {
  test('defaults to ten seconds and caps at thirty', () => {
    expect(WAIT_DEFAULT_MS).toBe(10_000)
    expect(WAIT_CAP_MS).toBe(30_000)
  })

  test('clamps a wait to the budget the batch has left', async () => {
    const fake = fakeContents()
    withTextCountdown({ fake, polls: 1000 })
    const startedAt = Date.now()
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'wait', text: 'Never', timeoutMs: 5000 },
      budgetMs: 60,
      animate: false,
    })
    expect(result).toEqual({
      ok: false,
      message: 'Timed out after 60 ms waiting for text "Never".',
    })
    expect(Date.now() - startedAt).toBeLessThan(2000)
  })
})

describe('the text match', () => {
  const presentOn = ({ page, text }) => {
    const saved = globalThis.document
    globalThis.document = { body: { innerText: page }, documentElement: null }
    try {
      return textPresent(text)
    } finally {
      globalThis.document = saved
    }
  }

  test('ignores case and runs of whitespace, across element boundaries', () => {
    const page = 'Browser automation\n  CLI for AI agents\nOpen\t(75)'
    expect(presentOn({ page, text: 'browser automation cli' })).toBe(true)
    expect(presentOn({ page, text: 'open (75)' })).toBe(true)
    expect(presentOn({ page, text: 'Closed' })).toBe(false)
  })
})

describe('wait', () => {
  test('waits for text to appear and reports what changed', async () => {
    const fake = signInContents()
    const polls = withTextCountdown({ fake, polls: 3 })
    fake.state.afterAx = axTree([
      {
        role: 'RootWebArea',
        name: 'Sign in',
        backend: 1,
        children: [{ role: 'heading', name: 'Welcome back', backend: 2 }],
      },
    ])
    const result = await run(fake, { action: 'wait', text: 'Welcome back' })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toMatch(/^Waited \d+ ms for text "Welcome back"\.$/)
    expect(polls()).toBeGreaterThanOrEqual(3)
  })

  test('reports the change the wait revealed', async () => {
    const fake = signInContents()
    withTextCountdown({ fake, polls: 2 })
    fake.state.afterAx = axTree([
      {
        role: 'RootWebArea',
        name: 'Sign in',
        backend: 1,
        children: [
          { role: 'heading', name: 'Welcome back', backend: 2 },
          { role: 'button', name: 'Continue', backend: 3 },
        ],
      },
    ])
    const result = await run(fake, { action: 'wait', text: 'Welcome back' })
    expect(result.message).toContain('The page changed:')
    expect(result.message).toContain('- button "Continue" @e')
  })

  test('waits for text to leave', async () => {
    const fake = fakeContents()
    let seen = 0
    fake.state.evaluate = ({ params }) =>
      String(params.expression).includes('textPresent')
        ? { result: { value: (seen += 1) < 2 } }
        : undefined
    const result = await run(fake, { action: 'wait', text: 'Loading', gone: true })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toMatch(/^Waited \d+ ms for text "Loading" to leave\.$/)
  })

  test('waits for a ref to leave the page', async () => {
    const fake = signInContents()
    const { refFor } = await import('../browser-cdp-refs.js')
    const ref = refFor({
      webContents: fake.contents,
      frameId: 'F1',
      loaderId: 'L1',
      backendNodeId: 40,
    })
    fake.state.connected = false
    const startedAt = Date.now()
    const result = await run(fake, { action: 'wait', ref, gone: true, timeoutMs: 5000 })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toMatch(
      new RegExp(`^Waited \\d+ ms for ${ref} to leave\\.$`),
    )
    expect(Date.now() - startedAt).toBeLessThan(2000)
  })

  test('a ref the DOM still describes is gone only once the document dropped it', async () => {
    const fake = signInContents()
    const { refFor } = await import('../browser-cdp-refs.js')
    const ref = refFor({
      webContents: fake.contents,
      frameId: 'F1',
      loaderId: 'L1',
      backendNodeId: 40,
    })
    fake.state.connected = true
    const result = await run(fake, { action: 'wait', ref, gone: true, timeoutMs: 80 })
    expect(result).toEqual({
      ok: false,
      message: `Timed out after 80 ms waiting for ${ref} to leave.`,
    })
    expect(methodCallsOf(fake.state, 'Runtime.callFunctionOn').length).toBeGreaterThan(0)
  })

  test('waits for a URL substring', async () => {
    const fake = fakeContents({ url: 'https://example.com/saved' })
    const result = await run(fake, { action: 'wait', urlIncludes: '/saved' })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toMatch(
      /^Waited \d+ ms for a URL containing "\/saved"\.$/,
    )
  })

  test('pauses when it is given no condition', async () => {
    const fake = fakeContents()
    const result = await run(fake, { action: 'wait', timeoutMs: 40 })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toBe('Waited 40 ms for the page.')
  })

  test('fails a timeout with what it waited for', async () => {
    const fake = fakeContents()
    withTextCountdown({ fake, polls: 1000 })
    const result = await run(fake, { action: 'wait', text: 'Never', timeoutMs: 100 })
    expect(result).toEqual({
      ok: false,
      message: 'Timed out after 100 ms waiting for text "Never".',
    })
  })

  test('stops on abort', async () => {
    const fake = fakeContents()
    withTextCountdown({ fake, polls: 1000 })
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 40)
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'wait', text: 'Never', timeoutMs: 5000 },
      signal: controller.signal,
      animate: false,
    })
    expect(result).toEqual({ ok: false, message: 'Cancelled' })
  })
})

describe('waiting for the network to go quiet', () => {
  const request = ({
    fake,
    requestId,
    type = 'XHR',
    url = 'https://api.example.com/v1/data',
    sessionId,
  }) =>
    emitCdp({
      state: fake.state,
      method: 'Network.requestWillBeSent',
      params: { requestId, type, request: { url, method: 'GET' } },
      sessionId,
    })

  const finished = ({ fake, requestId }) =>
    emitCdp({
      state: fake.state,
      method: 'Network.loadingFinished',
      params: { requestId },
    })

  test('succeeds at once when nothing is in flight', async () => {
    const fake = fakeContents()
    await run(fake, { action: 'snapshot' })
    const result = await run(fake, { action: 'wait', networkIdle: true, timeoutMs: 2000 })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toMatch(/^Waited \d+ ms for the network to go quiet\.$/)
  })

  test('waits for the quiet window after the last request finishes', async () => {
    const fake = fakeContents()
    await run(fake, { action: 'snapshot' })
    request({ fake, requestId: 'r1' })
    setTimeout(() => finished({ fake, requestId: 'r1' }), 80)
    const startedAt = Date.now()
    const result = await run(fake, { action: 'wait', networkIdle: true, timeoutMs: 3000 })
    expect(result.ok).toBe(true)
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(500)
  })

  test('ignores request kinds it does not track, such as a websocket', async () => {
    const fake = fakeContents()
    await run(fake, { action: 'snapshot' })
    request({ fake, requestId: 'w1', type: 'WebSocket', url: 'wss://example.com/socket' })
    const startedAt = Date.now()
    const result = await run(fake, { action: 'wait', networkIdle: true, timeoutMs: 2000 })
    expect(result.ok).toBe(true)
    expect(Date.now() - startedAt).toBeLessThan(400)
  })

  test('names how many requests are still in flight when it times out', async () => {
    const fake = fakeContents()
    await run(fake, { action: 'snapshot' })
    request({ fake, requestId: 'r1', url: 'https://api.example.com/v1/slow' })
    const result = await run(fake, { action: 'wait', networkIdle: true, timeoutMs: 80 })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('Timed out after 80 ms waiting for the network to go quiet.')
    expect(result.message).toContain('1 request was still in flight')
    expect(result.message).toContain('api.example.com/v1/slow')
  })

  test('tracks each resource type under the name CDP sends', async () => {
    for (const type of ['Document', 'XHR', 'Fetch', 'Script']) {
      const fake = fakeContents()
      await run(fake, { action: 'snapshot' })
      request({ fake, requestId: `r-${type}`, type })
      const result = await run(fake, { action: 'wait', networkIdle: true, timeoutMs: 60 })
      expect(result.ok).toBe(false)
    }
  })

  test('keeps waiting on a request older than the wait budget', async () => {
    const fake = fakeContents()
    await run(fake, { action: 'snapshot' })
    request({ fake, requestId: 'old' })
    await new Promise((resolve) => setTimeout(resolve, 120))
    const result = await run(fake, { action: 'wait', networkIdle: true, timeoutMs: 60 })
    expect(result.ok).toBe(false)
  })

  test('forgets the requests of a frame target that detached', async () => {
    const fake = fakeContents()
    await run(fake, { action: 'snapshot' })
    request({ fake, requestId: 'f1', sessionId: 'S9' })
    emitCdp({ state: fake.state, method: 'Target.detachedFromTarget', params: { sessionId: 'S9' } })
    const result = await run(fake, { action: 'wait', networkIdle: true, timeoutMs: 2000 })
    expect(result.ok).toBe(true)
  })
})
