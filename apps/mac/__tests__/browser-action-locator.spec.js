import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { axTree, fakeContents, signInContents } from './browser-action-fixture.js'

const clickAway = (fake) => {
  fake.state.point = { x: 40, y: 60 }
}

const twoButtons = () => {
  const fake = fakeContents({ url: 'https://example.com/app' })
  fake.state.ax = axTree([
    {
      role: 'RootWebArea',
      name: 'Menu',
      backend: 1,
      children: [
        { role: 'button', name: 'Move to service account', backend: 2 },
        { role: 'button', name: 'Move to project', backend: 3 },
        { role: 'link', name: 'Move', backend: 4 },
      ],
    },
  ])
  return fake
}

describe('semantic locators', () => {
  test('clicks a control by its role and name and names the ref it hit', async () => {
    const fake = signInContents()
    clickAway(fake)
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', role: 'button', name: 'Sign in' },
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toMatch(/^Clicked e\d+ \(button "Sign in"\)\.$/)
  })

  test('matches by name alone and ignores case and spacing', async () => {
    const fake = signInContents()
    clickAway(fake)
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', name: '  SIGN   in ' },
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toMatch(/^Clicked e\d+ \(button "Sign in"\)\.$/)
  })

  test('takes a unique substring when nothing matches exactly', async () => {
    const fake = twoButtons()
    clickAway(fake)
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', role: 'button', name: 'service' },
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toContain('button "Move to service account"')
  })

  test('lists the matches instead of guessing when several match', async () => {
    const fake = twoButtons()
    clickAway(fake)
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', role: 'button', name: 'Move to' },
      animate: false,
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('Several controls match button "move to"')
    expect(result.message).toContain('button "Move to service account" @e')
    expect(result.message).toContain('button "Move to project" @e')
    expect(fake.state.inputs).toEqual([])
  })

  test('names what it searched and suggests a snapshot when nothing matches', async () => {
    const fake = signInContents()
    clickAway(fake)
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', role: 'button', name: 'Sign out' },
      animate: false,
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('Nothing on the page matches button "sign out"')
    expect(result.message).toContain('Take a snapshot')
    expect(result.message).toContain('Closest:')
    expect(result.message).toContain('@e')
  })

  test('fills a field located by its role and name', async () => {
    const fake = signInContents()
    fake.state.field = { value: 'new@b.co', length: 8, password: false }
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'fill', role: 'textbox', name: 'Email', text: 'new@b.co' },
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toMatch(/^Filled e\d+: value="new@b.co"\.$/)
  })

  test('scopes a snapshot to a locator', async () => {
    const fake = signInContents()
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'snapshot', role: 'textbox', name: 'Email', full: true },
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(result.message).toContain('textbox "Email"')
    expect(result.message).not.toContain('link "Docs"')
  })

  test('a wait for a locator to leave succeeds when it is already gone', async () => {
    const fake = twoButtons()
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'wait', role: 'dialog', name: 'Saving', gone: true, timeoutMs: 1000 },
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toBe('Waited 0 ms for dialog "saving" to leave.')
  })

  test('a wait for a locator to leave still refuses an ambiguous locator', async () => {
    const fake = twoButtons()
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'wait', role: 'button', name: 'Move to', gone: true, timeoutMs: 1000 },
      animate: false,
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('Several controls match')
  })

  test('a role alone finds the one control of that role', async () => {
    const fake = signInContents()
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'read', role: 'main' },
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toMatch(/^The text of e\d+ \(main\):$/)
  })

  test('a role alone lists the controls when several share it', async () => {
    const fake = twoButtons()
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'click', role: 'button' },
      animate: false,
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('Several controls match button: ')
    expect(result.message).toContain('or add a name.')
  })
})
