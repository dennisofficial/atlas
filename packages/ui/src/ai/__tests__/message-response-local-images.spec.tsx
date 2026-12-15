import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { MessageResponse, type LocalFileProps, type LocalImageProps } from '../message-response'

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

  it('routes a sandbox: absolute alias and keeps the exact destination', () => {
    for (const [markdown, destination] of [
      [
        '![choose](sandbox:/atlas/home/context/artifacts/choose.png)',
        'sandbox:/atlas/home/context/artifacts/choose.png',
      ],
      [
        '![join](sandbox:///atlas/home/context/artifacts/join.png)',
        'sandbox:///atlas/home/context/artifacts/join.png',
      ],
    ] as const) {
      const html = render(markdown)

      expect(html).toContain(`data-local-image="${destination}"`)
      expect(html).not.toContain('<img')
    }
  })

  it('keeps a sandbox authority and a sandbox relative path off the local renderer', () => {
    for (const destination of ['sandbox://host/a.png', 'sandbox:rel/a.png']) {
      const html = render(`![x](${destination})`)

      expect(html).not.toContain('data-local-image')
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

function StubLocalFile({ path, children }: LocalFileProps) {
  return <span data-local-file={path}>{children}</span>
}

const renderCaptured = (markdown: string) =>
  renderToStaticMarkup(
    <MessageResponse localImage={StubLocalImage} localFile={StubLocalFile} cacheAllImages>
      {markdown}
    </MessageResponse>,
  )

describe('MessageResponse cached captures', () => {
  it('routes a reference image without touching the https link that shares its definition', () => {
    const html = renderCaptured(
      [
        '![chart][shot]',
        '',
        '[the same report][shot]',
        '',
        '[shot]: https://example.com/shot.png',
      ].join('\n'),
    )

    expect(html).toContain('data-local-image="https://example.com/shot.png"')
    expect(html).toContain('href="https://example.com/shot.png"')
    expect(html).not.toContain('<img')
  })

  it('routes remote and data images to the capture component', () => {
    const html = renderCaptured(
      '![logo](https://example.com/logo.png)\n\n![inline](data:image/png;base64,AAAA)',
    )

    expect(html).toContain('data-local-image="https://example.com/logo.png"')
    expect(html).toContain('data-local-image="data:image/png;base64,AAAA"')
    expect(html).not.toContain('<img')
  })

  it('routes a reference-style file link through the local file component', () => {
    const html = renderCaptured('[cpu benchmark][report]\n\n[report]: file:///tmp/cpu.md')

    expect(html).toContain('data-local-file="file:///tmp/cpu.md"')
    expect(html).toContain('cpu benchmark')
  })

  it('keeps an unsafe link filtered and an external link normal', () => {
    const html = renderCaptured(
      '[unsafe](javascript:alert(1)) and [docs](https://docs.byatlas.dev)',
    )

    expect(html).not.toContain('javascript:alert(1)')
    expect(html).toContain('href="https://docs.byatlas.dev/"')
  })

  it('leaves a remote image on the default renderer without the capture flag', () => {
    const html = renderToStaticMarkup(
      <MessageResponse localImage={StubLocalImage}>
        {'![logo](https://example.com/logo.png)'}
      </MessageResponse>,
    )

    expect(html).toContain('src="https://example.com/logo.png"')
    expect(html).not.toContain('data-local-image')
  })
})
