import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { cdpOf } from '../browser-cdp.js'
import { emitCdp, fakeContents, signInContents } from './browser-action-fixture.js'

const run = (fake, input) => runBrowserAction({ webContents: fake.contents, input, animate: false })

const attached = async () => {
  const fake = signInContents()
  await cdpOf(fake.contents)
  return fake
}

const dialogLine = 'A confirm dialog is open: "Delete this?". Answer it with dialog.'

describe('eval', () => {
  test('returns the value as JSON', async () => {
    const fake = fakeContents()
    fake.state.evaluate = () => ({ result: { type: 'object', value: { saved: true } } })
    const result = await run(fake, { action: 'eval', script: 'window.state' })
    expect(result).toEqual({
      ok: true,
      message: 'Eval returned: {"saved":true}',
      host: 'example.com',
    })
  })

  test('awaits a promise and reports its value', async () => {
    const fake = fakeContents()
    fake.state.evaluate = (call) => {
      expect(call.params.awaitPromise).toBe(true)
      expect(call.params.returnByValue).toBe(true)
      expect(call.params.userGesture).toBe(true)
      return { result: { type: 'number', value: 42 } }
    }
    expect((await run(fake, { action: 'eval', script: 'Promise.resolve(42)' })).message).toBe(
      'Eval returned: 42',
    )
  })

  test('reports an undefined result', async () => {
    const fake = fakeContents()
    fake.state.evaluate = () => ({ result: { type: 'undefined' } })
    expect((await run(fake, { action: 'eval', script: 'void 0' })).message).toBe(
      'Eval returned: undefined',
    )
  })

  test('reports an exception with its line', async () => {
    const fake = fakeContents()
    fake.state.evaluate = () => ({
      exceptionDetails: { text: 'Uncaught', lineNumber: 4, exception: { value: 'boom' } },
    })
    const result = await run(fake, { action: 'eval', script: 'boom()' })
    expect(result).toEqual({ ok: false, message: 'Eval threw: boom at line 5' })
  })

  test('caps a large result', async () => {
    const fake = fakeContents()
    fake.state.evaluate = () => ({ result: { type: 'string', value: 'x'.repeat(9000) } })
    const result = await run(fake, { action: 'eval', script: 'big()' })
    expect(result.ok).toBe(true)
    expect(result.message.length).toBeLessThan(6100)
    expect(result.message.endsWith('…')).toBe(true)
  })
})

describe('console and network', () => {
  test('lists console messages with their level, newest last', async () => {
    const fake = await attached()
    emitCdp({
      state: fake.state,
      method: 'Runtime.consoleAPICalled',
      params: { type: 'error', args: [{ value: 'boom' }] },
    })
    emitCdp({
      state: fake.state,
      method: 'Runtime.consoleAPICalled',
      params: { type: 'log', args: [{ value: 'later' }] },
    })
    const result = await run(fake, { action: 'console' })
    expect(result.ok).toBe(true)
    expect(result.message).toBe(['Console (2):', '- [error] boom', '- [log] later'].join('\n'))
  })

  test('reports uncaught exceptions and can clear the buffer', async () => {
    const fake = await attached()
    emitCdp({
      state: fake.state,
      method: 'Runtime.exceptionThrown',
      params: {
        exceptionDetails: { text: 'Uncaught', exception: { description: 'TypeError: x' } },
      },
    })
    const first = await run(fake, { action: 'console', clear: true })
    expect(first.message).toContain('- [error] TypeError: x')
    expect(first.message).toContain('(Console cleared.)')
    const second = await run(fake, { action: 'console' })
    expect(second.message).toBe('No console messages for this tab yet.')
  })

  test('lists failed requests first and filters by URL text', async () => {
    const fake = await attached()
    emitCdp({
      state: fake.state,
      method: 'Network.requestWillBeSent',
      params: { requestId: 'a', request: { method: 'GET', url: 'https://x/ok' }, type: 'Document' },
    })
    emitCdp({
      state: fake.state,
      method: 'Network.responseReceived',
      params: { requestId: 'a', response: { status: 200 } },
    })
    emitCdp({
      state: fake.state,
      method: 'Network.requestWillBeSent',
      params: { requestId: 'b', request: { method: 'POST', url: 'https://x/save' }, type: 'Fetch' },
    })
    emitCdp({
      state: fake.state,
      method: 'Network.responseReceived',
      params: { requestId: 'b', response: { status: 500 } },
    })
    const all = await run(fake, { action: 'network' })
    expect(all.ok).toBe(true)
    expect(all.message.split('\n')[0]).toBe('Network (2):')
    expect(all.message.split('\n')[1]).toBe('- POST 500 Fetch https://x/save')
    const filtered = await run(fake, { action: 'network', text: '/ok' })
    expect(filtered.message).toBe(['Network (1):', '- GET 200 Document https://x/ok'].join('\n'))
    const missing = await run(fake, { action: 'network', text: '/nope' })
    expect(missing.message).toBe('No recorded request URL contains "/nope".')
  })
})

describe('dialogs', () => {
  test('an open confirm fails every page action without touching the page', async () => {
    const fake = await attached()
    emitCdp({
      state: fake.state,
      method: 'Page.javascriptDialogOpening',
      params: { type: 'confirm', message: 'Delete this?' },
    })
    for (const input of [
      { action: 'click', x: 10, y: 10 },
      { action: 'snapshot' },
      { action: 'press', key: 'Enter' },
    ]) {
      expect(await run(fake, input)).toEqual({ ok: false, message: dialogLine })
    }
    expect(fake.state.inputs).toEqual([])
  })

  test('tabs, console and network still answer while a dialog is open', async () => {
    const fake = await attached()
    emitCdp({
      state: fake.state,
      method: 'Page.javascriptDialogOpening',
      params: { type: 'prompt', message: 'Name?' },
    })
    expect((await run(fake, { action: 'console' })).ok).toBe(true)
    expect((await run(fake, { action: 'network' })).ok).toBe(true)
  })

  test('answers a confirm by accepting it', async () => {
    const fake = await attached()
    emitCdp({
      state: fake.state,
      method: 'Page.javascriptDialogOpening',
      params: { type: 'confirm', message: 'Delete this?' },
    })
    const result = await run(fake, { action: 'dialog', accept: true })
    expect(result.ok).toBe(true)
    expect(result.message).toBe('Accepted the confirm dialog.')
    expect(fake.state.cdpCalls.at(-1)).toMatchObject({
      method: 'Page.handleJavaScriptDialog',
      params: { accept: true },
    })
  })

  test('answers a prompt with text', async () => {
    const fake = await attached()
    emitCdp({
      state: fake.state,
      method: 'Page.javascriptDialogOpening',
      params: { type: 'prompt', message: 'Name?', defaultPrompt: '' },
    })
    const result = await run(fake, { action: 'dialog', accept: true, text: 'Atlas' })
    expect(result.message).toBe('Accepted the prompt dialog with "Atlas".')
  })

  test('dismisses a beforeunload dialog', async () => {
    const fake = await attached()
    emitCdp({
      state: fake.state,
      method: 'Page.javascriptDialogOpening',
      params: { type: 'beforeunload', message: 'Leave?' },
    })
    const result = await run(fake, { action: 'dialog', accept: false })
    expect(result.message).toBe('Dismissed the beforeunload dialog.')
  })

  test('fails a dialog answer when nothing is open', async () => {
    const fake = await attached()
    expect(await run(fake, { action: 'dialog', accept: true })).toEqual({
      ok: false,
      message: 'No dialog is open.',
    })
  })

  test('accepts an alert at once and reports it in the action', async () => {
    const fake = signInContents()
    let fired = false
    fake.state.cdp = (call) => {
      if (call.method === 'Page.getFrameTree')
        return {
          frameTree: { frame: { id: 'F1', loaderId: 'L1', url: fake.state.url } },
        }
      if (call.method === 'Accessibility.getFullAXTree') {
        if (!fired) {
          fired = true
          emitCdp({
            state: fake.state,
            method: 'Page.javascriptDialogOpening',
            params: { type: 'alert', message: 'Saved' },
          })
        }
        return { nodes: [] }
      }
      return {}
    }
    const result = await run(fake, { action: 'click', x: 10, y: 10 })
    expect(result.ok).toBe(true)
    expect(result.message).toContain('An alert said: "Saved"')
    expect(
      fake.state.cdpCalls.some(
        (call) => call.method === 'Page.handleJavaScriptDialog' && call.params.accept === true,
      ),
    ).toBe(true)
  })

  test('settles a running action when a confirm opens, without hanging', async () => {
    const fake = signInContents()
    let fired = false
    fake.state.cdp = (call) => {
      if (call.method === 'Page.getFrameTree')
        return {
          frameTree: { frame: { id: 'F1', loaderId: 'L1', url: fake.state.url } },
        }
      if (call.method === 'Accessibility.getFullAXTree') {
        if (!fired) {
          fired = true
          emitCdp({
            state: fake.state,
            method: 'Page.javascriptDialogOpening',
            params: { type: 'confirm', message: 'Delete this?' },
          })
        }
        return new Promise(() => undefined)
      }
      return {}
    }
    const startedAt = Date.now()
    const result = await run(fake, { action: 'snapshot' })
    expect(result).toEqual({ ok: false, message: dialogLine })
    expect(Date.now() - startedAt).toBeLessThan(2000)
  })
})
