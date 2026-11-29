import { describe, expect, it } from 'bun:test'

import { GROUP_SECTIONS } from '../group-sections'
import { settingsPageDescriptionOf } from '../page-descriptions'
import { PROJECT_SECTIONS } from '../project-sections'
import { ESettingsScopeKind } from '../scope-navigation'
import { SETTINGS_NAV } from '../settings-pages'

describe('settingsPageDescriptionOf', () => {
  it('describes every personal page', () => {
    for (const item of SETTINGS_NAV.flatMap((group) => group.items)) {
      expect(
        settingsPageDescriptionOf({ kind: ESettingsScopeKind.Personal, page: item.page }),
      ).not.toBeNull()
    }
  })

  it('describes every group page', () => {
    for (const item of GROUP_SECTIONS) {
      expect(
        settingsPageDescriptionOf({ kind: ESettingsScopeKind.Group, page: item.section }),
      ).not.toBeNull()
    }
  })

  it('describes every project page', () => {
    for (const item of PROJECT_SECTIONS) {
      expect(
        settingsPageDescriptionOf({ kind: ESettingsScopeKind.Project, page: item.section }),
      ).not.toBeNull()
    }
  })

  it('words the same page for the scope it is shown at', () => {
    const personal = settingsPageDescriptionOf({
      kind: ESettingsScopeKind.Personal,
      page: 'skills',
    })
    const project = settingsPageDescriptionOf({ kind: ESettingsScopeKind.Project, page: 'skills' })
    expect(personal).not.toBe(project)
  })

  it('returns null for an unknown page', () => {
    expect(
      settingsPageDescriptionOf({ kind: ESettingsScopeKind.Personal, page: 'nope' }),
    ).toBeNull()
  })
})
