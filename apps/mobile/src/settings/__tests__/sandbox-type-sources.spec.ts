import { ESandboxType } from '@dltech/atlas-core'
import {
  ESettingsScopeKind,
  EValueSourceState,
  type ISandboxOwner,
} from '@dltech/atlas-client/settings'
import { EConfigLayer, encodeSettingValue, type LayeredSettingLayer } from '@dltech/atlas-wire/web'
import { describe, expect, it } from 'bun:test'

import { sandboxTypeSourceOf } from '../sandbox-type-sources'

const entry = (value: ESandboxType) => ({
  key: 'sandbox.type',
  value: encodeSettingValue(value),
  overriddenBy: null,
})

const layers: LayeredSettingLayer[] = [
  {
    layer: EConfigLayer.Personal,
    owner: { id: null, name: 'Personal' },
    values: [entry(ESandboxType.Performance)],
  },
  {
    layer: EConfigLayer.Group,
    owner: { id: 'grp_1', name: 'Comp AI' },
    values: [],
  },
]

const own: ISandboxOwner = {
  layer: EConfigLayer.Project,
  name: 'atlas',
  scope: { kind: ESettingsScopeKind.Project, projectId: 'prj_1' },
  size: null,
  diskGb: null,
}

describe('sandboxTypeSourceOf', () => {
  it('inherits the performance type from the personal layer', () => {
    const { source, inherited, ownType } = sandboxTypeSourceOf({ layers, own })
    expect(ownType).toBeNull()
    expect(inherited).toBe(ESandboxType.Performance)
    expect(source.state).toBe(EValueSourceState.Inherited)
    expect(source.label).toBe('From Personal')
    expect(source.valueLabel).toBe('Performance')
  })

  it('marks the project type as set and names the layer it overrides', () => {
    const withProject: LayeredSettingLayer[] = [
      ...layers,
      {
        layer: EConfigLayer.Project,
        owner: { id: 'prj_1', name: 'atlas' },
        values: [entry(ESandboxType.Vm)],
      },
    ]
    const { source, ownType } = sandboxTypeSourceOf({ layers: withProject, own })
    expect(ownType).toBe(ESandboxType.Vm)
    expect(source.state).toBe(EValueSourceState.Set)
    expect(source.detail).toBe('Overrides Personal (Performance)')
  })

  it('falls back to a vm when no layer sets a type', () => {
    const { source, inherited, ownType } = sandboxTypeSourceOf({ layers: [], own })
    expect(ownType).toBeNull()
    expect(inherited).toBe(ESandboxType.Vm)
    expect(source.label).toBe('Default')
    expect(source.valueLabel).toBe('VM')
  })
})
