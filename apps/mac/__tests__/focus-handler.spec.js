import { describe, expect, it } from 'bun:test'

import { createFocusHandler } from '../notification-clicks.js'

describe('the focus handler', () => {
  const windowOf = (overrides = {}) => {
    const calls = []
    return {
      calls,
      isDestroyed: () => false,
      isMinimized: () => true,
      restore: () => calls.push('restore'),
      show: () => calls.push('show'),
      focus: () => calls.push('focus'),
      ...overrides,
    }
  }

  it('brings the window that asked to the front', () => {
    const win = windowOf()
    const shown = []
    const handle = createFocusHandler({
      app: { show: () => shown.push('app') },
      windowOf: (sender) => (sender === 'contents' ? win : null),
    })

    handle({ sender: 'contents' })

    expect(shown).toEqual(['app'])
    expect(win.calls).toEqual(['restore', 'show', 'focus'])
  })

  it('does nothing when the sender has no window or the window is gone', () => {
    const shown = []
    const app = { show: () => shown.push('app') }
    createFocusHandler({ app, windowOf: () => null })({ sender: 'x' })
    createFocusHandler({ app, windowOf: () => windowOf({ isDestroyed: () => true }) })({
      sender: 'x',
    })

    expect(shown).toEqual([])
  })
})
