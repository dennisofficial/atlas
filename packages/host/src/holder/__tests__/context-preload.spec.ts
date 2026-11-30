import { describe, expect, it } from 'bun:test'

import { preloadModelContext } from '../context-preload'

describe('preloadModelContext', () => {
  it('starts the model context load without waiting for it', () => {
    let started = 0
    preloadModelContext({
      loopsReady: () => {
        started += 1
        return new Promise(() => undefined)
      },
    })

    expect(started).toBe(1)
  })

  it('swallows a failed load so the turn reports it when it reads the context', async () => {
    preloadModelContext({ loopsReady: () => Promise.reject(new Error('read failed')) })
    await new Promise((resolve) => setImmediate(resolve))
  })

  it('does nothing before the record is open', () => {
    expect(() => preloadModelContext(undefined)).not.toThrow()
  })
})
