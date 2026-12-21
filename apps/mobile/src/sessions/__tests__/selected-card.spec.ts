import { describe, expect, it } from 'bun:test'

import type { IProjectGroup, ISessionEntry } from '../session-groups'
import { EWorkKind } from '../session-groups'
import {
  cardSurfaceOf,
  headerCardEdgesOf,
  rowCardEdgesOf,
  selectedGroupKeyOf,
} from '../selected-card'

const entry = (id: string, children: ISessionEntry[] = []): ISessionEntry => ({
  id,
  name: id,
  title: id,
  projectName: 'atlas',
  createdAt: '2026-12-06T10:00:00.000Z',
  updatedAt: '2026-12-06T10:00:00.000Z',
  archivedAt: null,
  status: undefined,
  unread: false,
  routine: false,
  model: null,
  branch: null,
  work: { kind: EWorkKind.Branch, branch: null },
  children,
})

const group = (key: string, sessions: ISessionEntry[]): IProjectGroup => ({
  key,
  name: key,
  projectId: key,
  photoUrl: null,
  repos: [],
  unread: 0,
  sessions,
})

const groups = [group('atlas', [entry('a', [entry('mate')])]), group('rcp', [entry('b')])]

describe('selectedGroupKeyOf', () => {
  it('finds the group that holds the selected session, nested children included', () => {
    expect(selectedGroupKeyOf({ groups, activeId: 'b' })).toBe('rcp')
    expect(selectedGroupKeyOf({ groups, activeId: 'mate' })).toBe('atlas')
  })

  it('selects no group without a selected session or for an unknown one', () => {
    expect(selectedGroupKeyOf({ groups, activeId: null })).toBeNull()
    expect(selectedGroupKeyOf({ groups, activeId: 'gone' })).toBeNull()
  })
})

describe('card edges', () => {
  it('rounds the header top, and its bottom too when the group is collapsed', () => {
    expect(headerCardEdgesOf({ rows: 3 })).toEqual({ top: true, bottom: false })
    expect(headerCardEdgesOf({ rows: 0 })).toEqual({ top: true, bottom: true })
  })

  it('rounds only the bottom of the last row', () => {
    expect(rowCardEdgesOf({ index: 0, rows: 3 })).toEqual({ top: false, bottom: false })
    expect(rowCardEdgesOf({ index: 2, rows: 3 })).toEqual({ top: false, bottom: true })
  })
})

describe('cardSurfaceOf', () => {
  it('blends the accent over the sidebar into one opaque colour', () => {
    expect(cardSurfaceOf({ accent: '#343434', base: '#141414', alpha: 0.5 })).toBe('#242424')
    expect(cardSurfaceOf({ accent: '#ffffff', base: '#000000', alpha: 0.4 })).toBe('#666666')
  })

  it('falls back to the sidebar when a colour is not six-digit hex', () => {
    expect(cardSurfaceOf({ accent: 'red', base: '#141414' })).toBe('#141414')
  })
})
