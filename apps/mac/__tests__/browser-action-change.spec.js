import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { newDocumentOf } from '../browser-action-settle.js'
import {
  axTree,
  fakeContents,
  methodCallsOf,
  signInAx,
  signInContents,
} from './browser-action-fixture.js'

const afterButton = () =>
  axTree([
    {
      role: 'RootWebArea',
      name: 'Sign in',
      backend: 1,
      children: [
        { role: 'heading', name: 'Welcome back', backend: 2, props: { level: 1 } },
        {
          role: 'navigation',
          name: '',
          backend: 3,
          children: [
            { role: 'link', name: 'Docs', backend: 4 },
            { role: 'link', name: 'Pricing', backend: 5 },
          ],
        },
        {
          role: 'main',
          name: '',
          backend: 6,
          children: [
            { role: 'StaticText', name: 'Atlas loads MCP servers from …', backend: 7 },
            {
              role: 'textbox',
              name: 'Email',
              value: 'a@b.co',
              backend: 8,
              props: { required: 'true' },
            },
            { role: 'checkbox', name: 'Remember me', backend: 9, props: { checked: 'false' } },
            { role: 'button', name: 'Continue', backend: 10 },
          ],
        },
      ],
    },
  ])

describe('what changed', () => {
  test('reports lines that arrived and left on the same document', async () => {
    const { contents, state } = signInContents()
    state.afterAx = afterButton()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 10 },
    })
    expect(result.message).toBe(
      [
        'Clicked 10, 10.',
        'New on the page:',
        '- button "Continue" @e7',
        '1 line left the page.',
      ].join('\n'),
    )
  })

  test('keeps the ref of a node that stayed on the page', async () => {
    const { contents, state } = signInContents()
    state.afterAx = signInAx()
    const first = await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    const second = await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    expect(second.message).toBe(first.message)
  })

  test('reads a new document again once a blank app has painted', async () => {
    const { contents, state } = fakeContents({ url: 'https://example.org/app' })
    state.ax = []
    state.world = (call) => {
      if (call.name !== 'quietWhenSettled')
        return call.name === 'atlasStamp' ? { url: state.url, mutations: 0, nodes: 10 } : null
      state.ax = signInAx()
      return { quiet: true }
    }
    const message = await newDocumentOf({ webContents: contents })
    expect(message).toContain('button "Sign in"')
    expect(message).not.toContain('(no readable content)')
  })

  test('falls back to a fresh snapshot when most of the page changed', async () => {
    const { contents, state } = signInContents()
    state.afterAx = axTree([
      {
        role: 'RootWebArea',
        name: 'Settings',
        backend: 1,
        children: [{ role: 'heading', name: 'Settings', backend: 2, props: { level: 1 } }],
      },
    ])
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

describe('the baseline cache', () => {
  test('a snapshot is the baseline of the next action when the page has not mutated', async () => {
    const fake = signInContents()
    await runBrowserAction({ webContents: fake.contents, input: { action: 'snapshot' } })
    const before = methodCallsOf(fake.state, 'Accessibility.getFullAXTree').length
    await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', x: 10, y: 10 },
    })
    const during = methodCallsOf(fake.state, 'Accessibility.getFullAXTree').length - before
    expect(during).toBe(1)
  })

  test('reads the page again once a mutation lands between actions', async () => {
    const fake = signInContents()
    await runBrowserAction({ webContents: fake.contents, input: { action: 'snapshot' } })
    fake.state.stamp = { url: fake.state.url, mutations: 3, nodes: 10 }
    const before = methodCallsOf(fake.state, 'Accessibility.getFullAXTree').length
    await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', x: 10, y: 10 },
    })
    const during = methodCallsOf(fake.state, 'Accessibility.getFullAXTree').length - before
    expect(during).toBe(2)
  })

  test('reads the page again when the URL changed', async () => {
    const fake = signInContents()
    await runBrowserAction({ webContents: fake.contents, input: { action: 'snapshot' } })
    fake.state.stamp = { url: 'https://example.org/elsewhere', mutations: 0, nodes: 10 }
    const before = methodCallsOf(fake.state, 'Accessibility.getFullAXTree').length
    await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', x: 10, y: 10 },
    })
    const during = methodCallsOf(fake.state, 'Accessibility.getFullAXTree').length - before
    expect(during).toBe(2)
  })
})
