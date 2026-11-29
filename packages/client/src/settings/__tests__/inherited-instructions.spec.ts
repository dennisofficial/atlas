import { describe, expect, it } from 'bun:test'

import { inheritedInstructionsOf } from '../inherited-instructions'
import { ESettingsScopeKind } from '../scope-navigation'

const from = {
  scope: { kind: ESettingsScopeKind.Project, projectId: 'prj_1' },
  page: 'instructions',
} as const

describe('inheritedInstructionsOf', () => {
  it('lists personal first, then the group, each linking to its instructions page', () => {
    expect(
      inheritedInstructionsOf({
        from,
        personal: 'be brief',
        group: { groupId: 'grp 1', name: 'Comp AI', text: 'ship on Fridays' },
      }),
    ).toEqual([
      {
        label: 'From Personal',
        scope: { kind: ESettingsScopeKind.Personal },
        href: '/settings/instructions',
        text: 'be brief',
      },
      {
        label: 'From Comp AI',
        scope: { kind: ESettingsScopeKind.Group, groupId: 'grp 1' },
        href: '/groups/grp%201/settings/instructions',
        text: 'ship on Fridays',
      },
    ])
  })

  it('skips blank layers and a missing group', () => {
    expect(inheritedInstructionsOf({ from, personal: '  ', group: null })).toEqual([])
    expect(
      inheritedInstructionsOf({
        from,
        personal: 'be brief',
        group: { groupId: 'g', name: 'Comp AI', text: '' },
      }).map((layer) => layer.label),
    ).toEqual(['From Personal'])
  })
})
