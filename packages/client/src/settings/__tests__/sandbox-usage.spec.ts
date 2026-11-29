import { describe, expect, it } from 'bun:test'

import { sandboxUsageOf } from '../sandbox-usage'
import { ESettingsScopeKind } from '../scope-navigation'

const none = { vcpus: null, memoryGb: null, diskGb: null }

const usage = {
  groups: [{ id: 'grp_1', name: 'Comp AI', vcpus: 2, memoryGb: 4, diskGb: null }],
  projects: [
    { id: 'prj_1', name: 'atlas', groupId: 'grp_1', vcpus: null, memoryGb: null, diskGb: 40 },
    { id: 'prj_2', name: 'comp-neo', groupId: 'grp_1', ...none },
    { id: 'prj_3', name: 'dennis-eos', groupId: null, ...none },
    { id: 'prj_4', name: 'notes', groupId: null, ...none },
  ],
}

describe('sandboxUsageOf', () => {
  it('lists each group and project that overrides a value, with a link to its sandbox page', () => {
    const { rows } = sandboxUsageOf({ usage, viewer: { kind: ESettingsScopeKind.Personal } })
    expect(rows.map((row) => [row.scopeName, row.subject, row.detail, row.href])).toEqual([
      ['Comp AI', 'Size', '2 vCPU, 4 GB, applies to 2 projects', '/groups/grp_1/settings/sandbox'],
      ['atlas', 'Disk', '40 GB', '/projects/prj_1/settings/sandbox'],
    ])
  })

  it('names the projects that use the personal values untouched', () => {
    const { footer } = sandboxUsageOf({ usage, viewer: { kind: ESettingsScopeKind.Personal } })
    expect(footer).toBe('dennis-eos and notes use the values above.')
  })

  it('agrees the verb with a single project', () => {
    const single = { ...usage, projects: usage.projects.slice(0, 3) }
    const { footer } = sandboxUsageOf({
      usage: single,
      viewer: { kind: ESettingsScopeKind.Personal },
    })
    expect(footer).toBe('dennis-eos uses the values above.')
  })

  it('counts the projects when too many to name', () => {
    const many = {
      ...usage,
      projects: ['a', 'b', 'c', 'd'].map((name) => ({
        id: name,
        name,
        groupId: null,
        ...none,
      })),
    }
    const { footer } = sandboxUsageOf({
      usage: many,
      viewer: { kind: ESettingsScopeKind.Personal },
    })
    expect(footer).toBe('4 projects use the values above.')
  })

  it('shows only the projects of the group on the group page', () => {
    const { rows, footer } = sandboxUsageOf({
      usage,
      viewer: { kind: ESettingsScopeKind.Group, groupId: 'grp_1' },
    })
    expect(rows.map((row) => row.scopeName)).toEqual(['atlas'])
    expect(footer).toBe('comp-neo uses the values above.')
  })

  it('returns nothing when no scope below overrides and no project inherits', () => {
    expect(
      sandboxUsageOf({
        usage: { groups: [], projects: [] },
        viewer: { kind: ESettingsScopeKind.Personal },
      }),
    ).toEqual({ rows: [], footer: null })
  })
})
