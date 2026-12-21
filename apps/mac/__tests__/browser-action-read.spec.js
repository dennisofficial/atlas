import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { READ_CAP, formatRead } from '../browser-action-read.js'
import { fakeContents, signInContents } from './browser-action-fixture.js'

const run = (fake, input) =>
  runBrowserAction({
    webContents: fake.contents,
    input: { tabId: 'tab', ...input },
    animate: false,
  })

describe('reading the page text', () => {
  test('reads the whole page without a ref', async () => {
    const fake = fakeContents()
    fake.state.pageText = 'Alpha\n\n\nBeta  \nGamma'
    const result = await run(fake, { action: 'read' })
    expect(result.ok).toBe(true)
    expect(result.message).toBe('The page text:\nAlpha\n\nBeta\nGamma')
  })

  test('reads one element and names it', async () => {
    const fake = signInContents()
    fake.state.elementText = 'Row one\nRow two'
    const snapshot = await run(fake, { action: 'snapshot' })
    const ref = /button "Sign in" @(e\d+)/.exec(snapshot.message)?.[1]
    const result = await run(fake, { action: 'read', ref })
    expect(result.ok).toBe(true)
    expect(result.message).toContain(`The text of ${ref} (button "Sign in"):`)
    expect(result.message).toContain('Row one\nRow two')
  })

  test('reads an element located by role and name', async () => {
    const fake = signInContents()
    fake.state.elementText = 'Hello there'
    const result = await run(fake, { action: 'read', role: 'button', name: 'Sign in' })
    expect(result.ok).toBe(true)
    expect(result.message).toMatch(/The text of e\d+ \(button "Sign in"\):\nHello there/)
  })

  test('reports an empty element as no visible text', async () => {
    const fake = fakeContents()
    fake.state.pageText = ''
    const result = await run(fake, { action: 'read' })
    expect(result.message).toBe('The page text:\n(no visible text)')
  })
})

describe('reading on past the cap', () => {
  test('skips offset lines and says how many it skipped', async () => {
    const fake = fakeContents()
    fake.state.pageText = ['one', 'two', 'three', 'four'].join('\n')
    const result = await run(fake, { action: 'read', offset: 2 })
    expect(result.message).toBe('The page text:\nthree\nfour\n(2 earlier lines skipped.)')
  })

  test('names the next offset when it truncates', () => {
    const text = Array.from({ length: 200 }, (_, index) => `line ${index}`).join('\n')
    const message = formatRead({ text, cap: 120 })
    expect(message.length).toBeLessThanOrEqual(120 + 200)
    expect(message).toContain('more lines. Read again with offset')
    const next = Number(/offset (\d+) to go on/.exec(message)?.[1])
    expect(next).toBeGreaterThan(0)
    const rest = formatRead({ text, offset: next, cap: 120 })
    expect(rest).toContain(`(${next} earlier lines skipped.)`)
  })

  test('caps a long page near the share a snapshot uses', () => {
    const text = 'x'.repeat(READ_CAP * 2)
    const message = formatRead({ text })
    expect(READ_CAP).toBe(6000)
    expect(message.length).toBeLessThan(READ_CAP + 200)
  })

  test('pages through one very long line without losing any of it', () => {
    const long = Array.from({ length: 12_000 }, (_, index) => String(index % 10)).join('')
    const text = `${long}\nEND`
    const seen = []
    let offset = 0
    for (let page = 0; page < 10; page += 1) {
      const message = formatRead({ text, offset })
      const body = message
        .split('\n')
        .filter((line) => !line.startsWith('(') && line !== 'The page text:')
      seen.push(...body)
      const next = /offset (\d+) to go on/.exec(message)?.[1]
      if (next === undefined) break
      offset = Number(next)
    }
    expect(seen.join('')).toBe(`${long}END`)
  })

  test('keeps the text contiguous when a long line does not fit', () => {
    const text = ['short one', 'y'.repeat(900), 'short two'].join('\n')
    const message = formatRead({ text, cap: 400 })
    expect(message).toContain('short one')
    expect(message).not.toContain('short two')
  })
})
