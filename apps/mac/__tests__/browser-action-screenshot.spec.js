import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { fakeContents, fakeImage } from './browser-action-fixture.js'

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
