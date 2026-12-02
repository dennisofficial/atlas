import { describe, expect, it } from 'bun:test'

import {
  localFilePathOf,
  localImagePathOf,
  remarkLocalCaptures,
  remarkLocalSources,
} from '../internal/markdown-local-images'

type Node = {
  type: string
  url?: string
  identifier?: string
  children?: Node[]
}

const transform = (root: Node, cacheAllImages = false): Node[] => {
  const plugin = cacheAllImages ? remarkLocalCaptures : remarkLocalSources
  plugin()(root)
  return root.children ?? []
}

const nodeAt = (children: Node[], index: number): Node => {
  const node = children[index]
  if (node === undefined) throw new Error(`no node at ${index}`)
  return node
}

const sharedDefinition = (): Node => ({
  type: 'root',
  children: [
    { type: 'definition', identifier: 'chart', url: 'file:///tmp/cpu-benchmark.md' },
    { type: 'imageReference', identifier: 'chart', children: [] },
    { type: 'linkReference', identifier: 'chart', children: [] },
    { type: 'link', url: 'javascript:alert(1)' },
    { type: 'link', url: 'https://example.com/a.md' },
    { type: 'image', url: './shot.png' },
  ],
})

describe('remarkLocalSources', () => {
  it('routes a reference image and link per kind and leaves the definition alone', () => {
    const children = transform(sharedDefinition())
    const image = nodeAt(children, 1)
    const link = nodeAt(children, 2)

    expect(image.type).toBe('image')
    expect(localImagePathOf(image.url)).toBe('file:///tmp/cpu-benchmark.md')
    expect(link.type).toBe('link')
    expect(localFilePathOf(link.url)).toBe('file:///tmp/cpu-benchmark.md')
    expect(nodeAt(children, 0)).toEqual({
      type: 'definition',
      identifier: 'chart',
      url: 'file:///tmp/cpu-benchmark.md',
    })
  })

  it('leaves remote unsafe and unknown schemes alone', () => {
    const children = transform(sharedDefinition())
    expect(nodeAt(children, 3).url).toBe('javascript:alert(1)')
    expect(nodeAt(children, 4).url).toBe('https://example.com/a.md')

    const [unknown] = transform({ type: 'root', children: [{ type: 'link', url: 'smb://x/a' }] })
    expect(unknown?.url).toBe('smb://x/a')
  })

  it('routes an inline local image source', () => {
    const children = transform(sharedDefinition())
    expect(localImagePathOf(nodeAt(children, 5).url)).toBe('./shot.png')
  })

  it('keeps a remote image on its own url unless the surface caches every image', () => {
    const root = (): Node => ({
      type: 'root',
      children: [{ type: 'image', url: 'https://example.com/logo.png' }],
    })

    expect(nodeAt(transform(root()), 0).url).toBe('https://example.com/logo.png')
    expect(localImagePathOf(nodeAt(transform(root(), true), 0).url)).toBe(
      'https://example.com/logo.png',
    )
  })

  it('routes http data avatar and blob images when every image is cached', () => {
    for (const url of [
      'http://example.com/a.png',
      'data:image/png;base64,AAAA',
      'blob:https://example.com/1',
    ]) {
      const children = transform({ type: 'root', children: [{ type: 'image', url }] }, true)
      expect(localImagePathOf(nodeAt(children, 0).url)).toBe(url)
    }
  })

  it('never routes script or non-image data urls', () => {
    for (const url of ['javascript:alert(1)', 'vbscript:msgbox(1)', 'data:text/html;base64,AAAA']) {
      const children = transform({ type: 'root', children: [{ type: 'image', url }] }, true)
      expect(nodeAt(children, 0).url).toBe(url)
    }
  })

  it('keeps an unresolved reference', () => {
    const children = transform({
      type: 'root',
      children: [{ type: 'imageReference', identifier: 'missing' }],
    })
    expect(nodeAt(children, 0).type).toBe('imageReference')
    expect(nodeAt(children, 0).url).toBeUndefined()
  })

  it('routes a shared definition per kind when every image is cached', () => {
    const children = transform(
      {
        type: 'root',
        children: [
          { type: 'definition', identifier: 'shot', url: 'https://example.com/shot.png' },
          { type: 'imageReference', identifier: 'shot' },
          { type: 'linkReference', identifier: 'shot' },
        ],
      },
      true,
    )

    expect(localImagePathOf(nodeAt(children, 1).url)).toBe('https://example.com/shot.png')
    expect(nodeAt(children, 2).type).toBe('linkReference')
    expect(nodeAt(children, 2).url).toBeUndefined()
  })
})
