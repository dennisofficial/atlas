import { describe, expect, test } from 'bun:test'

import { runPageAction } from '../browser-action.js'
import { fakePage, fakeCapture } from './browser-action-fixture.js'

describe('screenshot', () => {
  test('returns a JPEG at the CSS viewport size', async () => {
    const { page, state } = fakePage({ size: { width: 800, height: 450 } })
    const shot = fakeCapture()
    state.capture = shot.capture
    const result = await runPageAction({
      page,
      input: { action: 'screenshot' },
    })
    expect(result.ok).toBe(true)
    expect(result.message).toBe('Captured 800x450 viewport')
    expect(shot.state.size).toEqual({ width: 800, height: 450 })
    expect(shot.state.quality).toBe(80)
    expect(result.jpeg).toBe(Buffer.from('jpeg-bytes').toString('base64'))
  })

  test('rejects a capture too large for the Mac link instead of disconnecting it', async () => {
    const { page, state } = fakePage({ size: { width: 1600, height: 1200 } })
    state.capture = async () => Buffer.alloc(7 * 1024 * 1024)
    const result = await runPageAction({
      page,
      input: { action: 'screenshot' },
    })
    expect(result.ok).toBe(false)
    expect(result.jpeg).toBeUndefined()
  })

  test('reports an empty capture', async () => {
    const { page, state } = fakePage()
    state.capture = async () => undefined
    const result = await runPageAction({
      page,
      input: { action: 'screenshot' },
    })
    expect(result).toEqual({ ok: false, message: 'The page could not be captured' })
  })

  test('reports a failed capture', async () => {
    const { page, state } = fakePage()
    state.capture = async () => {
      throw new Error('capture failed')
    }
    const result = await runPageAction({
      page,
      input: { action: 'screenshot' },
    })
    expect(result).toEqual({ ok: false, message: 'The page could not be captured' })
  })
})
