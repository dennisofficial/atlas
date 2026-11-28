import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { ChatSpacer } from '../chat-internals/spacer'

describe('Chat top inset', () => {
  it('adds the overlay inset to the existing scroll spacer', () => {
    const html = renderToStaticMarkup(<ChatSpacer inset="3.5rem" />)
    expect(html).toContain('class="h-3"')
    expect(html).toContain('height:calc(0.75rem + 3.5rem)')
  })

  it('keeps the default first and last spacers unchanged', () => {
    expect(renderToStaticMarkup(<ChatSpacer />)).toBe('<div class="h-3"></div>')
  })
})
