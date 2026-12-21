import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { CLICK_LEAD_MS, MOVE_LEAD_MS } from '../browser-action-input.js'
import { NAVIGATION_WINDOW_MS } from '../browser-action-settle.js'
import { signInContents } from './browser-action-fixture.js'

const run = ({ fake, input, animate }) =>
  runBrowserAction({ webContents: fake.contents, input, animate })

const timed = async ({ fake, animate }) => {
  const startedAt = Date.now()
  const result = await run({ fake, input: { action: 'click', x: 10, y: 20 }, animate })
  return { elapsed: Date.now() - startedAt, result }
}

describe('the click latency budget', () => {
  test('keeps the fixed delays of a presented click under 450 ms', () => {
    expect(MOVE_LEAD_MS).toBeLessThanOrEqual(150)
    expect(CLICK_LEAD_MS).toBeLessThanOrEqual(40)
    expect(NAVIGATION_WINDOW_MS).toBeLessThanOrEqual(300)
    expect(MOVE_LEAD_MS + CLICK_LEAD_MS).toBeLessThanOrEqual(200)
    expect(MOVE_LEAD_MS + CLICK_LEAD_MS + NAVIGATION_WINDOW_MS).toBeLessThanOrEqual(450)
  })

  test('leaves the visual cursor lead in place for a presented tab', async () => {
    const presented = signInContents()
    const background = signInContents()
    const shown = await timed({ fake: presented, animate: true })
    const hidden = await timed({ fake: background, animate: false })
    expect(shown.result.ok).toBe(true)
    expect(hidden.result.ok).toBe(true)
    expect(presented.state.inputs.map((event) => event.type)).toContain('mouseMove')
    expect(shown.elapsed - hidden.elapsed).toBeGreaterThanOrEqual(MOVE_LEAD_MS + CLICK_LEAD_MS - 60)
    expect(shown.elapsed).toBeLessThan(900)
  })

  test('spends no lead delay on a background tab', async () => {
    const fake = signInContents()
    const { elapsed, result } = await timed({ fake, animate: false })
    expect(result.ok).toBe(true)
    expect(elapsed).toBeLessThan(900)
    expect(elapsed).toBeLessThanOrEqual(MOVE_LEAD_MS + CLICK_LEAD_MS + NAVIGATION_WINDOW_MS + 500)
  })
})
