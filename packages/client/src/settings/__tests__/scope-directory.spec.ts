import { describe, expect, it } from 'bun:test'

import { breadcrumbOf, entryOfScope, scopeDirectoryOf } from '../scope-directory'
import { ESettingsScopeKind } from '../scope-navigation'

const groups = [{ id: 'g1', name: 'Comp AI' }]
const projects = [
  { id: 'p1', name: 'atlas', groupId: 'g1' },
  { id: 'p2', name: 'comp-neo', groupId: 'g1' },
  { id: 'p3', name: 'dennis-eos', groupId: null },
]
const directory = scopeDirectoryOf({ userName: 'Dennis Lysenko', groups, projects })

describe('scopeDirectoryOf', () => {
  it('captions each scope for the switcher trigger', () => {
    expect(directory.personal.caption).toBe('Personal settings')
    expect(directory.groups[0]?.caption).toBe('Group, 2 projects')
    expect(directory.projects.map((entry) => entry.caption)).toEqual([
      'Project in Comp AI',
      'Project in Comp AI',
      'Project, no group',
    ])
  })

  it('gives each list row a second line', () => {
    expect(directory.groups[0]?.detail).toBe('2 projects')
    expect(directory.projects.map((entry) => entry.detail)).toEqual([
      'Comp AI',
      'Comp AI',
      'No group',
    ])
  })

  it('counts one project in the singular', () => {
    const single = scopeDirectoryOf({ userName: 'D', groups, projects: [projects[0]!] })
    expect(single.groups[0]?.caption).toBe('Group, 1 project')
  })
})

describe('entryOfScope', () => {
  it('finds the entry of a scope', () => {
    const scope = { kind: ESettingsScopeKind.Project, projectId: 'p3' } as const
    expect(entryOfScope({ directory, scope })?.name).toBe('dennis-eos')
    expect(entryOfScope({ directory, scope: { ...scope, projectId: 'zzz' } })).toBeNull()
  })
})

describe('breadcrumbOf', () => {
  const labels = (scope: Parameters<typeof breadcrumbOf>[0]['scope']) =>
    breadcrumbOf({ directory, scope, projects }).map((crumb) => crumb.label)

  it('walks Personal, group, project', () => {
    expect(labels({ kind: ESettingsScopeKind.Project, projectId: 'p1' })).toEqual([
      'Personal',
      'Comp AI',
      'atlas',
    ])
  })

  it('skips the group of an ungrouped project', () => {
    expect(labels({ kind: ESettingsScopeKind.Project, projectId: 'p3' })).toEqual([
      'Personal',
      'dennis-eos',
    ])
  })

  it('stops at the group or at Personal', () => {
    expect(labels({ kind: ESettingsScopeKind.Group, groupId: 'g1' })).toEqual([
      'Personal',
      'Comp AI',
    ])
    expect(labels({ kind: ESettingsScopeKind.Personal })).toEqual(['Personal'])
  })

  it('shows only Personal while the scope is not loaded', () => {
    expect(labels({ kind: ESettingsScopeKind.Project, projectId: 'gone' })).toEqual(['Personal'])
  })
})
