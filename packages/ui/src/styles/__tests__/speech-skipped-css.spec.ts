import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

const css = readFileSync(`${import.meta.dirname}/../base.css`, 'utf8')

beforeAll(() => {
  GlobalRegistrator.register()
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

function selectorsOfRulesContaining(declaration: string): string[] {
  const selectors: string[] = []
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const [, selector = '', body = ''] = match
    if (body.includes(declaration)) selectors.push(selector.trim())
  }
  return selectors
}

function segmentElement(kind: string): HTMLElement {
  const element = document.createElement(kind === 'prose' ? 'span' : 'div')
  element.setAttribute('data-speech-key', `${kind}#0`)
  element.setAttribute('data-speech-kind', kind)
  element.setAttribute('data-speech-state', 'active')
  return element
}

const matchesAny = (args: { element: HTMLElement; selectors: string[] }): boolean =>
  args.selectors.some((selector) =>
    args.element.matches(selector.replace(/::after$/, '').replace(/::before$/, '')),
  )

describe('base.css read-aloud skipped segment', () => {
  const badgeSelectors = selectorsOfRulesContaining('content: "Skipped"')
  const outlineSelectors = selectorsOfRulesContaining('outline: 1px solid')

  test('defines the badge and the outline', () => {
    expect(badgeSelectors.length).toBeGreaterThan(0)
    expect(outlineSelectors.length).toBeGreaterThan(0)
  })

  test('badges and outlines a code block, a table and a diagram while it is read', () => {
    for (const kind of ['code', 'table', 'diagram']) {
      expect(matchesAny({ element: segmentElement(kind), selectors: badgeSelectors })).toBe(true)
      expect(matchesAny({ element: segmentElement(kind), selectors: outlineSelectors })).toBe(true)
    }
  })

  test('never badges or outlines the sentence being read', () => {
    const sentence = segmentElement('prose')
    expect(matchesAny({ element: sentence, selectors: badgeSelectors })).toBe(false)
    expect(matchesAny({ element: sentence, selectors: outlineSelectors })).toBe(false)
  })
})
