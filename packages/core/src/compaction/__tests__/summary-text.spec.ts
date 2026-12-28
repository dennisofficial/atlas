import { describe, expect, test } from 'bun:test'

import { CARRIED_REQUEST_HEADING, summaryPartsOf, withCarriedRequest } from '../summary-text'

describe('summaryPartsOf', () => {
  test('keeps Markdown intact if nothing was appended', () => {
    const summary = `## Plan\n\nThe heading is “${CARRIED_REQUEST_HEADING}”`
    expect(summaryPartsOf(withCarriedRequest({ summary, carried: [] }))).toEqual({
      markdown: summary,
    })
  })

  test('separates the entire exchange, including literal Markdown and another copy of the heading', () => {
    const summary = '**Current work**\n\n- Fix the parser'
    const carried = [
      'Atlas: Which syntax?',
      `Operator: **keep** [brackets] and \`ticks\`\n\n${CARRIED_REQUEST_HEADING}\n\n# title\n\`\`\``,
    ]
    const text = withCarriedRequest({ summary, carried })
    expect(summaryPartsOf(text)).toEqual({
      markdown: summary,
      verbatim: [CARRIED_REQUEST_HEADING, ...carried].join('\n\n'),
    })
  })
})
