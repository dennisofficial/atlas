import { describe, expect, it } from 'bun:test'

import { contextFileNodesOf } from '../details/context-file-nodes'

const paths = (files: readonly string[]) => files.map((path) => ({ path }))

describe('contextFileNodesOf', () => {
  it('nests mirrored files under their directories', () => {
    expect(contextFileNodesOf({ files: paths(['sections/01-store.md', 'plan.md']) })).toEqual([
      {
        name: 'sections',
        path: 'sections',
        children: [{ name: '01-store.md', path: 'sections/01-store.md' }],
      },
      { name: 'plan.md', path: 'plan.md' },
    ])
  })

  it('gives a directory entry its children and a leaf none', () => {
    const nodes = contextFileNodesOf({ files: paths(['a/b/c.md']) })
    const folder = nodes[0]
    const inner = folder?.children?.[0]
    expect(folder?.children).toBeDefined()
    expect(inner?.path).toBe('a/b')
    expect(inner?.children).toEqual([{ name: 'c.md', path: 'a/b/c.md' }])
    expect(inner?.children?.[0]?.children).toBeUndefined()
  })

  it('sorts folders before files and names each entry once', () => {
    const nodes = contextFileNodesOf({
      files: paths(['zeta.md', 'notes/a.md', 'notes/b.md', 'alpha.md']),
    })
    expect(nodes.map((node) => node.name)).toEqual(['notes', 'alpha.md', 'zeta.md'])
    expect(nodes[0]?.children?.map((child) => child.name)).toEqual(['a.md', 'b.md'])
  })

  it('reads a directory that is both a file and a folder as a folder', () => {
    const nodes = contextFileNodesOf({ files: paths(['notes', 'notes/a.md']) })
    expect(nodes).toEqual([
      { name: 'notes', path: 'notes', children: [{ name: 'a.md', path: 'notes/a.md' }] },
    ])
  })

  it('reads a sub directory from the given directory', () => {
    expect(
      contextFileNodesOf({
        files: paths(['sections/01-store.md', 'sections/nested/deep.md', 'plan.md']),
        directory: 'sections',
      }),
    ).toEqual([
      {
        name: 'nested',
        path: 'sections/nested',
        children: [{ name: 'deep.md', path: 'sections/nested/deep.md' }],
      },
      { name: '01-store.md', path: 'sections/01-store.md' },
    ])
  })

  it('keeps every mirrored path visible, including git directories', () => {
    const nodes = contextFileNodesOf({
      files: paths(['.git/config', 'node_modules/pkg/index.js']),
    })
    expect(nodes.map((node) => node.path)).toEqual(['.git', 'node_modules'])
    expect(nodes[0]?.children).toEqual([{ name: 'config', path: '.git/config' }])
  })

  it('reads no nodes from no files', () => {
    expect(contextFileNodesOf({ files: [] })).toEqual([])
  })
})
