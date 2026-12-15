import { describe, expect, it } from 'bun:test'

import { isMermaidPath, mermaidInkUrl, mermaidLiveUrl, mermaidSources } from '../mermaid'

describe('mermaid detection', () => {
  it('treats .mmd and .mermaid as diagram files', () => {
    expect(isMermaidPath('flow.mmd')).toBe(true)
    expect(isMermaidPath('flow.mermaid')).toBe(true)
    expect(isMermaidPath('flow.md')).toBe(false)
    expect(isMermaidPath('flow.ts')).toBe(false)
  })

  it('reads a .mmd file as the diagram itself', () => {
    expect(mermaidSources({ path: 'flow.mmd', content: 'flowchart TD\n A-->B' })).toEqual([
      'flowchart TD\n A-->B',
    ])
  })

  it('pulls each mermaid fence out of a markdown file', () => {
    const md =
      '# Title\n\n```mermaid\nflowchart TD\n A-->B\n```\n\ntext\n\n```ts\nconst a = 1\n```\n\n```mermaid\nsequenceDiagram\n A->>B: hi\n```\n'
    expect(mermaidSources({ path: 'doc.md', content: md })).toEqual([
      'flowchart TD\n A-->B',
      'sequenceDiagram\n A->>B: hi',
    ])
  })

  it('finds nothing in a markdown file with no mermaid fence', () => {
    expect(
      mermaidSources({ path: 'doc.md', content: '# Title\n\n```ts\nconst a = 1\n```\n' }),
    ).toEqual([])
  })

  it('ignores a non-markdown, non-mermaid file', () => {
    expect(mermaidSources({ path: 'x.ts', content: 'const a = 1' })).toEqual([])
  })
})

describe('mermaid urls', () => {
  it('encodes the source as plain base64url for mermaid.ink', () => {
    const url = mermaidInkUrl('flowchart TD\n  A[Start] --> B[End]')
    expect(url.startsWith('https://mermaid.ink/img/')).toBe(true)
    expect(url).toContain('?type=png')
    expect(url).toContain('theme=dark')
    // "flowchart TD" -> "Zmxvd2NoYXJ0IFRE" base64url
    expect(url).toContain('Zmxvd2NoYXJ0IFRE')
    expect(url).not.toContain('pako:')
  })

  it('encodes a pako state for mermaid.live', () => {
    const url = mermaidLiveUrl('flowchart TD\n  A-->B')
    expect(url.startsWith('https://mermaid.live/edit#pako:')).toBe(true)
    // round-trips back to the JSON state
    const enc = url.split('#pako:')[1] ?? ''
    const bytes = Buffer.from(enc.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    const state = require('node:zlib').inflateSync(bytes).toString('utf8')
    expect(JSON.parse(state).code).toBe('flowchart TD\n  A-->B')
  })
})

const pngPayload = (source: string): string => {
  const enc = new URL(mermaidInkUrl(source)).pathname.slice('/img/'.length)
  return Buffer.from(enc, 'base64url').toString('utf8')
}

describe('mermaid png label ink', () => {
  it('adds a dark ink to a style statement with a pale fill', () => {
    const source = 'flowchart TD\n  A[Start] --> B[End]\n  style A fill:#ffffcc,stroke:#333'
    expect(pngPayload(source)).toBe(
      'flowchart TD\n  A[Start] --> B[End]\n  style A fill:#ffffcc,stroke:#333,color:#1b1b1b',
    )
  })

  it('adds a dark ink to a classDef statement with a pale fill', () => {
    const source = 'graph LR\n  A --> B\n  classDef pale fill:#ff99ff'
    expect(pngPayload(source)).toBe(
      'graph LR\n  A --> B\n  classDef pale fill:#ff99ff,color:#1b1b1b',
    )
  })

  it('keeps the trailing semicolon and indentation of the statement', () => {
    const source = 'flowchart TD\n    style A fill:#ffff99;'
    expect(pngPayload(source)).toBe('flowchart TD\n    style A fill:#ffff99,color:#1b1b1b;')
  })

  it('inks several statements that share a line', () => {
    const source = 'flowchart TD\n  style A fill:#ffffcc; style B fill:#ccffff'
    expect(pngPayload(source)).toBe(
      'flowchart TD\n  style A fill:#ffffcc,color:#1b1b1b; style B fill:#ccffff,color:#1b1b1b',
    )
  })

  it('falls back to black when the dark ink misses the ratio', () => {
    const source = 'flowchart TD\n  style A fill:#808080'
    expect(pngPayload(source)).toBe('flowchart TD\n  style A fill:#808080,color:#000000')
  })

  it('leaves a fill the theme already reads alone', () => {
    const source = 'flowchart TD\n  A --> B\n  classDef dark fill:#1b1b1b'
    expect(pngPayload(source)).toBe(source)
  })

  it('leaves an authored color alone', () => {
    const source = 'flowchart TD\n  style A fill:#ffffcc,color:#b00020'
    expect(pngPayload(source)).toBe(source)
  })

  it('leaves transparent and unknown fills alone', () => {
    const source =
      'flowchart TD\n  style A fill:transparent\n  style B fill:none\n  style C fill:url(#p)'
    expect(pngPayload(source)).toBe(source)
  })

  it('leaves rgba fills that are not opaque alone', () => {
    const source = 'flowchart TD\n  style A fill:rgba(255,255,204,0.4)'
    expect(pngPayload(source)).toBe(source)
  })

  it('leaves a non-flowchart diagram alone', () => {
    const source = 'sequenceDiagram\n  A->>B: hi'
    expect(pngPayload(source)).toBe(source)
  })

  it('leaves comments, quoted text and node shape syntax untouched', () => {
    const source = [
      'flowchart TD',
      '  %% style A fill:#ffffcc',
      '  A["Start (now)"] --> B[End]',
      '  style B fill:#ffffcc',
    ].join('\n')
    expect(pngPayload(source)).toBe(
      [
        'flowchart TD',
        '  %% style A fill:#ffffcc',
        '  A["Start (now)"] --> B[End]',
        '  style B fill:#ffffcc,color:#1b1b1b',
      ].join('\n'),
    )
  })

  it('does not style text inside quoted labels', () => {
    const source = 'flowchart LR\n A["Example; style Z fill:#fdd; example"] --> B'
    expect(pngPayload(source)).toBe(source)
  })

  it('leaves the mermaid.live source untouched', () => {
    const source = 'flowchart TD\n  style A fill:#ffffcc'
    const enc = mermaidLiveUrl(source).split('#pako:')[1] ?? ''
    const bytes = Buffer.from(enc.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    const state = JSON.parse(require('node:zlib').inflateSync(bytes).toString('utf8'))
    expect(state.code).toBe(source)
  })
})
