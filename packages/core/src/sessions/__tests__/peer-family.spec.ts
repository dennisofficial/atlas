import { describe, expect, it } from 'bun:test'

import { peerFamilyOf, peerParentOf } from '../peer-family'

type Node = { id: string; kids: Node[] }

const node = (id: string, kids: Node[] = []): Node => ({ id, kids })
const childrenOf = (entry: Node) => entry.kids

const tree = node('root', [node('a', [node('a1'), node('a2', [node('a2x')])]), node('b')])

describe('peerFamilyOf', () => {
  it('lists every descendant depth first with its own parent', () => {
    const family = peerFamilyOf({ root: tree, childrenOf })
    expect(family.map(({ member, parent }) => `${parent.id}>${member.id}`)).toEqual([
      'root>a',
      'a>a1',
      'a>a2',
      'a2>a2x',
      'root>b',
    ])
  })

  it('is empty for a session with no teammates', () => {
    expect(peerFamilyOf({ root: node('solo'), childrenOf })).toEqual([])
  })
})

describe('peerParentOf', () => {
  const roots = [node('other'), tree]
  const parentIdOf = (id: string) =>
    peerParentOf({ roots, childrenOf, isTarget: (entry) => entry.id === id })?.id

  it('finds the direct parent at any depth', () => {
    expect(parentIdOf('a')).toBe('root')
    expect(parentIdOf('a2x')).toBe('a2')
  })

  it('has no parent for a root or an unknown session', () => {
    expect(parentIdOf('root')).toBeUndefined()
    expect(parentIdOf('missing')).toBeUndefined()
  })
})
