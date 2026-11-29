import { ESettingsScopeKind, ESettingsPage } from '@dltech/atlas-client/settings'
import { describe, expect, it } from 'bun:test'

import { scopeNavOf } from '../scope-nav'

const labelsOf = (groups: ReturnType<typeof scopeNavOf>): (string | undefined)[] =>
  groups.map((group) => group.label)

describe('scopeNavOf', () => {
  it('lists personal groups without pages that have no iOS route yet', () => {
    const groups = scopeNavOf({ kind: ESettingsScopeKind.Personal })
    expect(labelsOf(groups)).toEqual(['You', 'Agent', 'Environment', 'Organization'])
    const pages = groups.flatMap((group) => group.items.map((item) => item.page))
    expect(pages).not.toContain(ESettingsPage.Sandbox)
    expect(pages).toContain(ESettingsPage.Integrations)
  })

  it('links project pages to the project routes', () => {
    const groups = scopeNavOf({ kind: ESettingsScopeKind.Project, projectId: 'p1' })
    expect(labelsOf(groups)).toEqual(['Project', 'Agent', 'Environment'])
    const sandbox = groups.flatMap((group) => group.items).find((item) => item.page === 'sandbox')
    expect(sandbox?.href).toBe('/project-settings/p1/sandbox')
  })

  it('links group pages to the group routes', () => {
    const groups = scopeNavOf({ kind: ESettingsScopeKind.Group, groupId: 'g 1' })
    const instructions = groups
      .flatMap((group) => group.items)
      .find((item) => item.page === 'instructions')
    expect(instructions?.href).toBe('/group-settings/g%201/instructions')
  })
})
