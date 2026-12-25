import { describe, expect, test } from 'bun:test'

import { browserResultSchema } from '@dltech/atlas-protocol/mac-link'

import { click, harness } from './browser-fixture.js'

const LOGGED = {
  ok: true,
  message: 'Now on Example.\nConsole errors:\n- [error] boom',
  observeLines: ['Console errors:', '- [error] boom'],
}

describe('the answer of a browser action', () => {
  test('is readable on the other side of the link when the page logged an error', async () => {
    const h = harness({ run: async () => LOGGED })

    const parsed = browserResultSchema.safeParse(await h.execute(click()))

    expect(parsed.success).toBe(true)
    expect(parsed.data).toEqual({
      ok: true,
      message: LOGGED.message,
      tabId: 'tab-1',
      host: 'a.example',
    })
  })

  test('is readable when an opened page showed an alert', async () => {
    const h = harness({
      run: async () => ({
        ok: true,
        message: 'Now on Example.\nAn alert said: "hi"',
        observeLines: ['An alert said: "hi"'],
      }),
      openTab: async ({ sessionId, url }) => h.registry.openBackground({ sessionId, url }),
    })

    const parsed = browserResultSchema.safeParse(
      await h.execute({
        sessionId: 's1',
        callId: 'c1',
        input: { action: 'open', url: 'https://c.example/' },
      }),
    )

    expect(parsed.success).toBe(true)
    expect(parsed.data.ok).toBe(true)
    expect(parsed.data.message).toContain('An alert said: "hi"')
  })

  test('is readable when the last step of a batch logged an error', async () => {
    const h = harness({ run: async () => LOGGED })

    const parsed = browserResultSchema.safeParse(
      await h.execute({
        sessionId: 's1',
        callId: 'c1',
        input: { action: 'batch', tabId: 'tab-1', steps: [{ action: 'click', ref: 'e1' }] },
      }),
    )

    expect(parsed.success).toBe(true)
    expect(parsed.data.message).toContain('- [error] boom')
  })
})
