import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { fakeContents, fakeImage, signInContents } from './browser-action-fixture.js'

describe('snapshot', () => {
  test('lists controls, headings and landmarks with refs', async () => {
    const { contents } = signInContents()
    const result = await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    expect(result.ok).toBe(true)
    expect(result.message).toBe(
      [
        'Page: Sign in',
        'URL: https://example.org/login',
        '- heading "Welcome back" [h1]',
        '- navigation @e2',
        '  - link "Docs" @e3',
        '  - link "Pricing" @e4',
        '- main @e5',
        '  - textbox "Email" @e8 value="a@b.co" required',
        '  - checkbox "Remember me" @e9 unchecked',
        '  - button "Sign in" @e10 disabled',
      ].join('\n'),
    )
    expect(result.message).not.toContain('Atlas loads MCP servers')
  })

  test('adds page text in full view and scopes to a ref', async () => {
    const { contents, state } = signInContents()
    const full = await runBrowserAction({
      webContents: contents,
      input: { action: 'snapshot', full: true },
    })
    expect(full.message).toContain('text: Atlas loads MCP servers')
    const scoped = await runBrowserAction({
      webContents: contents,
      input: { action: 'snapshot', ref: '@e5', full: true },
    })
    expect(scoped.ok).toBe(true)
    expect(state.worldCalls.at(-1)).toEqual({ name: 'snapshotWalker', args: ['e5'] })
  })

  test('keeps inspect working as an alias of snapshot', async () => {
    const { contents } = signInContents()
    const result = await runBrowserAction({ webContents: contents, input: { action: 'inspect' } })
    expect(result.message).toBe(
      (await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })).message,
    )
  })

  test('reports the scroll position and an empty page', async () => {
    const { contents, state } = signInContents([])
    state.scrollMax = 900
    const result = await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    expect(result.message).toContain('Scrolled 0 of 900')
    expect(result.message).toContain('(no readable content)')
  })

  test('reports a ref that left the page and malformed page data', async () => {
    const { contents, state } = signInContents()
    state.world = () => ({ missing: true })
    const gone = await runBrowserAction({
      webContents: contents,
      input: { action: 'snapshot', ref: 'e7' },
    })
    expect(gone).toEqual({
      ok: false,
      message: 'Ref e7 is no longer on the page. Take a new snapshot.',
    })

    state.world = () => 'not-an-object'
    const broken = await runBrowserAction({
      webContents: contents,
      input: { action: 'snapshot' },
    })
    expect(broken).toEqual({ ok: false, message: 'The page could not be read' })
  })

  test('fails when the page cannot run the walker', async () => {
    const { contents } = fakeContents()
    contents.executeJavaScriptInIsolatedWorld = () => Promise.reject(new Error('no world'))
    const result = await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    expect(result).toEqual({ ok: false, message: 'The page could not be read' })
  })
})

describe('screenshot', () => {
  test('returns a JPEG resized to the CSS viewport', async () => {
    const { contents, state } = fakeContents({ size: { width: 800, height: 450 } })
    const shot = fakeImage({ width: 1600, height: 900 })
    state.capture = async () => shot.image
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'screenshot' },
    })
    expect(result.ok).toBe(true)
    expect(result.message).toBe('Captured 800x450 viewport')
    expect(shot.state.resized).toEqual({ width: 800, height: 450 })
    expect(shot.state.quality).toBe(80)
    expect(result.jpeg).toBe(Buffer.from('jpeg-bytes').toString('base64'))
  })

  test('keeps a capture already at CSS size', async () => {
    const { contents, state } = fakeContents({ size: { width: 800, height: 600 } })
    const shot = fakeImage({ width: 800, height: 600 })
    state.capture = async () => shot.image
    await runBrowserAction({ webContents: contents, input: { action: 'screenshot' } })
    expect(shot.state.resized).toBeUndefined()
  })

  test('rejects a capture too large for the Mac link instead of disconnecting it', async () => {
    const { contents, state } = fakeContents({ size: { width: 1600, height: 1200 } })
    const { image } = fakeImage()
    image.toJPEG = () => Buffer.alloc(7 * 1024 * 1024)
    state.capture = async () => image
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'screenshot' },
    })
    expect(result.ok).toBe(false)
    expect(result.jpeg).toBeUndefined()
  })

  test('reports an empty capture', async () => {
    const { contents, state } = fakeContents()
    state.capture = async () => ({
      isEmpty: () => true,
      getSize: () => ({ width: 0, height: 0 }),
    })
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'screenshot' },
    })
    expect(result).toEqual({ ok: false, message: 'The page could not be captured' })
  })

  test('reports a failed capture', async () => {
    const { contents, state } = fakeContents()
    state.capture = async () => {
      throw new Error('capture failed')
    }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'screenshot' },
    })
    expect(result).toEqual({ ok: false, message: 'The page could not be captured' })
  })
})
