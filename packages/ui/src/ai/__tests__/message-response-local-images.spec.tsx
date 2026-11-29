import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { MessageResponse, type LocalImageProps } from '../message-response'

function StubLocalImage({ path, alt }: LocalImageProps) {
  return <span data-local-image={path}>{alt}</span>
}

const render = (markdown: string, withLocal = true) =>
  renderToStaticMarkup(
    withLocal ? (
      <MessageResponse localImage={StubLocalImage}>{markdown}</MessageResponse>
    ) : (
      <MessageResponse>{markdown}</MessageResponse>
    ),
  )

describe('MessageResponse local images', () => {
  it('hands an absolute sandbox path to the local image component', () => {
    const html = render('![A1 mockup](</atlas/home/sessions/s1/context/artifacts/a 1.png>)')

    expect(html).toContain('data-local-image="/atlas/home/sessions/s1/context/artifacts/a 1.png"')
    expect(html).toContain('A1 mockup')
    expect(html).not.toContain('<img')
  })

  it('hands a context variable path to the local image component', () => {
    for (const path of ['$ATLAS_CONTEXT_DIR/artifacts/a1.png', '${ATLAS_CONTEXT_DIR}/b.png']) {
      const html = render(`![shot](<${path}>)`)

      expect(html).toContain(`data-local-image="${path}"`)
    }
  })

  it('keeps a web image on the default renderer', () => {
    const html = render('![logo](https://example.com/logo.png)')

    expect(html).toContain('src="https://example.com/logo.png"')
    expect(html).not.toContain('data-local-image')
  })

  it('leaves sandbox paths untouched without a local image component', () => {
    const html = render('![A1](/atlas/home/sessions/s1/context/a1.png)', false)

    expect(html).toContain('src="/atlas/home/sessions/s1/context/a1.png"')
  })
})
