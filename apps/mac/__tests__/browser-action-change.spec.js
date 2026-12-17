import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { fakeContents, signInContents, signInItems } from './browser-action-fixture.js'

describe('what changed', () => {
  test('reports lines that arrived and left on the same document', async () => {
    const { contents, state } = signInContents()
    state.afterItems = [
      ...signInItems.slice(0, -1),
      { depth: 1, kind: 'control', line: 'button "Continue" @e12' },
    ]
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 10 },
    })
    expect(result.message).toBe(
      [
        'Clicked 10, 10.',
        'New on the page:',
        '- button "Continue" @e12',
        '1 line left the page.',
      ].join('\n'),
    )
  })

  test('falls back to a fresh snapshot when most of the page changed', async () => {
    const { contents, state } = signInContents()
    state.afterItems = [{ depth: 0, kind: 'heading', line: 'heading "Settings" [h1]' }]
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 10 },
    })
    expect(result.message).toBe('Clicked 10, 10.\nThe page changed:\n- heading "Settings" [h1]')
  })

  test('reports an SPA route change', async () => {
    const { contents, state } = signInContents()
    state.afterUrl = 'https://example.org/settings'
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 10 },
    })
    expect(result.message.split('\n')[1]).toBe('URL: https://example.org/settings')
  })

  test('sees a navigation that starts during the action dispatch', async () => {
    const { contents, state } = fakeContents({ url: 'https://example.com/next' })
    state.navigateOn = 'main'
    state.title = 'Next page'
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 10 },
    })
    expect(result.message).toBe(
      'Clicked 10, 10.\nNow on Next page — https://example.com/next\n(no readable content)',
    )
  })

  test('says nothing changed when the page is the same', async () => {
    const { contents } = signInContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 10 },
    })
    expect(result.message).toBe('Clicked 10, 10.\nNothing on the page changed.')
  })
})
