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

  it('keeps every description to one short sentence without dashes or middle dots', () => {
    const descriptions = [
      ...SETTINGS_NAV.flatMap((group) => group.items).map((item) => ({
        kind: ESettingsScopeKind.Personal,
        page: item.page as string,
      })),
      ...GROUP_SECTIONS.map((item) => ({
        kind: ESettingsScopeKind.Group,
        page: item.section as string,
      })),
      ...PROJECT_SECTIONS.map((item) => ({
        kind: ESettingsScopeKind.Project,
        page: item.section as string,
      })),
    ].map((entry) => ({ ...entry, text: settingsPageDescriptionOf(entry) ?? '' }))
    const offenders = descriptions
      .filter((entry) => entry.text.length > 110 || /[—·]/.test(entry.text))
      .map((entry) => `${entry.kind}:${entry.page}:${entry.text}`)
    expect(offenders).toEqual([])
  })

  it('returns null for an unknown page', () => {
    expect(
      settingsPageDescriptionOf({ kind: ESettingsScopeKind.Personal, page: 'nope' }),
    ).toBeNull()
  })
})
