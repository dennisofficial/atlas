import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { fakeContents, signInContents } from './browser-action-fixture.js'

describe('browser action dispatch', () => {
  test('reports a missing tab', async () => {
    expect(await runBrowserAction({ input: { action: 'click', x: 1, y: 1 } })).toEqual({
      ok: false,
      message: 'The browser tab is not available',
    })
  })

  test('reports a destroyed tab', async () => {
    const { contents, state } = fakeContents()
    state.destroyed = true
    const result = await runBrowserAction({ webContents: contents, input: { action: 'inspect' } })
    expect(result).toEqual({ ok: false, message: 'The browser tab is not available' })
  })

  test('leaves tabs to the bridge', async () => {
    const { contents } = fakeContents()
    const result = await runBrowserAction({ webContents: contents, input: { action: 'tabs' } })
    expect(result).toEqual({ ok: false, message: 'Tabs is resolved by the bridge' })
  })

  test('rejects an unsupported action', async () => {
    const { contents } = fakeContents()
    const result = await runBrowserAction({ webContents: contents, input: { action: 'eval' } })
    expect(result).toEqual({ ok: false, message: 'That browser action is not supported' })
  })

  test('reports the page an open landed on, with no tab to choose', async () => {
    const { contents } = signInContents()
    const result = await runBrowserAction({ webContents: contents, input: { action: 'open' } })

    expect(result.ok).toBe(true)
    expect(result.message.startsWith('Now on Sign in — https://example.org/login')).toBe(true)
    expect(result.message).toContain('link "Docs" @e3')
    expect(result.host).toBe('example.org')
  })
})
