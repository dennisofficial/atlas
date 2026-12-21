import { describe, expect, it } from 'bun:test'

import { ESessionDisplay } from '@dltech/atlas-client/stream'

import { EWorkKind, type ISessionEntry, type ISessionPartition } from '../session-groups'
import { findSessionEntry, findSessionParent } from '../session-info-store'

const entryOf = ({
  id,
  children = [],
}: {
  id: string
  children?: ISessionEntry[]
}): ISessionEntry => ({
  id,
  name: id,
  title: id,
  projectName: 'atlas',
  createdAt: '2026-12-02T10:00:00.000Z',
  updatedAt: '2026-12-02T11:00:00.000Z',
  archivedAt: null,
  status: ESessionDisplay.Idle,
  unread: false,
  routine: false,
  model: null,
  branch: null,
  work: { kind: EWorkKind.Branch, branch: null } as const,
  children,
})

const partition: ISessionPartition = {
  groups: [
    {
      key: 'atlas',
      name: 'atlas',
      projectId: 'atlas',
      photoUrl: null,
      repos: [],
      unread: 0,
      sessions: [
        entryOf({
          id: 'main',
          children: [entryOf({ id: 'mate', children: [entryOf({ id: 'deep' })] })],
        }),
      ],
    },
  ],
  archived: [
    {
      key: 'atlas',
      name: 'atlas',
      projectId: 'atlas',
      photoUrl: null,
      repos: [],
      unread: 0,
      sessions: [entryOf({ id: 'old' })],
    },
  ],
}

describe('findSessionEntry', () => {
  it('finds a session in a group, under its parent and in the archived bucket', () => {
    expect(findSessionEntry({ partition, id: 'main' })?.id).toBe('main')
    expect(findSessionEntry({ partition, id: 'mate' })?.id).toBe('mate')
    expect(findSessionEntry({ partition, id: 'old' })?.id).toBe('old')
  })

  it('finds nothing when the session is not listed', () => {
    expect(findSessionEntry({ partition, id: 'gone' })).toBeUndefined()
  })
})

describe('findSessionParent', () => {
  it('finds the session a teammate belongs to at any depth', () => {
    expect(findSessionParent({ partition, id: 'mate' })?.id).toBe('main')
    expect(findSessionParent({ partition, id: 'deep' })?.id).toBe('mate')
  })

  it('finds no parent for a top-level or unlisted session', () => {
    expect(findSessionParent({ partition, id: 'main' })).toBeUndefined()
    expect(findSessionParent({ partition, id: 'old' })).toBeUndefined()
    expect(findSessionParent({ partition, id: 'gone' })).toBeUndefined()
  })
})
