import { ESettingsScopeKind, ESettingsPage } from '@dltech/atlas-client/settings'
import { describe, expect, it } from 'bun:test'

import {
  mobileHrefAtScope,
  mobileHrefOfLocation,
  mobileHrefOfWebPath,
  mobileScopeHubOf,
  scopeOfSwitcherParams,
  scopeSwitcherParamsOf,
  settingsLocationOfMobilePath,
} from '../mobile-scope-routes'

const personal = { kind: ESettingsScopeKind.Personal } as const
const group = { kind: ESettingsScopeKind.Group, groupId: 'g1' } as const
const project = { kind: ESettingsScopeKind.Project, projectId: 'p 1' } as const

describe('mobileScopeHubOf', () => {
  it('maps each scope to its hub route', () => {
    expect(mobileScopeHubOf(personal)).toBe('/settings')
    expect(mobileScopeHubOf(group)).toBe('/group-settings/g1')
    expect(mobileScopeHubOf(project)).toBe('/project-settings/p%201')
  })
})

describe('settingsLocationOfMobilePath', () => {
  it('reads hubs as a scope without a page', () => {
    expect(settingsLocationOfMobilePath('/settings')).toEqual({ scope: personal, page: null })
    expect(settingsLocationOfMobilePath('/group-settings/g1')).toEqual({
      scope: group,
      page: null,
    })
    expect(settingsLocationOfMobilePath('/project-settings/p%201')).toEqual({
      scope: project,
      page: null,
    })
  })

  it('reads a routed page', () => {
    expect(settingsLocationOfMobilePath('/settings/agent')).toEqual({
      scope: personal,
      page: ESettingsPage.Behaviour,
    })
    expect(settingsLocationOfMobilePath('/project-settings/p%201/sandbox')).toEqual({
      scope: project,
      page: 'sandbox',
    })
    expect(settingsLocationOfMobilePath('/group-settings/g1/instructions')).toEqual({
      scope: group,
      page: 'instructions',
    })
  })

  it('ignores sheets, detail screens and other paths', () => {
    expect(settingsLocationOfMobilePath('/settings/access-file')).toBeNull()
    expect(settingsLocationOfMobilePath('/settings/skills/abc')).toBeNull()
    expect(settingsLocationOfMobilePath('/project-settings/p1/skills-new')).toBeNull()
    expect(settingsLocationOfMobilePath('/project-settings/p1/skills/abc')).toBeNull()
    expect(settingsLocationOfMobilePath('/settings-other')).toBeNull()
    expect(settingsLocationOfMobilePath('/new')).toBeNull()
  })
})

describe('mobileHrefOfLocation', () => {
  it('falls back to the hub when a page has no iOS route', () => {
    expect(mobileHrefOfLocation({ scope: personal, page: 'nope' })).toBe('/settings')
    expect(mobileHrefOfLocation({ scope: personal, page: ESettingsPage.Sandbox })).toBe(
      '/settings/sandbox',
    )
    expect(mobileHrefOfLocation({ scope: project, page: 'nope' })).toBe('/project-settings/p%201')
  })
})

describe('mobileHrefAtScope', () => {
  it('opens the hub of the target when switching from a hub', () => {
    expect(mobileHrefAtScope({ from: null, to: group })).toBe('/group-settings/g1')
    expect(mobileHrefAtScope({ from: { scope: personal, page: null }, to: project })).toBe(
      '/project-settings/p%201',
    )
  })

  it('keeps the same page when the target scope has it', () => {
    expect(mobileHrefAtScope({ from: { scope: project, page: 'skills' }, to: group })).toBe(
      '/group-settings/g1/skills',
    )
    expect(mobileHrefAtScope({ from: { scope: project, page: 'skills' }, to: personal })).toBe(
      '/settings/skills',
    )
  })

  it('maps MCP to Integrations at the personal scope', () => {
    expect(mobileHrefAtScope({ from: { scope: group, page: 'mcp' }, to: personal })).toBe(
      '/settings/integrations',
    )
  })

  it('opens the first page of the target when it has no such page', () => {
    expect(
      mobileHrefAtScope({ from: { scope: project, page: 'pull-requests' }, to: personal }),
    ).toBe('/settings/account')
  })
})

describe('switcher params', () => {
  it('round-trips every scope', () => {
    for (const scope of [personal, group, project]) {
      expect(scopeOfSwitcherParams(scopeSwitcherParamsOf(scope))).toEqual(scope)
    }
  })

  it('reads missing params as the personal scope', () => {
    expect(scopeOfSwitcherParams({})).toEqual(personal)
    expect(scopeOfSwitcherParams({ kind: ESettingsScopeKind.Group })).toEqual(personal)
  })
})

describe('mobileHrefOfWebPath', () => {
  it('maps a web settings path to the same page route on mobile', () => {
    expect(mobileHrefOfWebPath('/settings/sandbox')).toBe('/settings/sandbox')
    expect(mobileHrefOfWebPath('/groups/g1/settings/sandbox')).toBe('/group-settings/g1/sandbox')
    expect(mobileHrefOfWebPath('/projects/p%201/settings/sandbox')).toBe(
      '/project-settings/p%201/sandbox',
    )
  })

  it('reads a path outside settings as no route', () => {
    expect(mobileHrefOfWebPath('/sessions/1')).toBeNull()
  })
})
