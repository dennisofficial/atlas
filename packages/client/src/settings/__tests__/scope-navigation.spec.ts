import { describe, expect, it } from 'bun:test'

import {
  ESettingsScopeKind,
  firstSettingsPageOf,
  isSameSettingsScope,
  settingsHrefAtScope,
  settingsLocationOfPath,
  type TSettingsScopeRef,
} from '../scope-navigation'

const personal: TSettingsScopeRef = { kind: ESettingsScopeKind.Personal }
const group: TSettingsScopeRef = { kind: ESettingsScopeKind.Group, groupId: 'grp 1' }
const project: TSettingsScopeRef = { kind: ESettingsScopeKind.Project, projectId: 'prj_1' }

describe('settingsLocationOfPath', () => {
  it('reads the scope and page of each route tree', () => {
    expect(settingsLocationOfPath('/settings/sandbox')).toEqual({
      scope: personal,
      page: 'sandbox',
    })
    expect(settingsLocationOfPath('/groups/grp%201/settings/access')).toEqual({
      scope: group,
      page: 'access',
    })
    expect(settingsLocationOfPath('/projects/prj_1/settings/skills/review')).toEqual({
      scope: project,
      page: 'skills',
    })
  })

  it('reads a scope root as no page', () => {
    expect(settingsLocationOfPath('/settings')).toEqual({ scope: personal, page: null })
    expect(settingsLocationOfPath('/projects/prj_1/settings')).toEqual({
      scope: project,
      page: null,
    })
  })

  it('rejects paths outside settings', () => {
    expect(settingsLocationOfPath('/threads/thr_1')).toBeNull()
    expect(settingsLocationOfPath('/settingsx')).toBeNull()
  })
})

describe('settingsHrefAtScope', () => {
  const at = (path: string, to: TSettingsScopeRef) =>
    settingsHrefAtScope({ from: settingsLocationOfPath(path), to })

  it('keeps the page when the target scope has it', () => {
    expect(at('/projects/prj_1/settings/sandbox', personal)).toBe('/settings/sandbox')
    expect(at('/settings/sandbox', group)).toBe('/groups/grp%201/settings/sandbox')
    expect(at('/groups/grp%201/settings/access', project)).toBe('/projects/prj_1/settings/access')
  })

  it('maps Integrations and MCP onto each other', () => {
    expect(at('/settings/integrations', project)).toBe('/projects/prj_1/settings/mcp')
    expect(at('/groups/grp%201/settings/mcp', personal)).toBe('/settings/integrations')
  })

  it('keeps instructions across personal, group and project', () => {
    expect(at('/settings/instructions', group)).toBe('/groups/grp%201/settings/instructions')
    expect(at('/groups/grp%201/settings/instructions', project)).toBe(
      '/projects/prj_1/settings/instructions',
    )
    expect(at('/projects/prj_1/settings/instructions', personal)).toBe('/settings/instructions')
  })

  it('falls back to the first page of the target scope', () => {
    expect(at('/settings/models-effort', project)).toBe('/projects/prj_1/settings/overview')
    expect(at('/projects/prj_1/settings/pull-requests', group)).toBe(
      '/groups/grp%201/settings/overview',
    )
    expect(at('/projects/prj_1/settings/overview', personal)).toBe('/settings/account')
    expect(settingsHrefAtScope({ from: null, to: group })).toBe('/groups/grp%201/settings/overview')
  })

  it('names the first page of each scope', () => {
    expect(firstSettingsPageOf(personal)).toBe('account')
    expect(firstSettingsPageOf(group)).toBe('overview')
    expect(firstSettingsPageOf(project)).toBe('overview')
  })
})

describe('isSameSettingsScope', () => {
  it('compares kind and id', () => {
    expect(isSameSettingsScope({ a: personal, b: personal })).toBe(true)
    expect(isSameSettingsScope({ a: group, b: { ...group } })).toBe(true)
    expect(
      isSameSettingsScope({ a: group, b: { kind: ESettingsScopeKind.Group, groupId: 'x' } }),
    ).toBe(false)
    expect(isSameSettingsScope({ a: group, b: project })).toBe(false)
  })
})
