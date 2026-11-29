import { ESettingsScopeKind, type TSettingsScopeRef } from '@dltech/atlas-client/settings'
import { describe, expect, it } from 'bun:test'

import { activePageOf, navGroupsOf } from '../scope-nav'
import { pageStatusOf } from '../scope-status'

const personal: TSettingsScopeRef = { kind: ESettingsScopeKind.Personal }
const group: TSettingsScopeRef = { kind: ESettingsScopeKind.Group, groupId: 'g1' }
const project: TSettingsScopeRef = { kind: ESettingsScopeKind.Project, projectId: 'p 1' }

const layoutOf = (scope: TSettingsScopeRef) =>
  navGroupsOf(scope).map((entry) => [entry.label, entry.items.map((item) => item.label)])

describe('navGroupsOf', () => {
  it('groups the personal pages', () => {
    expect(layoutOf(personal)).toEqual([
      ['You', ['Account', 'Devices & Sessions', 'Notifications', 'Appearance']],
      [
        'Agent',
        [
          'Models & Effort',
          'Providers',
          'Instructions',
          'Skills',
          'Memory',
          'Agent',
          'Classifier',
          'Code Quality',
          'Experimental',
        ],
      ],
      ['Environment', ['Sandbox', 'Access', 'Integrations & MCP']],
      ['Organization', ['Groups']],
    ])
  })

  it('groups the group pages', () => {
    expect(layoutOf(group)).toEqual([
      ['Group', ['Overview']],
      ['Agent', ['Instructions', 'Skills']],
      ['Environment', ['Sandbox', 'Access', 'MCP']],
    ])
  })

  it('groups the project pages', () => {
    expect(layoutOf(project)).toEqual([
      ['Project', ['Overview', 'Pull requests']],
      ['Agent', ['Skills']],
      ['Environment', ['Sandbox', 'Access', 'MCP']],
    ])
  })

  it('links every item inside its own scope', () => {
    const hrefs = (scope: TSettingsScopeRef) =>
      navGroupsOf(scope).flatMap((entry) => entry.items.map((item) => item.href))
    expect(hrefs(personal).every((href) => href.startsWith('/settings/'))).toBe(true)
    expect(hrefs(group).every((href) => href.startsWith('/groups/g1/settings/'))).toBe(true)
    expect(hrefs(project)).toContain('/projects/p%201/settings/sandbox')
  })

  it('gives every item an icon and a status', () => {
    for (const scope of [personal, group, project]) {
      for (const item of navGroupsOf(scope).flatMap((entry) => entry.items)) {
        expect(item.icon).toBeDefined()
        expect(pageStatusOf({ scope, page: item.page })).toBeDefined()
      }
    }
  })
})

describe('activePageOf', () => {
  it('finds the nav item of the current path', () => {
    const groups = navGroupsOf(project)
    expect(activePageOf({ groups, pathname: '/projects/p%201/settings/mcp' })?.label).toBe('MCP')
    expect(activePageOf({ groups, pathname: '/projects/p%201/settings/skills/review' })?.page).toBe(
      'skills',
    )
    expect(activePageOf({ groups, pathname: '/projects/p%201/settings' })).toBeNull()
  })
})
